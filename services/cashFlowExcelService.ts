import * as XLSX from 'xlsx';
import {
  Project,
  CashFlowTransaction,
  AppSettings,
  CashFlowItem,
  MilestonePresetKey,
  RecurringFrequency,
  RecurringPayment
} from '../types';

export const RECURRING_FREQUENCY_OPTIONS: {
  value: RecurringFrequency;
  label: string;
  monthsStep: number;
}[] = [
  { value: 'monthly', label: 'Monthly', monthsStep: 1 },
  { value: 'quarterly', label: 'Quarterly', monthsStep: 3 },
  { value: 'semi-annually', label: 'Twice a Year', monthsStep: 6 },
  { value: 'annually', label: 'Annually', monthsStep: 12 }
];

export const MAX_RECURRING_OCCURRENCES = 120;

export const getRecurringFrequencyLabel = (freq?: RecurringFrequency): string => {
  const found = RECURRING_FREQUENCY_OPTIONS.find(opt => opt.value === freq);
  return found ? found.label : 'Regular';
};

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const daysInCalendarMonth = (year: number, monthOneBased: number): number => {
  return new Date(Date.UTC(year, monthOneBased, 0)).getUTCDate();
};

const formatISOParts = (year: number, monthOneBased: number, day: number): string => {
  const y = String(year).padStart(4, '0');
  const m = String(monthOneBased).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Generates inclusive YYYY-MM-DD occurrence dates for a recurring schedule.
 * Preserves the anchor day-of-month while clamping cleanly on shorter months (e.g. Jan 31 -> Feb 28/29 -> Mar 31).
 */
export const generateRecurringDates = (
  startDate: string,
  endDate: string,
  frequency: RecurringFrequency
): { dates: string[]; capped: boolean; invalidRange: boolean } => {
  if (!startDate || !endDate) {
    return { dates: [], capped: false, invalidRange: false };
  }

  const startMatch = ISO_DATE_RE.exec(startDate.trim());
  const endMatch = ISO_DATE_RE.exec(endDate.trim());
  if (!startMatch || !endMatch) {
    return { dates: [], capped: false, invalidRange: false };
  }

  const cleanStart = `${startMatch[1]}-${startMatch[2]}-${startMatch[3]}`;
  const cleanEnd = `${endMatch[1]}-${endMatch[2]}-${endMatch[3]}`;

  if (cleanEnd < cleanStart) {
    return { dates: [], capped: false, invalidRange: true };
  }

  const stepOpt = RECURRING_FREQUENCY_OPTIONS.find(o => o.value === frequency);
  const monthsStep = stepOpt ? stepOpt.monthsStep : 1;

  const startYear = Number(startMatch[1]);
  const startMonthIndex = Number(startMatch[2]) - 1; // 0-based
  const anchorDay = Number(startMatch[3]);

  const dates: string[] = [];
  let capped = false;

  for (let stepIdx = 0; stepIdx <= MAX_RECURRING_OCCURRENCES; stepIdx++) {
    const totalMonths = startYear * 12 + startMonthIndex + stepIdx * monthsStep;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonthOneBased = (totalMonths % 12) + 1;
    const clampedDay = Math.min(anchorDay, daysInCalendarMonth(targetYear, targetMonthOneBased));
    const dateStr = formatISOParts(targetYear, targetMonthOneBased, clampedDay);

    if (dateStr > cleanEnd) {
      break;
    }

    if (dates.length >= MAX_RECURRING_OCCURRENCES) {
      capped = true;
      break;
    }

    dates.push(dateStr);
  }

  return { dates, capped, invalidRange: false };
};

/**
 * Synchronizes recurring payment schedules into the unified incomes[] and expenses[] ledger.
 * - Preserves all manual (non-recurring) items untouched.
 * - Uses deterministic IDs (`cf-rec-<scheduleId>-<YYYY-MM-DD>`).
 * - Initializes every newly generated occurrence as 'projected'.
 * - Preserves existing 'paid' status, document links, and duplicateDismissed flags when a schedule is edited.
 */
export const syncRecurringPaymentsToCashFlow = (
  recurringPayments: RecurringPayment[] = [],
  existingIncomes: CashFlowItem[] = [],
  existingExpenses: CashFlowItem[] = []
): { incomes: CashFlowItem[]; expenses: CashFlowItem[] } => {
  const existingRecurringById = new Map<string, CashFlowItem>();
  const existingRecurringByKey = new Map<string, CashFlowItem>();

  const indexExisting = (items: CashFlowItem[]) => {
    items.forEach(item => {
      if (!item || !item.recurringPaymentId) return;
      if (item.id) existingRecurringById.set(item.id, item);
      if (item.date) {
        existingRecurringByKey.set(`${item.recurringPaymentId}::${item.date}`, item);
      }
    });
  };

  indexExisting(existingIncomes);
  indexExisting(existingExpenses);

  const manualIncomes = existingIncomes.filter(item => item && !item.recurringPaymentId);
  const manualExpenses = existingExpenses.filter(item => item && !item.recurringPaymentId);

  const retained = new Set<CashFlowItem>();
  const generatedIncomes: CashFlowItem[] = [];
  const generatedExpenses: CashFlowItem[] = [];

  (recurringPayments || []).forEach(schedule => {
    if (!schedule || !schedule.id) return;
    const { dates, invalidRange } = generateRecurringDates(
      schedule.startDate,
      schedule.endDate,
      schedule.frequency
    );
    if (invalidRange || dates.length === 0) return;

    const safeScheduleId = schedule.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const fallbackCategory = schedule.type === 'income' ? 'Other' : 'Holding Cost';
    const cleanCategory = (schedule.category || fallbackCategory).trim() || fallbackCategory;
    const cleanDesc =
      (schedule.descriptor || '').trim() ||
      cleanCategory ||
      (schedule.type === 'income' ? 'Regular Income' : 'Regular Payment');
    const cleanAmount = Number.isFinite(Number(schedule.amount)) ? Number(schedule.amount) : 0;
    const cleanGst: 'INC' | 'EX' = schedule.gstType === 'EX' ? 'EX' : 'INC';

    dates.forEach(dateStr => {
      const id = `cf-rec-${safeScheduleId}-${dateStr}`;
      const prev =
        existingRecurringById.get(id) ||
        existingRecurringByKey.get(`${schedule.id}::${dateStr}`);

      if (prev?.status === 'paid') {
        retained.add(prev);
        (existingIncomes.includes(prev) ? generatedIncomes : generatedExpenses).push(prev);
        return;
      }
      if (prev) retained.add(prev);
      const occurrence: CashFlowItem = {
        id,
        category: cleanCategory,
        description: cleanDesc,
        date: dateStr,
        amount: cleanAmount,
        gstType: cleanGst,
        status: 'projected',
        link: prev?.link || '',
        recurringPaymentId: schedule.id,
        recurringFrequency: schedule.frequency,
        ...(prev?.duplicateDismissed ? { duplicateDismissed: true } : {})
      };

      if (schedule.type === 'income') {
        generatedIncomes.push(occurrence);
      } else {
        generatedExpenses.push(occurrence);
      }
    });
  });

  // Keep settled or documented transactions when a schedule is shortened or removed.
  function historical(items: CashFlowItem[]) {
    return items.filter(item => item?.recurringPaymentId && !retained.has(item) && (item.status === 'paid' || item.link));
  }
  return {
    incomes: [...manualIncomes, ...generatedIncomes, ...historical(existingIncomes)],
    expenses: [...manualExpenses, ...generatedExpenses, ...historical(existingExpenses)]
  };
};

export const INCOME_CATEGORIES = [
  'Sales',
  'Progress Payment',
  'Deposit',
  'Grant',
  'Rental',
  'Equity',
  'Refund',
  'Other'
];

export const EXPENSE_CATEGORIES = [
  'Deposit',
  'Settlement',
  'Soft Cost',
  'Holding Cost',
  'Build Cost',
  'Civil Works',
  'Council Fees',
  'Materials',
  'Subcontractor',
  'Consultant / Engineering',
  'Legal',
  'Marketing',
  'Demolition',
  'Utilities',
  'Insurance',
  'Other'
];

export interface CashFlowPreset {
  label: string;
  category: string;
  description: string;
  milestoneKey?: MilestonePresetKey;
}

export const INCOME_PRESETS: CashFlowPreset[] = [
  {
    label: 'Sale Price (Exit)',
    category: 'Sales',
    description: 'Anticipated Sale Price (Completion / Exit)',
    milestoneKey: 'salePrice'
  },
  {
    label: 'Progress Payment',
    category: 'Progress Payment',
    description: 'Customer progress claim'
  },
  {
    label: 'Rental / Lease',
    category: 'Rental',
    description: 'Rental or lease income'
  },
  {
    label: 'Grant / Rebate',
    category: 'Grant',
    description: 'Government grant or rebate'
  }
];

export const EXPENSE_PRESETS: CashFlowPreset[] = [
  {
    label: 'Initial Deposit',
    category: 'Deposit',
    description: 'Initial Deposit',
    milestoneKey: 'initialDeposit'
  },
  {
    label: 'Final Deposit',
    category: 'Deposit',
    description: 'Final Deposit',
    milestoneKey: 'finalDeposit'
  },
  {
    label: 'Settlement',
    category: 'Settlement',
    description: 'Settlement Figure',
    milestoneKey: 'settlementFigure'
  },
  {
    label: 'Soft Cost',
    category: 'Soft Cost',
    description: 'Consultants, permits & legal',
    milestoneKey: 'softCost'
  },
  {
    label: 'Holding Cost',
    category: 'Holding Cost',
    description: 'Interest, land tax & rates',
    milestoneKey: 'holdingCost'
  },
  {
    label: 'Build Cost',
    category: 'Build Cost',
    description: 'Construction contract hard cost',
    milestoneKey: 'buildCost'
  }
];

export const LEGACY_MILESTONE_FIELDS = [
  'initialDeposit',
  'initialDepositDate',
  'finalDeposit',
  'finalDepositDate',
  'settlementFigure',
  'settlementDate',
  'softCost',
  'softCostDate',
  'holdingCost',
  'holdingCostDate',
  'holdingCostNotes',
  'buildCost',
  'buildCostDate',
  'buildCostNotes',
  'salePrice',
  'salePriceDate'
] as const;

export interface DuplicateMatchPair {
  key: string;
  flow: 'inflow' | 'outflow';
  primaryItem: CashFlowItem;
  secondaryItem: CashFlowItem;
  reason: string;
  severity: 'exact' | 'close';
}

export interface ProjectFinancialSummary {
  totalIncome: number;
  paidIncome: number;
  projectedIncome: number;
  totalExpenses: number;
  paidExpenses: number;
  projectedExpenses: number;
  netProjected: number;
  netActual: number;
  marginPct: number;
  incomeCount: number;
  expenseCount: number;
  buildCostTotal: number;
  categoryTotals: {
    deposits: number;
    settlement: number;
    softCosts: number;
    holdingCosts: number;
    buildCosts: number;
    otherExpenses: number;
    salesIncome: number;
    otherIncome: number;
  };
}

export const hasLegacyMilestoneFields = (p: Partial<Project> | null | undefined): boolean => {
  if (!p || typeof p !== 'object') return false;
  return LEGACY_MILESTONE_FIELDS.some(field => (p as any)[field] !== undefined);
};

const safeProjectDefaultDate = (startDate?: number): string => {
  const fallbackToday = new Date().toISOString().split('T')[0];
  if (!startDate) return fallbackToday;
  const parsed = new Date(startDate);
  return Number.isNaN(parsed.getTime()) ? fallbackToday : parsed.toISOString().split('T')[0];
};

export const normalizeCategoryText = (value?: string): string => {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
};

export const getSemanticCategoryGroup = (
  flow: 'inflow' | 'outflow',
  category?: string,
  description?: string,
  milestoneKey?: MilestonePresetKey
): string => {
  if (milestoneKey) {
    switch (milestoneKey) {
      case 'salePrice':
        return 'sales';
      case 'initialDeposit':
      case 'finalDeposit':
        return 'deposit';
      case 'settlementFigure':
        return 'settlement';
      case 'softCost':
        return 'soft_cost';
      case 'holdingCost':
        return 'holding_cost';
      case 'buildCost':
        return 'build_cost';
    }
  }

  const cat = normalizeCategoryText(category);
  const desc = normalizeCategoryText(description);
  const combined = `${cat} ${desc}`.trim();

  if (flow === 'inflow') {
    if (cat === 'sales' || cat.includes('sale') || combined.includes('sale price') || combined.includes('exit')) {
      return 'sales';
    }
    if (cat.includes('deposit')) return 'deposit';
    if (cat.includes('grant') || cat.includes('rebate')) return 'grant';
    if (cat.includes('rent') || cat.includes('lease')) return 'rental';
    if (cat.includes('progress')) return 'progress';
    return cat || 'other_income';
  }

  if (cat.includes('deposit') || combined.includes('initial deposit') || combined.includes('final deposit')) {
    return 'deposit';
  }
  if (cat.includes('settlement')) {
    return 'settlement';
  }
  if (
    cat.includes('soft cost') ||
    cat.includes('consultant') ||
    cat.includes('engineering') ||
    cat.includes('legal') ||
    cat.includes('council') ||
    cat.includes('permit') ||
    cat.includes('design') ||
    cat.includes('architect') ||
    cat.includes('survey')
  ) {
    return 'soft_cost';
  }
  if (
    cat.includes('holding') ||
    cat.includes('interest') ||
    cat.includes('land tax') ||
    cat.includes('rates') ||
    cat.includes('finance')
  ) {
    return 'holding_cost';
  }
  if (
    cat.includes('build cost') ||
    cat.includes('construction') ||
    cat.includes('subcontractor') ||
    cat.includes('civil works') ||
    cat.includes('hard cost') ||
    cat.includes('builder')
  ) {
    return 'build_cost';
  }
  return cat || 'other_expense';
};

const isDistinctDepositStagePair = (a: CashFlowItem, b: CashFlowItem): boolean => {
  const aKey = a.milestoneKey;
  const bKey = b.milestoneKey;
  if (
    (aKey === 'initialDeposit' && bKey === 'finalDeposit') ||
    (aKey === 'finalDeposit' && bKey === 'initialDeposit')
  ) {
    return true;
  }
  const aText = `${normalizeCategoryText(a.category)} ${normalizeCategoryText(a.description)}`;
  const bText = `${normalizeCategoryText(b.category)} ${normalizeCategoryText(b.description)}`;
  const aIsInitial = aText.includes('initial');
  const aIsFinal = aText.includes('final') || aText.includes('second');
  const bIsInitial = bText.includes('initial');
  const bIsFinal = bText.includes('final') || bText.includes('second');
  return (aIsInitial && bIsFinal) || (aIsFinal && bIsInitial);
};

const sanitizeCashFlowItem = (item: CashFlowItem, fallbackId: string, fallbackCategory: string): CashFlowItem => {
  const cleaned: CashFlowItem = {
    ...item,
    id: item.id || fallbackId,
    category: (item.category || fallbackCategory).trim() || fallbackCategory,
    description: item.description || '',
    date: item.date || '',
    amount: Number.isFinite(Number(item.amount)) ? Number(item.amount) : 0,
    gstType: item.gstType === 'EX' ? 'EX' : 'INC',
    status: item.status === 'paid' ? 'paid' : 'projected',
    link: item.link || ''
  };
  if (item.milestoneKey) cleaned.milestoneKey = item.milestoneKey;
  if (item.duplicateDismissed) cleaned.duplicateDismissed = true;
  if (item.recurringPaymentId) cleaned.recurringPaymentId = item.recurringPaymentId;
  if (item.recurringFrequency) cleaned.recurringFrequency = item.recurringFrequency;
  return cleaned;
};

interface LegacyCandidateSpec {
  flow: 'inflow' | 'outflow';
  milestoneKey: MilestonePresetKey;
  idPrefix: string;
  legacyOldIdPrefix: string;
  amountK?: number;
  date?: string;
  category: string;
  description: string;
}

/**
 * Deterministically converts any legacy milestone figures ($'000s) into unified
 * dollar-denominated CashFlowItem entries, auto-deduplicating exact matches while
 * preserving differing close-match entries for user review.
 */
export const migrateLegacyFinancialsToCashFlow = (
  p: Partial<Project>
): { incomes: CashFlowItem[]; expenses: CashFlowItem[]; autoDeduplicatedCount: number } => {
  const projectIdKey = (p.id || 'draft').toString().replace(/[^a-zA-Z0-9_-]/g, '_');
  const defaultDate = safeProjectDefaultDate(p.startDate);

  const rawIncomes: CashFlowItem[] = Array.isArray(p.incomes)
    ? p.incomes
        .filter((i): i is CashFlowItem => Boolean(i && typeof i === 'object'))
        .map((i, idx) => sanitizeCashFlowItem(i, `inc-${projectIdKey}-${idx}`, 'Sales'))
    : [];

  const rawExpenses: CashFlowItem[] = Array.isArray(p.expenses)
    ? p.expenses
        .filter((e): e is CashFlowItem => Boolean(e && typeof e === 'object'))
        .map((e, idx) => sanitizeCashFlowItem(e, `exp-${projectIdKey}-${idx}`, 'Other'))
    : [];

  // Deduplicate by identical ID defensively
  const dedupeById = (items: CashFlowItem[]): CashFlowItem[] => {
    const seen = new Set<string>();
    return items.filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  };

  const incomes = dedupeById(rawIncomes);
  const expenses = dedupeById(rawExpenses);
  let autoDeduplicatedCount = 0;

  const buildDesc = [p.builderName, p.buildCostNotes].filter(Boolean).join(' - ') || 'Construction contract hard cost';

  const candidates: LegacyCandidateSpec[] = [
    {
      flow: 'inflow',
      milestoneKey: 'salePrice',
      idPrefix: 'cf-ms-sale',
      legacyOldIdPrefix: 'inc-sale-',
      amountK: p.salePrice,
      date: p.salePriceDate,
      category: 'Sales',
      description: 'Anticipated Sale Price (Completion / Exit)'
    },
    {
      flow: 'outflow',
      milestoneKey: 'initialDeposit',
      idPrefix: 'cf-ms-init-dep',
      legacyOldIdPrefix: 'exp-init-dep-',
      amountK: p.initialDeposit,
      date: p.initialDepositDate,
      category: 'Deposit',
      description: 'Initial Deposit'
    },
    {
      flow: 'outflow',
      milestoneKey: 'finalDeposit',
      idPrefix: 'cf-ms-final-dep',
      legacyOldIdPrefix: 'exp-final-dep-',
      amountK: p.finalDeposit,
      date: p.finalDepositDate,
      category: 'Deposit',
      description: 'Final Deposit'
    },
    {
      flow: 'outflow',
      milestoneKey: 'settlementFigure',
      idPrefix: 'cf-ms-settlement',
      legacyOldIdPrefix: 'exp-settlement-',
      amountK: p.settlementFigure,
      date: p.settlementDate,
      category: 'Settlement',
      description: 'Settlement Figure'
    },
    {
      flow: 'outflow',
      milestoneKey: 'softCost',
      idPrefix: 'cf-ms-soft-cost',
      legacyOldIdPrefix: 'exp-soft-cost-',
      amountK: p.softCost,
      date: p.softCostDate,
      category: 'Soft Cost',
      description: 'Consultants, permits & legal'
    },
    {
      flow: 'outflow',
      milestoneKey: 'holdingCost',
      idPrefix: 'cf-ms-holding-cost',
      legacyOldIdPrefix: 'exp-holding-cost-',
      amountK: p.holdingCost,
      date: p.holdingCostDate,
      category: 'Holding Cost',
      description: p.holdingCostNotes || 'Interest, land tax & rates'
    },
    {
      flow: 'outflow',
      milestoneKey: 'buildCost',
      idPrefix: 'cf-ms-build-cost',
      legacyOldIdPrefix: 'exp-build-cost-',
      amountK: p.buildCost,
      date: p.buildCostDate,
      category: 'Build Cost',
      description: buildDesc
    }
  ];

  for (const spec of candidates) {
    const amountK = Number(spec.amountK);
    if (!Number.isFinite(amountK) || amountK <= 0) continue;

    const amountDollars = Math.round(amountK * 1000);
    const deterministicId = `${spec.idPrefix}-${projectIdKey}`;
    const targetList = spec.flow === 'inflow' ? incomes : expenses;

    const candidate: CashFlowItem = {
      id: deterministicId,
      category: spec.category,
      description: spec.description,
      date: spec.date || defaultDate,
      amount: amountDollars,
      gstType: 'INC',
      status: 'projected',
      link: '',
      milestoneKey: spec.milestoneKey
    };

    // 1. Already migrated by deterministic ID, milestoneKey, or old auto-migrated ID prefix
    const alreadyPresentIdx = targetList.findIndex(
      existing =>
        existing.id === deterministicId ||
        existing.milestoneKey === spec.milestoneKey ||
        existing.id.startsWith(spec.legacyOldIdPrefix)
    );
    if (alreadyPresentIdx !== -1) {
      const existing = targetList[alreadyPresentIdx];
      targetList[alreadyPresentIdx] = {
        ...existing,
        milestoneKey: existing.milestoneKey || spec.milestoneKey,
        date: existing.date || candidate.date,
        description: existing.description || candidate.description
      };
      autoDeduplicatedCount++;
      continue;
    }

    // 2. Tier 1 Auto-Deduplication: Exact semantic group, compatible date and equal amount in cents
    const candidateGroup = getSemanticCategoryGroup(
      spec.flow,
      candidate.category,
      candidate.description,
      candidate.milestoneKey
    );

    const exactMatchIdx = targetList.findIndex(existing => {
      if (existing.recurringPaymentId || (spec.date && existing.date && spec.date !== existing.date)) return false;
      if (isDistinctDepositStagePair(existing, candidate)) return false;
      const existingGroup = getSemanticCategoryGroup(
        spec.flow,
        existing.category,
        existing.description,
        existing.milestoneKey
      );
      if (existingGroup !== candidateGroup) return false;
      return Math.round(existing.amount * 100) === Math.round(amountDollars * 100);
    });

    if (exactMatchIdx !== -1) {
      const existing = targetList[exactMatchIdx];
      targetList[exactMatchIdx] = {
        ...existing,
        date: existing.date || candidate.date,
        description: existing.description || candidate.description,
        milestoneKey: existing.milestoneKey || spec.milestoneKey
      };
      autoDeduplicatedCount++;
      continue;
    }

    // 3. No exact match found -> append to unified ledger (close matches will be flagged by detector)
    targetList.push(candidate);
  }

  return { incomes, expenses, autoDeduplicatedCount };
};

/**
 * Unifies a project's legacy milestone figures into incomes[] and expenses[],
 * marks financialsUnified = true, and clears legacy milestone fields so duplicates
 * never re-appear on subsequent loads. Preserves builderName and capital structure fields.
 */
export const migrateProjectToNewCashFlow = (p: Project): Project => {
  const { incomes, expenses } = migrateLegacyFinancialsToCashFlow(p);
  const recurringPayments = Array.isArray(p.recurringPayments)
    ? p.recurringPayments.filter((r): r is RecurringPayment => Boolean(r && typeof r === 'object'))
    : [];
  const synced =
    recurringPayments.length > 0
      ? syncRecurringPaymentsToCashFlow(recurringPayments, incomes, expenses)
      : { incomes, expenses };

  const unified: Project = {
    ...p,
    incomes: synced.incomes,
    expenses: synced.expenses,
    recurringPayments,
    financialsUnified: true
  };

  for (const field of LEGACY_MILESTONE_FIELDS) {
    delete (unified as any)[field];
  }

  return unified;
};

/**
 * Detects potential duplicate or close-match pairs in a project's unified ledger
 * so Project Settings can flag them inline for one-click user resolution.
 */
export const detectCloseDuplicatePairs = (
  incomes: CashFlowItem[] = [],
  expenses: CashFlowItem[] = []
): DuplicateMatchPair[] => {
  const pairs: DuplicateMatchPair[] = [];
  const seenKeys = new Set<string>();

  const scanList = (items: CashFlowItem[], flow: 'inflow' | 'outflow') => {
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (!a || a.duplicateDismissed) continue;

      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        if (!b || b.duplicateDismissed) continue;

        if (isDistinctDepositStagePair(a, b)) continue;

        // Same recurring schedule occurrences are intentional and never duplicates
        if (a.recurringPaymentId && b.recurringPaymentId && a.recurringPaymentId === b.recurringPaymentId) {
          continue;
        }

        const groupA = getSemanticCategoryGroup(flow, a.category, a.description, a.milestoneKey);
        const groupB = getSemanticCategoryGroup(flow, b.category, b.description, b.milestoneKey);
        if (groupA !== groupB) continue;

        const amtA = Number(a.amount) || 0;
        const amtB = Number(b.amount) || 0;
        const sameAmount = amtA > 0 && amtB > 0 && Math.abs(amtA - amtB) <= 1;
        const sameDate = Boolean(a.date && b.date && a.date === b.date);
        const hasMilestoneItem = Boolean(a.milestoneKey || b.milestoneKey);
        const sameCategory = normalizeCategoryText(a.category) === normalizeCategoryText(b.category);

        // Avoid flooding duplicate warnings for recurring series unless exact same date & amount collide
        if ((a.recurringPaymentId || b.recurringPaymentId) && !(sameDate && sameAmount)) {
          continue;
        }

        let severity: 'exact' | 'close' | null = null;
        let reason = '';

        if (sameAmount && sameCategory) {
          severity = 'exact';
          reason = `Duplicate ${a.category} entry with identical amount ($${amtA.toLocaleString()})`;
        } else if (sameAmount) {
          severity = 'exact';
          reason = `Matching amount ($${amtA.toLocaleString()}) across overlapping categories (${a.category} & ${b.category})`;
        } else if (hasMilestoneItem) {
          severity = 'close';
          reason = sameCategory
            ? `Overlapping ${a.category} milestone & itemized entries`
            : `Possible overlap between ${a.category} and ${b.category}`;
        } else if (sameCategory && sameDate && amtA > 0 && amtB > 0) {
          severity = 'close';
          reason = `Two ${a.category} entries scheduled on the same date`;
        }

        if (!severity) continue;

        const key = `${flow}:${[a.id, b.id].sort().join('::')}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        // Place the non-milestone (itemized) entry first as primaryItem when comparing milestone vs itemized
        const [primaryItem, secondaryItem] =
          a.milestoneKey && !b.milestoneKey ? [b, a] : [a, b];

        pairs.push({
          key,
          flow,
          primaryItem,
          secondaryItem,
          reason,
          severity
        });
      }
    }
  };

  scanList(incomes, 'inflow');
  scanList(expenses, 'outflow');
  return pairs;
};

/**
 * Computes consistent unified financial totals and category rollups for a single project.
 */
export const getProjectFinancialSummary = (project: Partial<Project>): ProjectFinancialSummary => {
  const { incomes, expenses } = hasLegacyMilestoneFields(project)
    ? migrateLegacyFinancialsToCashFlow(project)
    : {
        incomes: Array.isArray(project.incomes) ? project.incomes : [],
        expenses: Array.isArray(project.expenses) ? project.expenses : []
      };

  let totalIncome = 0;
  let paidIncome = 0;
  let salesIncome = 0;
  let otherIncome = 0;

  incomes.forEach(inc => {
    const amt = Number(inc?.amount) || 0;
    totalIncome += amt;
    if (inc?.status === 'paid') paidIncome += amt;
    const grp = getSemanticCategoryGroup('inflow', inc?.category, inc?.description, inc?.milestoneKey);
    if (grp === 'sales') salesIncome += amt;
    else otherIncome += amt;
  });

  let totalExpenses = 0;
  let paidExpenses = 0;
  let deposits = 0;
  let settlement = 0;
  let softCosts = 0;
  let holdingCosts = 0;
  let buildCosts = 0;
  let otherExpenses = 0;

  expenses.forEach(exp => {
    const amt = Number(exp?.amount) || 0;
    totalExpenses += amt;
    if (exp?.status === 'paid') paidExpenses += amt;
    const grp = getSemanticCategoryGroup('outflow', exp?.category, exp?.description, exp?.milestoneKey);
    switch (grp) {
      case 'deposit':
        deposits += amt;
        break;
      case 'settlement':
        settlement += amt;
        break;
      case 'soft_cost':
        softCosts += amt;
        break;
      case 'holding_cost':
        holdingCosts += amt;
        break;
      case 'build_cost':
        buildCosts += amt;
        break;
      default:
        otherExpenses += amt;
        break;
    }
  });

  const projectedIncome = totalIncome - paidIncome;
  const projectedExpenses = totalExpenses - paidExpenses;
  const netProjected = totalIncome - totalExpenses;
  const netActual = paidIncome - paidExpenses;
  const marginPct = totalIncome > 0 ? Math.round((netProjected / totalIncome) * 100) : 0;

  return {
    totalIncome,
    paidIncome,
    projectedIncome,
    totalExpenses,
    paidExpenses,
    projectedExpenses,
    netProjected,
    netActual,
    marginPct,
    incomeCount: incomes.length,
    expenseCount: expenses.length,
    buildCostTotal: buildCosts,
    categoryTotals: {
      deposits,
      settlement,
      softCosts,
      holdingCosts,
      buildCosts,
      otherExpenses,
      salesIncome,
      otherIncome
    }
  };
};

export const getUnifiedCashFlowTransactions = (projects: Project[]): CashFlowTransaction[] => {
  const transactions: CashFlowTransaction[] = [];

  projects
    .filter(p => !p.isArchived)
    .forEach(p => {
      const { incomes, expenses } = hasLegacyMilestoneFields(p)
        ? migrateLegacyFinancialsToCashFlow(p)
        : { incomes: p.incomes || [], expenses: p.expenses || [] };

      const defaultDate = safeProjectDefaultDate(p.startDate);

      incomes.forEach((inc, idx) => {
        if (!inc) return;
        const amt = Number(inc.amount) || 0;
        const dateStr = inc.date || defaultDate;
        const parsedTs = new Date(dateStr).getTime();
        transactions.push({
          id: inc.id || `${p.id}-income-${idx}`,
          projectId: p.id,
          projectName: p.name,
          projectDisplayId: p.displayId,
          company: p.company,
          item: inc.description || inc.category || 'Income',
          category: inc.category || 'Income',
          description: inc.description || '',
          type: 'inflow',
          amountK: amt / 1000,
          amount: amt,
          gstType: inc.gstType || 'INC',
          status: inc.status || 'projected',
          source: 'unified',
          milestoneKey: inc.milestoneKey,
          recurringPaymentId: inc.recurringPaymentId,
          recurringFrequency: inc.recurringFrequency,
          link: inc.link,
          date: dateStr,
          timestamp: Number.isNaN(parsedTs) ? 0 : parsedTs
        });
      });

      expenses.forEach((exp, idx) => {
        if (!exp) return;
        const amt = Number(exp.amount) || 0;
        const dateStr = exp.date || defaultDate;
        const parsedTs = new Date(dateStr).getTime();
        transactions.push({
          id: exp.id || `${p.id}-expense-${idx}`,
          projectId: p.id,
          projectName: p.name,
          projectDisplayId: p.displayId,
          company: p.company,
          item: exp.description || exp.category || 'Expense',
          category: exp.category || 'Expense',
          description: exp.description || '',
          type: 'outflow',
          amountK: amt / 1000,
          amount: amt,
          gstType: exp.gstType || 'INC',
          status: exp.status || 'projected',
          source: 'unified',
          milestoneKey: exp.milestoneKey,
          recurringPaymentId: exp.recurringPaymentId,
          recurringFrequency: exp.recurringFrequency,
          link: exp.link,
          date: dateStr,
          timestamp: Number.isNaN(parsedTs) ? 0 : parsedTs
        });
      });
    });

  transactions.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.type !== b.type) return a.type === 'outflow' ? -1 : 1;
    return a.projectName.localeCompare(b.projectName);
  });

  return transactions;
};

export const getProjectCashFlowTransactions = (
  projects: Project[],
  _source?: 'all' | 'milestone' | 'itemized' | 'unified'
): CashFlowTransaction[] => {
  return getUnifiedCashFlowTransactions(projects);
};

export const formatCurrency = (val: number, inThousands = false): string => {
  if (inThousands) {
    return `$${val.toLocaleString(undefined, { maximumFractionDigits: 1 })}k`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0
  }).format(val);
};

export const formatCompactK = (amountDollars: number): string => {
  const k = amountDollars / 1000;
  const formatted = Math.abs(k).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1
  });
  return `${k < 0 ? '-' : ''}$${formatted}k`;
};

export const formatDateWithSettings = (
  dateStr: string | number | undefined,
  format: 'DD/MM/YY' | 'MM/DD/YY' = 'DD/MM/YY'
): string => {
  if (!dateStr) return 'N/A';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return format === 'DD/MM/YY' ? `${day}/${month}/${year}` : `${month}/${day}/${year}`;
};

export interface CashFlowExcelOptions {
  projects: Project[];
  settings: AppSettings;
  filterProjectId?: string;
  startDate?: string;
  endDate?: string;
  filterType?: 'ALL' | 'inflow' | 'outflow';
  filterItem?: string;
  filterStatus?: 'ALL' | 'projected' | 'paid';
}

export const exportCashFlowToExcel = (options: CashFlowExcelOptions) => {
  const { projects, settings, filterProjectId, startDate, endDate, filterType, filterItem, filterStatus } = options;

  let targetProjects = projects.filter(p => !p.isArchived);
  if (filterProjectId && filterProjectId !== 'ALL') {
    targetProjects = targetProjects.filter(p => p.id === filterProjectId);
  }

  let txs = getUnifiedCashFlowTransactions(targetProjects);

  if (startDate) {
    txs = txs.filter(t => t.date >= startDate);
  }
  if (endDate) {
    txs = txs.filter(t => t.date <= endDate);
  }
  if (filterType && filterType !== 'ALL') {
    txs = txs.filter(t => t.type === filterType);
  }
  if (filterItem && filterItem !== 'ALL') {
    txs = txs.filter(t => t.item === filterItem || t.category === filterItem);
  }
  if (filterStatus && filterStatus !== 'ALL') {
    txs = txs.filter(t => (t.status || 'projected') === filterStatus);
  }

  // Sheet 1: Unified Cash Flow Schedule
  let runningBalance = 0;
  const scheduleRows = txs.map(t => {
    const netMultiplier = t.type === 'inflow' ? 1 : -1;
    const netAmount = t.amount * netMultiplier;
    runningBalance += netAmount;

    return {
      'Estimated Date': formatDateWithSettings(t.date, settings.dateFormat),
      'ISO Date': t.date,
      'Project ID': t.projectDisplayId || '',
      'Project Name': t.projectName,
      'Company': t.company || '',
      'Category': t.category || t.item,
      'Description': t.description || '',
      'Schedule': t.recurringFrequency ? getRecurringFrequencyLabel(t.recurringFrequency) : 'One-off',
      'Flow Type': t.type === 'inflow' ? 'Cash Inflow (Income)' : 'Cash Outflow (Expense)',
      'Status': t.status === 'paid' ? 'Paid' : 'Projected',
      'GST': t.gstType || 'INC',
      "Amount ($'000s)": Number(t.amountK.toFixed(2)),
      'Amount ($)': t.amount,
      'Net Cash Flow ($)': netAmount,
      'Cumulative Balance ($)': runningBalance,
      'Link': t.link || ''
    };
  });

  // Sheet 2: Unified Project Financial Summary
  const summaryRows = targetProjects.map(p => {
    const summary = getProjectFinancialSummary(p);

    return {
      'Project ID': p.displayId || '',
      'Project Name': p.name,
      'Company': p.company || '',
      'Category': p.type || '',
      'Start Date': formatDateWithSettings(p.startDate, settings.dateFormat),
      'Total Income ($)': summary.totalIncome,
      'Paid Income ($)': summary.paidIncome,
      'Remaining Projected Income ($)': summary.projectedIncome,
      'Total Expenses ($)': summary.totalExpenses,
      'Paid Expenses ($)': summary.paidExpenses,
      'Remaining Projected Expenses ($)': summary.projectedExpenses,
      'Deposits ($)': summary.categoryTotals.deposits,
      'Settlement ($)': summary.categoryTotals.settlement,
      'Soft Costs ($)': summary.categoryTotals.softCosts,
      'Holding Costs ($)': summary.categoryTotals.holdingCosts,
      'Build & Construction ($)': summary.categoryTotals.buildCosts,
      'Other Expenses ($)': summary.categoryTotals.otherExpenses,
      'Net Projected Cash Flow ($)': summary.netProjected,
      'Net Actual Cash Flow ($)': summary.netActual,
      'Margin (%)': summary.marginPct,
      "Value at Completion ($'000s)": p.valueAtCompletion || 0,
      "Projected Profit ($'000s)": p.profit || 0,
      "Cash Requirement ($'000s)": p.cashRequirement || 0,
      "Debt Requirement ($'000s)": p.debtRequirement || 0
    };
  });

  const wb = XLSX.utils.book_new();

  const wsSchedule = XLSX.utils.json_to_sheet(
    scheduleRows.length > 0
      ? scheduleRows
      : [
          {
            'Estimated Date': '',
            'ISO Date': '',
            'Project ID': '',
            'Project Name': 'No transactions found',
            'Company': '',
            'Category': '',
            'Description': '',
            'Schedule': '',
            'Flow Type': '',
            'Status': '',
            'GST': '',
            "Amount ($'000s)": 0,
            'Amount ($)': 0,
            'Net Cash Flow ($)': 0,
            'Cumulative Balance ($)': 0,
            'Link': ''
          }
        ]
  );
  wsSchedule['!cols'] = [
    { wch: 15 },
    { wch: 12 },
    { wch: 12 },
    { wch: 28 },
    { wch: 20 },
    { wch: 20 },
    { wch: 32 },
    { wch: 14 },
    { wch: 24 },
    { wch: 12 },
    { wch: 8 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 22 },
    { wch: 30 }
  ];
  XLSX.utils.book_append_sheet(wb, wsSchedule, 'Cash Flow Schedule');

  const wsSummary = XLSX.utils.json_to_sheet(
    summaryRows.length > 0
      ? summaryRows
      : [
          {
            'Project ID': '',
            'Project Name': 'No projects available',
            'Company': '',
            'Category': '',
            'Start Date': '',
            'Total Income ($)': 0,
            'Paid Income ($)': 0,
            'Remaining Projected Income ($)': 0,
            'Total Expenses ($)': 0,
            'Paid Expenses ($)': 0,
            'Remaining Projected Expenses ($)': 0,
            'Deposits ($)': 0,
            'Settlement ($)': 0,
            'Soft Costs ($)': 0,
            'Holding Costs ($)': 0,
            'Build & Construction ($)': 0,
            'Other Expenses ($)': 0,
            'Net Projected Cash Flow ($)': 0,
            'Net Actual Cash Flow ($)': 0,
            'Margin (%)': 0,
            "Value at Completion ($'000s)": 0,
            "Projected Profit ($'000s)": 0,
            "Cash Requirement ($'000s)": 0,
            "Debt Requirement ($'000s)": 0
          }
        ]
  );
  wsSummary['!cols'] = [
    { wch: 12 },
    { wch: 28 },
    { wch: 20 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 24 },
    { wch: 18 },
    { wch: 18 },
    { wch: 24 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 22 },
    { wch: 18 },
    { wch: 24 },
    { wch: 22 },
    { wch: 12 },
    { wch: 22 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 }
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Projects Financial Summary');

  // Sheet 3: Monthly Aggregate Summary
  const monthlyMap: Record<string, { month: string; inflows: number; outflows: number }> = {};
  txs.forEach(t => {
    const monthKey = t.date.slice(0, 7) || 'Unspecified';
    if (!monthlyMap[monthKey]) {
      monthlyMap[monthKey] = { month: monthKey, inflows: 0, outflows: 0 };
    }
    if (t.type === 'inflow') {
      monthlyMap[monthKey].inflows += t.amount;
    } else {
      monthlyMap[monthKey].outflows += t.amount;
    }
  });

  const sortedMonths = Object.keys(monthlyMap).sort();
  let monthlyRunning = 0;
  const monthlyRows = sortedMonths.map(mKey => {
    const data = monthlyMap[mKey];
    const net = data.inflows - data.outflows;
    monthlyRunning += net;
    return {
      'Month': data.month,
      'Total Inflows ($)': data.inflows,
      'Total Outflows ($)': data.outflows,
      'Net Cash Flow ($)': net,
      'Cumulative Balance ($)': monthlyRunning
    };
  });

  if (monthlyRows.length > 0) {
    const wsMonthly = XLSX.utils.json_to_sheet(monthlyRows);
    wsMonthly['!cols'] = [{ wch: 14 }, { wch: 22 }, { wch: 22 }, { wch: 20 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, wsMonthly, 'Monthly Summary');
  }

  const dateStamp = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `ProjectFlow_Cash_Flow_Report_${dateStamp}.xlsx`);
};

export const exportCashFlowToCSV = (options: CashFlowExcelOptions) => {
  const { projects, settings, filterProjectId, startDate, endDate, filterType, filterItem, filterStatus } = options;

  let targetProjects = projects.filter(p => !p.isArchived);
  if (filterProjectId && filterProjectId !== 'ALL') {
    targetProjects = targetProjects.filter(p => p.id === filterProjectId);
  }

  let txs = getUnifiedCashFlowTransactions(targetProjects);
  if (startDate) txs = txs.filter(t => t.date >= startDate);
  if (endDate) txs = txs.filter(t => t.date <= endDate);
  if (filterType && filterType !== 'ALL') txs = txs.filter(t => t.type === filterType);
  if (filterItem && filterItem !== 'ALL') txs = txs.filter(t => t.item === filterItem || t.category === filterItem);
  if (filterStatus && filterStatus !== 'ALL') txs = txs.filter(t => (t.status || 'projected') === filterStatus);

  const headers = [
    'Date',
    'Project ID',
    'Project Name',
    'Company',
    'Category',
    'Description',
    'Schedule',
    'Flow Type',
    'Status',
    'GST',
    "Amount ($'000s)",
    'Amount ($)',
    'Net Amount ($)',
    'Cumulative Balance ($)',
    'Link'
  ];

  let runningBalance = 0;
  const rows = txs.map(t => {
    const netMultiplier = t.type === 'inflow' ? 1 : -1;
    const netAmount = t.amount * netMultiplier;
    runningBalance += netAmount;

    return [
      `"${formatDateWithSettings(t.date, settings.dateFormat)}"`,
      `"${t.projectDisplayId || ''}"`,
      `"${t.projectName.replace(/"/g, '""')}"`,
      `"${(t.company || '').replace(/"/g, '""')}"`,
      `"${(t.category || t.item).replace(/"/g, '""')}"`,
      `"${(t.description || '').replace(/"/g, '""')}"`,
      `"${t.recurringFrequency ? getRecurringFrequencyLabel(t.recurringFrequency) : 'One-off'}"`,
      `"${t.type === 'inflow' ? 'Income' : 'Expense'}"`,
      `"${t.status === 'paid' ? 'Paid' : 'Projected'}"`,
      `"${t.gstType || 'INC'}"`,
      Number(t.amountK.toFixed(2)),
      t.amount,
      netAmount,
      runningBalance,
      `"${(t.link || '').replace(/"/g, '""')}"`
    ].join(',');
  });

  const csvContent = [headers.join(','), ...rows].join('\r\n');
  const encodedUri = URL.createObjectURL(new Blob([csvContent], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `ProjectFlow_Cash_Flow_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(encodedUri), 0);
};
