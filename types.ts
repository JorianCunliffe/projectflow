
export enum SubtaskStatus {
  COMPLETE = 'Complete',
  NOT_COMPLETE = 'Not Complete',
  NOT_STARTED = 'Not started',
  STARTED = 'Started',
  HELD = 'Held'
}

export enum ProjectType {
  SUBDIVISION = 'Subdivision',
  GREENFIELD = 'Greenfield Development',
  OTHER = 'Other'
}

export interface TeamMemberDetails {
  email?: string;
  phone?: string;
}

export interface AppSettings {
  projectTypes: string[];
  companies: string[];
  people: string[];
  roles: string[];
  folders?: string[];
  teamMemberDetails?: Record<string, TeamMemberDetails>; // name -> details
  statuses: string[];
  dateFormat: 'DD/MM/YY' | 'MM/DD/YY';
  nextProjectId?: number;
  nextTaskId?: number;
}

export interface Subtask {
  id: string;
  displayId?: string;
  name: string;
  assignedTo: string;
  role?: string;
  description: string;
  notes: string;
  commentHistory?: { text: string; status: string; timestamp: number; author?: string }[];
  status: string;
  link?: string; // optional external resource link
  completedAt?: number; // timestamp when status became 'Complete'
  
  // RACI & Approvals
  accountable?: string;
  consulted?: string[];
  informed?: string[];
  requiresApproval?: boolean;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  
  // Hold state
  holdOwner?: string;
  holdQuestion?: string;

  // Extended Metadata
  estimatedTime?: number;
  actualTime?: number;
  timeUnit?: 'hours' | 'days' | 'weeks';
  dueDate?: number; // timestamp
  isImportant?: boolean;
  isToday?: boolean;
  todayDate?: string; // YYYY-MM-DD
  todayOrder?: number;
  todayEstimatedHours?: number;
  todayLoggedHours?: number;
  recordingUrl?: string;
  recordingType?: 'video' | 'audio';
  checklist?: { id: string; text: string; completed: boolean }[];
}

export interface Milestone {
  id: string;
  name: string;
  subtasks: Subtask[];
  dependsOn: string[];
  estimatedDuration: number; // in days
  completedAt?: number; // timestamp when all subtasks are complete
  x?: number;
  y?: number;
}

export interface TimelineMarker {
  id: string;
  name: string;
  x: number;
}

export interface Project {
  id: string;
  displayId?: string;
  name: string;
  company: string;
  type: string;
  startDate: number; // timestamp
  timeUnit?: 'hours' | 'days' | 'weeks';
  timeBuffer?: number; // total allocated buffer in project timeUnit
  milestones: Milestone[];
  markers?: TimelineMarker[];
  createdAt: number;
  updatedAt: number; // tracks any modification to the project
  isArchived?: boolean;
  isUrgent?: boolean;
  isImportant?: boolean;
  folder?: string;
  
  // Financial Fields (in Thousands $'000s)
  cashRequirement?: number;
  debtRequirement?: number;
  valueAtCompletion?: number;
  profit?: number;

  // Appointed Builder / Contractor reference (preserved for build insights)
  builderName?: string;

  // Flag indicating legacy milestone figures have been unified into incomes[] and expenses[]
  financialsUnified?: boolean;

  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  initialDeposit?: number;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  initialDepositDate?: string;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  finalDeposit?: number;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  finalDepositDate?: string;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  settlementFigure?: number;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  settlementDate?: string;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  softCost?: number;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  softCostDate?: string;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  holdingCost?: number;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  holdingCostDate?: string;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  holdingCostNotes?: string;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  buildCost?: number;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  buildCostDate?: string;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  buildCostNotes?: string;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  salePrice?: number;
  /** @deprecated Migrated into unified incomes[] / expenses[] ledger */
  salePriceDate?: string;

  // Unified Cash Flow Ledger (Projected & Paid Incomes & Expenses in full dollars $)
  incomes?: CashFlowItem[];
  expenses?: CashFlowItem[];

  // Configurable Regular Payments (Income & Expense recurring schedules)
  recurringPayments?: RecurringPayment[];
}

export type RecurringFrequency = 'monthly' | 'quarterly' | 'semi-annually' | 'annually';

export interface RecurringPayment {
  id: string;
  type: 'income' | 'expense';
  descriptor: string;
  category: string;
  amount: number; // In dollars ($)
  gstType: 'INC' | 'EX'; // default 'INC'
  frequency: RecurringFrequency;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export type MilestonePresetKey =
  | 'salePrice'
  | 'initialDeposit'
  | 'finalDeposit'
  | 'settlementFigure'
  | 'softCost'
  | 'holdingCost'
  | 'buildCost';

export interface CashFlowItem {
  id: string;
  category: string;
  description: string;
  date: string; // YYYY-MM-DD
  amount: number; // In dollars ($)
  gstType: 'INC' | 'EX'; // default 'INC'
  status?: 'projected' | 'paid'; // default 'projected'
  link?: string;
  milestoneKey?: MilestonePresetKey;
  duplicateDismissed?: boolean;
  recurringPaymentId?: string;
  recurringFrequency?: RecurringFrequency;
}

export interface CashFlowTransaction {
  id: string;
  projectId: string;
  projectName: string;
  projectDisplayId?: string;
  company?: string;
  item: string;
  category?: string;
  description?: string;
  type: 'inflow' | 'outflow';
  amountK: number; // in $'000s
  amount: number; // full $ amount
  gstType?: 'INC' | 'EX';
  status?: 'projected' | 'paid';
  source?: 'unified' | 'milestone' | 'itemized';
  milestoneKey?: MilestonePresetKey;
  recurringPaymentId?: string;
  recurringFrequency?: RecurringFrequency;
  link?: string;
  date: string; // YYYY-MM-DD
  timestamp: number;
}

export interface ActivityLog {
  id: string;
  projectId: string;
  taskId: string;
  taskName: string;
  action: 'created' | 'updated' | 'deleted' | 'comment';
  userId: string;
  timestamp: number;
  details?: string;
  // To allow filtering by RACI
  raci?: {
    responsible?: string;
    accountable?: string;
    consulted?: string[];
    informed?: string[];
  };
}

export interface ScratchTask {
  id: string;
  name: string;
  projectId?: string;
  createdBy?: string;
  createdAt: number;
  // Today view properties for ad-hoc scratchpad tasks
  isToday?: boolean;
  todayDate?: string; // YYYY-MM-DD
  todayOrder?: number;
  todayEstimatedHours?: number;
  todayLoggedHours?: number;
  todayStatus?: string; // 'Not started' | 'Started' | 'Held' | 'Complete'
}

export interface AppState {
  projects: Project[];
  selectedProjectId: string | null;
  showSubtasks: boolean;
  settings: AppSettings;
  scratchTasks?: ScratchTask[];
}