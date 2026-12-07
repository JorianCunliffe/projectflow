import { equal, mergeSnapshot } from './mergeSnapshot';
import { migrateProjectToNewCashFlow } from './cashFlowExcelService';
import type {
  Project,
  AppSettings,
  ScratchTask,
  ActivityLog,
  Milestone,
  Subtask,
  CashFlowItem,
  RecurringPayment,
  TimelineMarker
} from '../types';

export const CLOUD_SCHEMA_VERSION = 2;

export interface WorkspaceState {
  projects: Project[];
  settings: AppSettings;
  scratchTasks: ScratchTask[];
  activityLogs: ActivityLog[];
}

export interface CloudV2Payload {
  schemaVersion: number;
  projects?: Record<string, any>;
  settings?: Record<string, any>;
  scratchTasks?: Record<string, any>;
  activityLogs?: Record<string, any>;
}

const INVALID_RTDB_KEY_REGEX = /[.#$\[\]\/\x00-\x1F\x7F]/g;

/**
 * Converts an arbitrary entity ID into a Firebase Realtime Database-safe non-numeric map key.
 * Prefixing purely numeric IDs prevents Firebase RTDB from auto-converting objects back into JS arrays.
 */
export const toSafeFirebaseKey = (
  rawId: string | undefined | null,
  fallbackPrefix: string,
  fallbackIndex: number
): string => {
  const base = (rawId ?? '').toString().trim();
  const sanitized = base.replace(INVALID_RTDB_KEY_REGEX, '_');
  if (!sanitized) {
    return `${fallbackPrefix}_${fallbackIndex}`;
  }
  if (/^\d+$/.test(sanitized)) {
    return `${fallbackPrefix}_${sanitized}`;
  }
  return sanitized;
};

const isPlainObject = (val: any): val is Record<string, any> => {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
};

/**
 * Recursively strips undefined, null, NaN, empty arrays, and empty plain objects
 * so local canonical objects match Firebase RTDB's exact stored representation.
 */
export const stripForRTDB = (value: any): any => {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    const cleanedArr = value
      .map(item => stripForRTDB(item))
      .filter(item => item !== undefined);
    return cleanedArr.length > 0 ? cleanedArr : undefined;
  }
  const cleanedObj: Record<string, any> = Object.create(null);
  for (const key of Object.keys(value)) {
    const cleanedVal = stripForRTDB(value[key]);
    if (cleanedVal !== undefined) {
      cleanedObj[key] = cleanedVal;
    }
  }
  return Object.keys(cleanedObj).length > 0 ? cleanedObj : undefined;
};

/**
 * Detects whether a cloud payload is still in the legacy v1 numeric-array layout.
 */
export const isLegacyV1Data = (rawData: any): boolean => {
  if (!rawData || typeof rawData !== 'object') return false;
  if (typeof rawData.schemaVersion === 'number' && rawData.schemaVersion >= CLOUD_SCHEMA_VERSION) {
    return false;
  }
  // Empty node with no data doesn't need v1 backup migration
  const hasAnyData = Boolean(
    rawData.projects ||
    rawData.settings ||
    rawData.scratchTasks ||
    rawData.activityLogs
  );
  if (!hasAnyData) return false;
  return true;
};

const serializeOrderedMap = <T extends { id?: string }>(
  items: T[] | undefined,
  keyPrefix: string,
  transformItem?: (item: T, index: number) => Record<string, any>
): Record<string, any> | undefined => {
  if (!Array.isArray(items) || items.length === 0) return undefined;
  const map: Record<string, any> = Object.create(null);
  const seenKeys = new Set<string>();

  items.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    let key = toSafeFirebaseKey(item.id, keyPrefix, index);
    while (seenKeys.has(key)) key += '_';
    seenKeys.add(key);

    const payload = transformItem
      ? transformItem(item, index)
      : { ...item, id: item.id || key, _order: index };

    const cleaned = stripForRTDB(payload);
    if (cleaned !== undefined) {
      map[key] = cleaned;
    }
  });

  return Object.keys(map).length > 0 ? map : undefined;
};

const serializeUnorderedMap = <T extends { id?: string }>(
  items: T[] | undefined,
  keyPrefix: string
): Record<string, any> | undefined => {
  if (!Array.isArray(items) || items.length === 0) return undefined;
  const map: Record<string, any> = Object.create(null);
  const seenKeys = new Set<string>();

  items.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    let key = toSafeFirebaseKey(item.id, keyPrefix, index);
    while (seenKeys.has(key)) key += '_';
    seenKeys.add(key);

    const cleaned = stripForRTDB({ ...item, id: item.id || key });
    if (cleaned !== undefined) {
      map[key] = cleaned;
    }
  });

  return Object.keys(map).length > 0 ? map : undefined;
};

/**
 * Serializes React WorkspaceState into canonical ID-keyed v2 RTDB layout.
 * All nested entities (projects, milestones, subtasks, incomes, expenses, markers, scratchTasks, activityLogs)
 * are stored as ID-keyed maps to guarantee collision-free partial updates.
 */
export const serializeToCloudV2 = (state: WorkspaceState): CloudV2Payload => {
  const projectsMap = serializeOrderedMap(state.projects, 'proj', (project, pIndex) => {
    const { milestones, incomes, expenses, recurringPayments, markers, ...scalarProjectFields } = project;

    const milestonesMap = serializeOrderedMap(milestones, 'ms', (milestone, mIndex) => {
      const { subtasks, ...scalarMilestoneFields } = milestone;
      const subtasksMap = serializeOrderedMap(subtasks, 'task', (subtask, sIndex) => ({
        ...subtask,
        id: subtask.id || `task_${mIndex}_${sIndex}`,
        _order: sIndex
      }));

      return {
        ...scalarMilestoneFields,
        id: milestone.id || `ms_${pIndex}_${mIndex}`,
        _order: mIndex,
        ...(subtasksMap ? { subtasks: subtasksMap } : {})
      };
    });

    const incomesMap = serializeOrderedMap(incomes, 'inc');
    const expensesMap = serializeOrderedMap(expenses, 'exp');
    const recurringPaymentsMap = serializeOrderedMap(recurringPayments, 'rec');
    const markersMap = serializeOrderedMap(markers, 'mrk');

    return {
      ...scalarProjectFields,
      id: project.id || `proj_${pIndex}`,
      _order: pIndex,
      ...(milestonesMap ? { milestones: milestonesMap } : {}),
      ...(incomesMap ? { incomes: incomesMap } : {}),
      ...(expensesMap ? { expenses: expensesMap } : {}),
      ...(recurringPaymentsMap ? { recurringPayments: recurringPaymentsMap } : {}),
      ...(markersMap ? { markers: markersMap } : {})
    };
  });

  const cleanSettings = stripForRTDB(state.settings);
  const scratchMap = serializeUnorderedMap(state.scratchTasks, 'scratch');
  const logsMap = serializeUnorderedMap(state.activityLogs, 'log');

  const payload: CloudV2Payload = {
    schemaVersion: CLOUD_SCHEMA_VERSION
  };

  if (projectsMap) payload.projects = projectsMap;
  if (cleanSettings) payload.settings = cleanSettings;
  if (scratchMap) payload.scratchTasks = scratchMap;
  if (logsMap) payload.activityLogs = logsMap;

  return payload;
};

const extractOrderedArray = <T>(rawCollection: any): T[] => {
  if (!rawCollection) return [];
  const entries: Array<{ item: any; fallbackIdx: number }> = Array.isArray(rawCollection)
    ? rawCollection
        .map((item, idx) => ({ item, fallbackIdx: idx }))
        .filter(e => e.item && typeof e.item === 'object')
    : Object.entries(rawCollection)
        .filter(([, item]) => item && typeof item === 'object')
        .map(([key, item]: [string, any], idx) => ({
          item: { ...item, id: item.id || key },
          fallbackIdx: idx
        }));

  entries.sort((a, b) => {
    const orderA = typeof a.item._order === 'number' ? a.item._order : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b.item._order === 'number' ? b.item._order : Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.fallbackIdx - b.fallbackIdx;
  });

  return entries.map(({ item }) => {
    const { _order: _ignored, ...clean } = item;
    return clean as T;
  });
};

const extractUnorderedArray = <T>(rawCollection: any): T[] => {
  if (!rawCollection) return [];
  const list = Array.isArray(rawCollection)
    ? rawCollection.filter(item => item && typeof item === 'object')
    : Object.entries(rawCollection)
        .filter(([, item]) => item && typeof item === 'object')
        .map(([key, item]: [string, any]) => ({ ...item, id: item.id || key }));

  return list.map(item => {
    const { _order: _ignored, ...clean } = item;
    return clean as T;
  });
};

/**
 * Deserializes EITHER v1 array-based OR v2 ID-keyed-map cloud data back into clean React state arrays.
 */
export const deserializeFromCloud = (rawData: any): {
  projects: Project[];
  settings?: Partial<AppSettings>;
  scratchTasks: ScratchTask[];
  activityLogs: ActivityLog[];
  lastUpdated?: number;
  lastUpdatedBy?: string;
  schemaVersion?: number;
} => {
  if (!rawData || typeof rawData !== 'object') {
    return {
      projects: [],
      settings: undefined,
      scratchTasks: [],
      activityLogs: []
    };
  }

  const rawProjects = extractOrderedArray<any>(rawData.projects);
  const projects: Project[] = rawProjects.map((rawP) => {
    const rawMilestones = extractOrderedArray<any>(rawP.milestones);
    const milestones: Milestone[] = rawMilestones.map((rawM) => {
      const subtasks: Subtask[] = extractOrderedArray<Subtask>(rawM.subtasks);
      const dependsOn = Array.isArray(rawM.dependsOn)
        ? rawM.dependsOn
        : rawM.dependsOn && typeof rawM.dependsOn === 'object'
        ? Object.values(rawM.dependsOn)
        : [];
      return {
        ...rawM,
        dependsOn,
        subtasks
      };
    });

    const incomes = extractOrderedArray<CashFlowItem>(rawP.incomes);
    const expenses = extractOrderedArray<CashFlowItem>(rawP.expenses);
    const recurringPayments = extractOrderedArray<RecurringPayment>(rawP.recurringPayments);
    const markers = extractOrderedArray<TimelineMarker>(rawP.markers);

    return {
      ...rawP,
      milestones,
      incomes,
      expenses,
      recurringPayments,
      markers
    };
  });

  const scratchTasks = extractUnorderedArray<ScratchTask>(rawData.scratchTasks);
  scratchTasks.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  const activityLogs = extractUnorderedArray<ActivityLog>(rawData.activityLogs);
  activityLogs.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  return {
    projects,
    settings: rawData.settings,
    scratchTasks,
    activityLogs,
    lastUpdated: rawData.lastUpdated,
    lastUpdatedBy: rawData.lastUpdatedBy,
    schemaVersion: rawData.schemaVersion
  };
};

// Keep the persisted base separate from display IDs and defaults added when rendering.
export function cloudBaseline(data: ReturnType<typeof deserializeFromCloud>, fallback: AppSettings) {
  return serializeToCloudV2({
    ...data,
    projects: data.projects.map(migrateProjectToNewCashFlow),
    settings: data.settings as AppSettings || fallback
  });
}

function applyDisplayedEdits(before: any, after: any, stored: any): any {
  if (equal(before, after)) return stored;
  if (!isPlainObject(before) || !isPlainObject(after)) return after;
  const result = { ...stored };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const value = applyDisplayedEdits(before[key], after[key], stored?.[key]);
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return result;
}

export function prepareWorkspaceSave(baseline: WorkspaceState, desired: WorkspaceState, stored = serializeToCloudV2(baseline)) {
  const edited: CloudV2Payload = applyDisplayedEdits(serializeToCloudV2(baseline), serializeToCloudV2(desired), stored);
  return { stored, edited, fallback: baseline.settings };
}

export function mergeWorkspaceSave(raw: any, changes: ReturnType<typeof prepareWorkspaceSave>) {
  const current = cloudBaseline(deserializeFromCloud(raw), changes.fallback);
  const merged = mergeSnapshot(changes.stored, changes.edited, current);
  const result = { ...raw, schemaVersion: CLOUD_SCHEMA_VERSION };
  for (const key of ['projects', 'settings', 'scratchTasks', 'activityLogs'] as const) {
    if (merged[key] === undefined) delete result[key];
    else result[key] = merged[key];
  }
  return result;
}
