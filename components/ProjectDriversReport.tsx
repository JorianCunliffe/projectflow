import React, { useState, useMemo } from 'react';
import { Project, AppSettings, Subtask, Milestone, ActivityLog } from '../types';
import {
  Flame,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Calendar,
  User,
  Filter,
  Search,
  Printer,
  Download,
  ExternalLink,
  ChevronRight,
  ShieldAlert,
  ArrowRight,
  TrendingUp,
  AlertCircle,
  HelpCircle,
  XCircle,
  RefreshCw,
  Zap,
  BarChart2,
  Sparkles,
  Activity
} from 'lucide-react';

interface ProjectDriversReportProps {
  projects: Project[];
  settings: AppSettings;
  activityLogs: ActivityLog[];
  onTaskClick?: (projectId: string, taskId: string) => void;
  onEditProject?: (project: Project) => void;
  formatDate: (date: Date | number | undefined) => string;
}

export interface DriverActionItem {
  task: Subtask;
  milestoneId: string;
  milestoneName: string;
  priorityRank: number; // 1, 2, 3
  isHeld: boolean;
  holdOwner?: string;
  holdQuestion?: string;
  dueDate?: number;
  isOverdue: boolean;
  assignedTo: string;
}

export interface ProjectDriverAnalysis {
  project: Project;
  status: 'critical' | 'at_risk' | 'on_track';
  statusScore: number;
  statusReason: string;
  activeMilestone: {
    id: string;
    name: string;
    targetDate: number | null;
    countdownText: string;
    countdownHours: number;
    isOverdue: boolean;
    totalTasks: number;
    completedTasks: number;
    percentComplete: number;
  } | null;
  recentEffort: {
    hoursLast7Days: number;
    hoursLast30Days: number;
    totalActualHours: number;
    totalEstimatedHours: number;
    lastActiveDate: number | null;
    daysSinceLastActivity: number;
    isDormant: boolean;
  };
  driverActions: DriverActionItem[];
  heldBlockers: {
    task: Subtask;
    milestoneName: string;
    holdOwner?: string;
    holdQuestion?: string;
  }[];
  totalTasks: number;
  completedTasks: number;
  progressPercent: number;
}

export const ProjectDriversReport: React.FC<ProjectDriversReportProps> = ({
  projects,
  settings,
  activityLogs,
  onTaskClick,
  onEditProject,
  formatDate
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'critical' | 'at_risk' | 'on_track'>('ALL');
  const [showBlockedOnly, setShowBlockedOnly] = useState(false);
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'severity' | 'countdown' | 'recentEffort' | 'name'>('severity');

  const now = Date.now();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;

  // Process all active projects into structured driver analysis
  const projectAnalyses: ProjectDriverAnalysis[] = useMemo(() => {
    const activeProjects = projects.filter(p => !p.isArchived);

    return activeProjects.map(project => {
      const milestones = project.milestones || [];
      let totalTasks = 0;
      let completedTasks = 0;
      let totalActualHours = 0;
      let totalEstimatedHours = 0;

      const unit = project.timeUnit || 'days';
      const toHoursMultiplier = unit === 'hours' ? 1 : unit === 'weeks' ? 40 : 8;

      // Extract all incomplete tasks and analyze milestones
      interface IncompleteTaskRecord {
        task: Subtask;
        milestoneId: string;
        milestoneName: string;
        milestoneIndex: number;
        taskIndex: number;
        isHeld: boolean;
        dueDate?: number;
      }

      const allIncompleteTasks: IncompleteTaskRecord[] = [];
      const heldBlockersList: {
        task: Subtask;
        milestoneName: string;
        holdOwner?: string;
        holdQuestion?: string;
      }[] = [];

      let firstPendingMilestone: {
        id: string;
        name: string;
        targetDate: number | null;
        countdownText: string;
        countdownHours: number;
        isOverdue: boolean;
        totalTasks: number;
        completedTasks: number;
        percentComplete: number;
      } | null = null;

      // Cumulative milestone duration calculation if no explicit dates
      let accumulatedDurationDays = 0;

      milestones.forEach((m, mIndex) => {
        const mTasks = m.subtasks || [];
        totalTasks += mTasks.length;
        let mCompleteCount = 0;
        let maxTaskDue: number | null = null;

        mTasks.forEach((s, sIndex) => {
          const isDone = s.status === 'Complete';
          if (isDone) {
            mCompleteCount++;
            completedTasks++;
          } else {
            const isHeld = s.status === 'Held' || !!s.holdOwner || !!s.holdQuestion;
            if (isHeld) {
              heldBlockersList.push({
                task: s,
                milestoneName: m.name,
                holdOwner: s.holdOwner,
                holdQuestion: s.holdQuestion
              });
            }

            allIncompleteTasks.push({
              task: s,
              milestoneId: m.id,
              milestoneName: m.name,
              milestoneIndex: mIndex,
              taskIndex: sIndex,
              isHeld,
              dueDate: s.dueDate
            });
          }

          if (s.dueDate) {
            if (!maxTaskDue || s.dueDate > maxTaskDue) {
              maxTaskDue = s.dueDate;
            }
          }

          // Effort calculations
          const est = s.estimatedTime ?? 0;
          const act = s.actualTime ?? (isDone ? est : 0);
          totalEstimatedHours += est * toHoursMultiplier;
          totalActualHours += act * toHoursMultiplier;
        });

        accumulatedDurationDays += m.estimatedDuration || 1;

        // Check if this is the first uncompleted milestone
        const isMilestoneDone = m.completedAt || (mTasks.length > 0 && mCompleteCount === mTasks.length);
        if (!isMilestoneDone && !firstPendingMilestone) {
          // Milestone target date: use maxTaskDue if available, or compute from project startDate
          let targetDate: number | null = null;
          if (maxTaskDue) {
            targetDate = maxTaskDue;
          } else if (project.startDate) {
            targetDate = project.startDate + accumulatedDurationDays * 24 * 60 * 60 * 1000;
          }

          let countdownText = 'No target date';
          let countdownHours = 0;
          let isOverdue = false;

          if (targetDate) {
            const diffMs = targetDate - now;
            countdownHours = Math.round(diffMs / (1000 * 60 * 60));
            if (diffMs < 0) {
              isOverdue = true;
              const overdueDays = Math.ceil(Math.abs(diffMs) / (1000 * 60 * 60 * 24));
              countdownText = `${overdueDays}d overdue`;
            } else {
              const daysLeft = Math.floor(diffMs / (1000 * 60 * 60 * 24));
              const hoursLeft = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
              if (daysLeft > 0) {
                countdownText = `${daysLeft}d ${hoursLeft}h left`;
              } else {
                countdownText = `${hoursLeft}h left`;
              }
            }
          }

          const mPercent = mTasks.length > 0 ? Math.round((mCompleteCount / mTasks.length) * 100) : 0;

          firstPendingMilestone = {
            id: m.id,
            name: m.name,
            targetDate,
            countdownText,
            countdownHours,
            isOverdue,
            totalTasks: mTasks.length,
            completedTasks: mCompleteCount,
            percentComplete: mPercent
          };
        }
      });

      // Compute Recent Activity & Effort from activityLogs
      const projectLogs = (activityLogs || []).filter(log => log.projectId === project.id);
      let hoursLast7Days = 0;
      let hoursLast30Days = 0;
      let lastActiveDate: number | null = null;

      projectLogs.forEach(log => {
        const logTime = log.timestamp || 0;
        if (!lastActiveDate || logTime > lastActiveDate) {
          lastActiveDate = logTime;
        }

        // Parse logged hours if indicated in details or log
        let loggedHours = 0;
        const detailsLower = (log.details || '').toLowerCase();
        const match = detailsLower.match(/logged\s+([0-9.]+)\s*h/);
        if (match) {
          loggedHours = parseFloat(match[1]) || 0;
        } else if (log.action === 'updated' || log.action === 'created') {
          // Attribute a standard baseline activity increment (0.5h equivalent pace) if no explicit hour string
          loggedHours = 0.5;
        }

        if (logTime >= sevenDaysAgo) {
          hoursLast7Days += loggedHours;
        }
        if (logTime >= thirtyDaysAgo) {
          hoursLast30Days += loggedHours;
        }
      });

      // Factor in task todayLoggedHours if updated today
      milestones.forEach(m => {
        (m.subtasks || []).forEach(s => {
          if (s.todayLoggedHours && s.todayLoggedHours > 0) {
            hoursLast7Days += s.todayLoggedHours;
            hoursLast30Days += s.todayLoggedHours;
          }
        });
      });

      // Fallback for lastActiveDate to project.updatedAt or startDate
      if (!lastActiveDate) {
        lastActiveDate = project.updatedAt || project.startDate || null;
      }

      const daysSinceLastActivity = lastActiveDate 
        ? Math.floor((now - lastActiveDate) / (1000 * 60 * 60 * 24))
        : 999;
      
      const hasIncompleteTasks = allIncompleteTasks.length > 0;
      const isDormant = hasIncompleteTasks && daysSinceLastActivity >= 14;

      // =========================================================================
      // DRIVER ACTIONS ENGINE:
      // STRICT RULE: "Unblock held tasks first then earliest critical path tasks"
      // =========================================================================
      const heldTasks = allIncompleteTasks.filter(item => item.isHeld);
      const nonHeldTasks = allIncompleteTasks.filter(item => !item.isHeld);

      // Sort non-held tasks by:
      // 1. Explicit dueDate ascending (earliest first)
      // 2. Active milestone index + task index
      nonHeldTasks.sort((a, b) => {
        if (a.dueDate && b.dueDate) {
          return a.dueDate - b.dueDate;
        }
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;

        if (a.milestoneIndex !== b.milestoneIndex) {
          return a.milestoneIndex - b.milestoneIndex;
        }
        return a.taskIndex - b.taskIndex;
      });

      // Merge prioritized list: all held tasks first, then sorted non-held tasks
      const prioritizedRawList = [...heldTasks, ...nonHeldTasks];
      const top3Raw = prioritizedRawList.slice(0, 3);

      const driverActions: DriverActionItem[] = top3Raw.map((item, idx) => {
        const isOverdue = !!item.dueDate && item.dueDate < now;
        return {
          task: item.task,
          milestoneId: item.milestoneId,
          milestoneName: item.milestoneName,
          priorityRank: idx + 1,
          isHeld: item.isHeld,
          holdOwner: item.task.holdOwner,
          holdQuestion: item.task.holdQuestion,
          dueDate: item.dueDate,
          isOverdue,
          assignedTo: item.task.assignedTo || 'Unassigned'
        };
      });

      // =========================================================================
      // TRAFFIC LIGHT HEALTH STATUS ENGINE:
      // RED: Blockers / held tasks, OR overdue milestones, OR dormant >14 days
      // AMBER: Next milestone target < 7 days, OR overdue tasks, OR zero 7d hours
      // GREEN: On schedule, active weekly progress, no held blockers
      // =========================================================================
      let status: 'critical' | 'at_risk' | 'on_track' = 'on_track';
      let statusReason = 'Active progress, on schedule with no blockers';
      let statusScore = 95;

      if (heldBlockersList.length > 0) {
        status = 'critical';
        statusScore = 30;
        statusReason = `Blocked by ${heldBlockersList.length} held task${heldBlockersList.length > 1 ? 's' : ''} awaiting action`;
      } else if (firstPendingMilestone && firstPendingMilestone.isOverdue) {
        status = 'critical';
        statusScore = 40;
        statusReason = `Milestone "${firstPendingMilestone.name}" is ${firstPendingMilestone.countdownText}`;
      } else if (isDormant) {
        status = 'critical';
        statusScore = 45;
        statusReason = `Stalled: ${daysSinceLastActivity} days without logged activity`;
      } else if (firstPendingMilestone && firstPendingMilestone.countdownHours <= 168 && firstPendingMilestone.percentComplete < 50) {
        // Less than 7 days left on milestone and < 50% complete
        status = 'at_risk';
        statusScore = 65;
        statusReason = `Milestone deadline approaching (${firstPendingMilestone.countdownText}) with ${firstPendingMilestone.totalTasks - firstPendingMilestone.completedTasks} tasks remaining`;
      } else if (hoursLast7Days === 0 && hasIncompleteTasks) {
        status = 'at_risk';
        statusScore = 70;
        statusReason = 'No hours or progress logged in the last 7 days';
      } else if (allIncompleteTasks.some(t => t.dueDate && t.dueDate < now)) {
        status = 'at_risk';
        statusScore = 75;
        statusReason = 'Contains individual overdue task deadlines';
      }

      const progressPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        project,
        status,
        statusScore,
        statusReason,
        activeMilestone: firstPendingMilestone,
        recentEffort: {
          hoursLast7Days: Math.round(hoursLast7Days * 10) / 10,
          hoursLast30Days: Math.round(hoursLast30Days * 10) / 10,
          totalActualHours: Math.round(totalActualHours * 10) / 10,
          totalEstimatedHours: Math.round(totalEstimatedHours * 10) / 10,
          lastActiveDate,
          daysSinceLastActivity,
          isDormant
        },
        driverActions,
        heldBlockers: heldBlockersList,
        totalTasks,
        completedTasks,
        progressPercent
      };
    });
  }, [projects, activityLogs, now, sevenDaysAgo, thirtyDaysAgo]);

  // KPI Metrics for leadership summary bar
  const kpis = useMemo(() => {
    let criticalCount = 0;
    let atRiskCount = 0;
    let onTrackCount = 0;
    let totalBlockers = 0;
    let total7DayHours = 0;

    projectAnalyses.forEach(p => {
      if (p.status === 'critical') criticalCount++;
      else if (p.status === 'at_risk') atRiskCount++;
      else onTrackCount++;

      totalBlockers += p.heldBlockers.length;
      total7DayHours += p.recentEffort.hoursLast7Days;
    });

    return {
      total: projectAnalyses.length,
      criticalCount,
      atRiskCount,
      onTrackCount,
      totalBlockers,
      total7DayHours: Math.round(total7DayHours * 10) / 10
    };
  }, [projectAnalyses]);

  // Filtered and Sorted Projects
  const filteredProjects = useMemo(() => {
    return projectAnalyses
      .filter(p => {
        // Status filter
        if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;

        // Blocked only filter
        if (showBlockedOnly && p.heldBlockers.length === 0) return false;

        // Company filter
        if (companyFilter !== 'ALL' && p.project.company !== companyFilter) return false;

        // Type filter
        if (typeFilter !== 'ALL' && p.project.type !== typeFilter) return false;

        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchesName = p.project.name.toLowerCase().includes(q);
          const matchesCompany = (p.project.company || '').toLowerCase().includes(q);
          const matchesBlocker = p.heldBlockers.some(b => 
            (b.holdOwner || '').toLowerCase().includes(q) || 
            (b.holdQuestion || '').toLowerCase().includes(q)
          );
          const matchesAction = p.driverActions.some(a => 
            a.task.name.toLowerCase().includes(q) || 
            (a.assignedTo || '').toLowerCase().includes(q)
          );
          if (!matchesName && !matchesCompany && !matchesBlocker && !matchesAction) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'severity') {
          // Critical first, then At Risk, then On Track
          const weight = { critical: 0, at_risk: 1, on_track: 2 };
          if (weight[a.status] !== weight[b.status]) {
            return weight[a.status] - weight[b.status];
          }
          // Secondary sort: most blockers first
          return b.heldBlockers.length - a.heldBlockers.length;
        }
        if (sortBy === 'countdown') {
          const aHours = a.activeMilestone ? a.activeMilestone.countdownHours : 99999;
          const bHours = b.activeMilestone ? b.activeMilestone.countdownHours : 99999;
          return aHours - bHours;
        }
        if (sortBy === 'recentEffort') {
          return b.recentEffort.hoursLast7Days - a.recentEffort.hoursLast7Days;
        }
        if (sortBy === 'name') {
          return a.project.name.localeCompare(b.project.name);
        }
        return 0;
      });
  }, [projectAnalyses, statusFilter, showBlockedOnly, companyFilter, typeFilter, searchQuery, sortBy]);

  // Export to CSV function
  const handleExportCSV = () => {
    const headers = [
      'Project Name',
      'Company',
      'Status',
      'Health Reason',
      'Active Milestone',
      'Milestone Target / Countdown',
      'Milestone Overdue?',
      'Progress %',
      'Recent Hours (7d)',
      'Recent Hours (30d)',
      'Days Since Activity',
      'Active Blockers Count',
      'Action #1 (Priority)',
      'Action #1 Assignee',
      'Action #1 Is Held?',
      'Action #2',
      'Action #2 Assignee',
      'Action #3',
      'Action #3 Assignee'
    ];

    const rows = filteredProjects.map(p => {
      const a1 = p.driverActions[0];
      const a2 = p.driverActions[1];
      const a3 = p.driverActions[2];

      return [
        `"${p.project.name.replace(/"/g, '""')}"`,
        `"${(p.project.company || '').replace(/"/g, '""')}"`,
        p.status.toUpperCase(),
        `"${p.statusReason.replace(/"/g, '""')}"`,
        `"${(p.activeMilestone?.name || 'None').replace(/"/g, '""')}"`,
        `"${p.activeMilestone?.countdownText || 'N/A'}"`,
        p.activeMilestone?.isOverdue ? 'YES' : 'NO',
        `${p.progressPercent}%`,
        p.recentEffort.hoursLast7Days,
        p.recentEffort.hoursLast30Days,
        p.recentEffort.daysSinceLastActivity,
        p.heldBlockers.length,
        a1 ? `"${a1.task.name.replace(/"/g, '""')}"` : 'None',
        a1 ? `"${a1.assignedTo}"` : '',
        a1?.isHeld ? 'YES' : 'NO',
        a2 ? `"${a2.task.name.replace(/"/g, '""')}"` : 'None',
        a2 ? `"${a2.assignedTo}"` : '',
        a3 ? `"${a3.task.name.replace(/"/g, '""')}"` : 'None',
        a3 ? `"${a3.assignedTo}"` : ''
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `ProjectFlow_Drivers_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* =========================================================================
          PRINT-ONLY EXECUTIVE COVER / TITLE BLOCK
          ========================================================================= */}
      <div className="hidden print:block mb-8 border-b-2 border-slate-900 pb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black text-slate-950 uppercase tracking-tight">
              ProjectFlow • Management Catalyst & Driver Report
            </h1>
            <p className="text-xs text-slate-600 font-bold mt-1">
              Leadership Operational Briefing • Pacing, Bottleneck Clearances & Immediate Forward Actions
            </p>
          </div>
          <div className="text-right text-xs font-bold text-slate-600">
            <div>Generated: {formatDate(Date.now())}</div>
            <div>Portfolio Scope: {filteredProjects.length} Projects</div>
          </div>
        </div>

        {/* Print KPI Summary bar */}
        <div className="grid grid-cols-5 gap-3 mt-4 pt-4 border-t border-slate-200 text-center">
          <div className="p-2 border border-slate-200 rounded">
            <div className="text-[10px] uppercase font-bold text-slate-500">Total Projects</div>
            <div className="text-lg font-black text-slate-900">{kpis.total}</div>
          </div>
          <div className="p-2 border border-rose-300 bg-rose-50 rounded">
            <div className="text-[10px] uppercase font-bold text-rose-700">🔴 Critical / Blocked</div>
            <div className="text-lg font-black text-rose-900">{kpis.criticalCount}</div>
          </div>
          <div className="p-2 border border-amber-300 bg-amber-50 rounded">
            <div className="text-[10px] uppercase font-bold text-amber-700">🟡 At Risk</div>
            <div className="text-lg font-black text-amber-900">{kpis.atRiskCount}</div>
          </div>
          <div className="p-2 border border-emerald-300 bg-emerald-50 rounded">
            <div className="text-[10px] uppercase font-bold text-emerald-700">🟢 On Track</div>
            <div className="text-lg font-black text-emerald-900">{kpis.onTrackCount}</div>
          </div>
          <div className="p-2 border border-slate-200 rounded">
            <div className="text-[10px] uppercase font-bold text-slate-500">7-Day Effort</div>
            <div className="text-lg font-black text-slate-900">{kpis.total7DayHours}h</div>
          </div>
        </div>
      </div>

      {/* =========================================================================
          SCREEN-ONLY MANAGEMENT HERO & KPI BAR
          ========================================================================= */}
      <div className="print:hidden bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        {/* Subtle decorative glow */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>
        <div className="absolute bottom-0 left-1/3 w-80 h-80 bg-rose-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-black uppercase tracking-widest mb-3">
              <Flame size={14} className="text-amber-400 animate-pulse" /> Light The Fire Under Projects
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-3">
              Project Drivers & Pacing Report
            </h1>
            <p className="text-slate-300 text-sm mt-1 max-w-2xl font-medium">
              Real-time executive diagnosis of project velocity, active hold bottlenecks, milestone countdown timers, and the top three priority actions that propel delivery forward.
            </p>
          </div>

          <div className="flex items-center gap-3 self-stretch sm:self-auto">
            <button
              onClick={handlePrint}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white/10 hover:bg-white/20 active:bg-white/30 text-white rounded-xl text-xs font-black tracking-wider transition-all border border-white/15 shadow-sm cursor-pointer"
              title="Print executive table or export to PDF"
            >
              <Printer size={15} />
              <span>Print Executive Table</span>
            </button>
            <button
              onClick={handleExportCSV}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white rounded-xl text-xs font-black tracking-wider transition-all shadow-md shadow-indigo-600/30 cursor-pointer"
              title="Export report dataset to CSV"
            >
              <Download size={15} />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Executive KPI Scorecards */}
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-6 pt-6 border-t border-white/10">
          <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5 backdrop-blur-sm">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Active</div>
            <div className="text-2xl font-black text-white mt-1">{kpis.total}</div>
            <div className="text-[10px] font-bold text-slate-400 mt-0.5">Projects Monitored</div>
          </div>

          <div 
            onClick={() => setStatusFilter(statusFilter === 'critical' ? 'ALL' : 'critical')}
            className={`border rounded-2xl p-3.5 transition-all cursor-pointer ${
              statusFilter === 'critical'
                ? 'bg-rose-500/25 border-rose-400 text-white ring-2 ring-rose-400'
                : 'bg-rose-950/40 border-rose-500/30 hover:bg-rose-900/40'
            }`}
          >
            <div className="text-[10px] font-black uppercase tracking-wider text-rose-300 flex items-center justify-between">
              <span>🔴 Critical</span>
              {kpis.criticalCount > 0 && <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>}
            </div>
            <div className="text-2xl font-black text-rose-200 mt-1">{kpis.criticalCount}</div>
            <div className="text-[10px] font-bold text-rose-300/80 mt-0.5">Blocked or Overdue</div>
          </div>

          <div 
            onClick={() => setStatusFilter(statusFilter === 'at_risk' ? 'ALL' : 'at_risk')}
            className={`border rounded-2xl p-3.5 transition-all cursor-pointer ${
              statusFilter === 'at_risk'
                ? 'bg-amber-500/25 border-amber-400 text-white ring-2 ring-amber-400'
                : 'bg-amber-950/40 border-amber-500/30 hover:bg-amber-900/40'
            }`}
          >
            <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">🟡 At Risk</div>
            <div className="text-2xl font-black text-amber-200 mt-1">{kpis.atRiskCount}</div>
            <div className="text-[10px] font-bold text-amber-300/80 mt-0.5">Needs Attention</div>
          </div>

          <div 
            onClick={() => setStatusFilter(statusFilter === 'on_track' ? 'ALL' : 'on_track')}
            className={`border rounded-2xl p-3.5 transition-all cursor-pointer ${
              statusFilter === 'on_track'
                ? 'bg-emerald-500/25 border-emerald-400 text-white ring-2 ring-emerald-400'
                : 'bg-emerald-950/40 border-emerald-500/30 hover:bg-emerald-900/40'
            }`}
          >
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">🟢 On Track</div>
            <div className="text-2xl font-black text-emerald-200 mt-1">{kpis.onTrackCount}</div>
            <div className="text-[10px] font-bold text-emerald-300/80 mt-0.5">Active Pacing</div>
          </div>

          <div 
            onClick={() => setShowBlockedOnly(!showBlockedOnly)}
            className={`border rounded-2xl p-3.5 transition-all cursor-pointer ${
              showBlockedOnly
                ? 'bg-indigo-500/30 border-indigo-400 text-white ring-2 ring-indigo-400'
                : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            <div className="text-[10px] font-black uppercase tracking-wider text-indigo-300">Active Holds</div>
            <div className="text-2xl font-black text-indigo-200 mt-1">{kpis.totalBlockers}</div>
            <div className="text-[10px] font-bold text-indigo-300/80 mt-0.5">{showBlockedOnly ? 'Filtering Holds' : 'Click to filter'}</div>
          </div>

          <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5 backdrop-blur-sm">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">7-Day Effort</div>
            <div className="text-2xl font-black text-white mt-1">{kpis.total7DayHours}h</div>
            <div className="text-[10px] font-bold text-slate-400 mt-0.5">Time Logged</div>
          </div>
        </div>
      </div>

      {/* =========================================================================
          CONTROLS & FILTER PALETTE
          ========================================================================= */}
      <div className="print:hidden bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
          {/* Status Segmented Buttons */}
          <div className="flex bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                statusFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-sm font-black'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              All Statuses
            </button>
            <button
              onClick={() => setStatusFilter('critical')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                statusFilter === 'critical'
                  ? 'bg-rose-500 text-white shadow-sm font-black'
                  : 'text-slate-500 hover:text-rose-600'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-rose-500"></span>
              Critical
            </button>
            <button
              onClick={() => setStatusFilter('at_risk')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                statusFilter === 'at_risk'
                  ? 'bg-amber-500 text-white shadow-sm font-black'
                  : 'text-slate-500 hover:text-amber-600'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              At Risk
            </button>
            <button
              onClick={() => setStatusFilter('on_track')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                statusFilter === 'on_track'
                  ? 'bg-emerald-600 text-white shadow-sm font-black'
                  : 'text-slate-500 hover:text-emerald-700'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              On Track
            </button>
          </div>

          {/* Blocked Only Toggle */}
          <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer select-none transition-colors">
            <input
              type="checkbox"
              checked={showBlockedOnly}
              onChange={e => setShowBlockedOnly(e.target.checked)}
              className="w-3.5 h-3.5 text-rose-600 rounded border-slate-300 focus:ring-rose-500"
            />
            <span className="flex items-center gap-1 text-rose-700">
              <ShieldAlert size={13} /> Has Active Blockers ({kpis.totalBlockers})
            </span>
          </label>

          {/* Company Filter */}
          <div className="w-40">
            <select
              value={companyFilter}
              onChange={e => setCompanyFilter(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">All Companies</option>
              {(settings.companies || []).map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Project Type Filter */}
          <div className="w-40">
            <select
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">All Types</option>
              {(settings.projectTypes || []).map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Right side: Search & Sorting */}
        <div className="flex items-center gap-3 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search project, task, hold..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs font-medium text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <span className="hidden sm:inline">Sort:</span>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="severity">Priority / Severity</option>
              <option value="countdown">Milestone Countdown</option>
              <option value="recentEffort">7-Day Effort</option>
              <option value="name">Project Name</option>
            </select>
          </div>
        </div>
      </div>

      {/* =========================================================================
          COMPACT EXECUTIVE TABLE
          ========================================================================= */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden print:border-none print:shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-widest print:bg-slate-100 print:text-slate-800">
                <th className="py-3 px-4 w-44">Project & Client</th>
                <th className="py-3 px-3 w-40">Status & Diagnosis</th>
                <th className="py-3 px-3 w-48">Next Milestone & Clock</th>
                <th className="py-3 px-3 w-32">Recent Pace</th>
                <th className="py-3 px-4">Top 3 Driver Actions (Held First, Then Critical Path)</th>
                <th className="py-3 px-3 w-20 text-right print:hidden">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredProjects.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <CheckCircle2 size={32} className="text-emerald-500" />
                      <div className="font-bold text-slate-700 text-sm">No Projects Match Criteria</div>
                      <p className="text-xs text-slate-400">Try adjusting your status filter or clearing search queries.</p>
                      <button
                        onClick={() => {
                          setStatusFilter('ALL');
                          setShowBlockedOnly(false);
                          setCompanyFilter('ALL');
                          setTypeFilter('ALL');
                          setSearchQuery('');
                        }}
                        className="mt-2 px-3 py-1.5 bg-indigo-50 text-indigo-600 rounded-lg text-xs font-bold hover:bg-indigo-100"
                      >
                        Reset All Filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredProjects.map(item => {
                  const { project, status, statusReason, activeMilestone, recentEffort, driverActions, heldBlockers } = item;

                  // Status styling
                  const statusStyles = {
                    critical: {
                      bg: 'bg-rose-50',
                      border: 'border-rose-200',
                      badge: 'bg-rose-100 text-rose-800 border-rose-300',
                      text: 'text-rose-700',
                      dot: 'bg-rose-500 ring-rose-300',
                      label: 'CRITICAL'
                    },
                    at_risk: {
                      bg: 'bg-amber-50/60',
                      border: 'border-amber-200',
                      badge: 'bg-amber-100 text-amber-800 border-amber-300',
                      text: 'text-amber-700',
                      dot: 'bg-amber-500 ring-amber-300',
                      label: 'AT RISK'
                    },
                    on_track: {
                      bg: 'bg-white',
                      border: 'border-slate-200',
                      badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
                      text: 'text-emerald-700',
                      dot: 'bg-emerald-500 ring-emerald-300',
                      label: 'ON TRACK'
                    }
                  }[status];

                  return (
                    <tr 
                      key={project.id}
                      className={`hover:bg-slate-50/80 transition-colors print:hover:bg-transparent ${
                        status === 'critical' ? 'bg-rose-50/20' : ''
                      }`}
                    >
                      {/* Column 1: Project & Client */}
                      <td className="py-3 px-4 align-top">
                        <div className="font-black text-slate-900 flex items-center gap-1.5">
                          {project.displayId && (
                            <span className="text-[10px] font-mono text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded font-bold">
                              {project.displayId}
                            </span>
                          )}
                          <span className="truncate max-w-[140px]" title={project.name}>{project.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-semibold truncate mt-0.5">
                          {project.company || 'Direct'}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <div className="flex-1 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                            <div 
                              className={`h-full rounded-full ${
                                status === 'critical' ? 'bg-rose-500' : status === 'at_risk' ? 'bg-amber-500' : 'bg-emerald-500'
                              }`} 
                              style={{ width: `${item.progressPercent}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono font-bold text-slate-500">
                            {item.progressPercent}%
                          </span>
                        </div>
                      </td>

                      {/* Column 2: Status & Diagnosis (Traffic Light) */}
                      <td className="py-3 px-3 align-top">
                        <div className="flex items-center gap-2">
                          <span className={`relative flex h-3 w-3 shrink-0`}>
                            {status === 'critical' && (
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                            )}
                            <span className={`relative inline-flex rounded-full h-3 w-3 ${statusStyles.dot} ring-2`}></span>
                          </span>
                          <span className={`text-[11px] font-black tracking-wide uppercase px-2 py-0.5 rounded border ${statusStyles.badge}`}>
                            {statusStyles.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 font-medium mt-1.5 line-clamp-2 leading-relaxed">
                          {statusReason}
                        </p>
                        {heldBlockers.length > 0 && (
                          <div className="mt-1 flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-100/70 border border-rose-200 px-1.5 py-0.5 rounded w-fit">
                            <ShieldAlert size={10} /> {heldBlockers.length} Active Hold{heldBlockers.length > 1 ? 's' : ''}
                          </div>
                        )}
                      </td>

                      {/* Column 3: Next Milestone & Countdown */}
                      <td className="py-3 px-3 align-top">
                        {activeMilestone ? (
                          <div>
                            <div className="font-bold text-slate-800 text-[11px] truncate flex items-center gap-1" title={activeMilestone.name}>
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0"></span>
                              <span className="truncate">{activeMilestone.name}</span>
                            </div>

                            {/* Live Countdown Badge */}
                            <div className="mt-1.5">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10px] font-bold border ${
                                activeMilestone.isOverdue 
                                  ? 'bg-rose-100 text-rose-800 border-rose-200 animate-pulse'
                                  : activeMilestone.countdownHours <= 168
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}>
                                <Clock size={10} />
                                {activeMilestone.countdownText}
                              </span>
                            </div>

                            {/* Milestone Subtask Count */}
                            <div className="text-[10px] text-slate-400 font-bold mt-1">
                              {activeMilestone.completedTasks} of {activeMilestone.totalTasks} tasks completed ({activeMilestone.percentComplete}%)
                            </div>
                          </div>
                        ) : (
                          <div className="text-slate-400 font-medium text-[11px] flex items-center gap-1.5">
                            <CheckCircle2 size={13} className="text-emerald-500" /> All Milestones Complete
                          </div>
                        )}
                      </td>

                      {/* Column 4: Recent Pace & Time Logged */}
                      <td className="py-3 px-3 align-top">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400 font-medium">7 Days:</span>
                            <span className={`font-mono font-black ${recentEffort.hoursLast7Days > 0 ? 'text-indigo-600' : 'text-slate-400'}`}>
                              {recentEffort.hoursLast7Days}h
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400 font-medium">30 Days:</span>
                            <span className="font-mono font-bold text-slate-700">
                              {recentEffort.hoursLast30Days}h
                            </span>
                          </div>
                          <div className="pt-1 border-t border-slate-100">
                            <div className={`text-[10px] font-bold flex items-center gap-1 ${
                              recentEffort.isDormant 
                                ? 'text-rose-600' 
                                : recentEffort.daysSinceLastActivity <= 2 
                                  ? 'text-emerald-600' 
                                  : 'text-slate-500'
                            }`}>
                              <Activity size={9} />
                              {recentEffort.daysSinceLastActivity === 0 ? 'Active today' : `${recentEffort.daysSinceLastActivity}d since active`}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Column 5: Top 3 Driver Actions (Held First, Critical Path Next) */}
                      <td className="py-3 px-4 align-top">
                        {driverActions.length === 0 ? (
                          <div className="text-slate-400 font-medium text-[11px] italic">
                            No remaining open tasks for this project.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {driverActions.map(action => {
                              const isHeld = action.isHeld;

                              return (
                                <div
                                  key={action.task.id}
                                  onClick={() => onTaskClick && onTaskClick(project.id, action.task.id)}
                                  className={`group relative p-2 rounded-xl border text-xs transition-all cursor-pointer ${
                                    isHeld
                                      ? 'bg-rose-50/70 border-rose-300 hover:border-rose-400 hover:shadow-sm'
                                      : 'bg-white border-slate-200 hover:border-indigo-300 hover:shadow-sm'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2 flex-1 min-w-0">
                                      {/* Priority Rank #1, #2, #3 */}
                                      <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-black shrink-0 ${
                                        isHeld 
                                          ? 'bg-rose-600 text-white' 
                                          : action.priorityRank === 1 
                                            ? 'bg-indigo-600 text-white' 
                                            : 'bg-slate-200 text-slate-700'
                                      }`}>
                                        #{action.priorityRank}
                                      </span>

                                      {/* Task Title & Display ID */}
                                      <div className="truncate font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                                        {action.task.displayId && (
                                          <span className="text-[10px] font-mono text-slate-500 mr-1.5 font-normal">
                                            {action.task.displayId}
                                          </span>
                                        )}
                                        <span>{action.task.name}</span>
                                      </div>
                                    </div>

                                    {/* Held or Overdue Indicator */}
                                    <div className="flex items-center gap-1 shrink-0">
                                      {isHeld ? (
                                        <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-rose-600 text-white shadow-xs">
                                          <ShieldAlert size={9} /> UNBLOCK HELD
                                        </span>
                                      ) : action.isOverdue ? (
                                        <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500 text-white">
                                          <AlertCircle size={9} /> LATE
                                        </span>
                                      ) : (
                                        <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">
                                          CRITICAL PATH
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Held Blocker Callout: Shows Owner & Question if Held */}
                                  {isHeld && (
                                    <div className="mt-1.5 p-1.5 bg-rose-100/70 border border-rose-200 rounded-lg text-[10px] text-rose-900">
                                      <div className="font-bold flex items-center gap-1">
                                        <HelpCircle size={10} className="text-rose-600 shrink-0" />
                                        <span>Held by: <span className="underline">{action.holdOwner || 'Unassigned Owner'}</span></span>
                                      </div>
                                      {action.holdQuestion && (
                                        <p className="mt-0.5 text-rose-800 italic line-clamp-1">
                                          "{action.holdQuestion}"
                                        </p>
                                      )}
                                    </div>
                                  )}

                                  {/* Bottom metadata: Milestone, Assignee, Due Date */}
                                  <div className="flex items-center justify-between gap-2 mt-1.5 pt-1 border-t border-slate-100/60 text-[10px] text-slate-500 font-medium">
                                    <span className="truncate max-w-[120px]" title={action.milestoneName}>
                                      📍 {action.milestoneName}
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="flex items-center gap-1 text-slate-600 font-bold">
                                        <User size={10} /> {action.assignedTo}
                                      </span>
                                      {action.dueDate && (
                                        <span className={`font-mono ${action.isOverdue ? 'text-rose-600 font-bold' : 'text-slate-400'}`}>
                                          Due {formatDate(action.dueDate)}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>

                      {/* Column 6: Quick Action */}
                      <td className="py-3 px-3 align-top text-right print:hidden">
                        <button
                          onClick={() => onEditProject && onEditProject(project)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-slate-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                          title="Open project details"
                        >
                          <span>Manage</span>
                          <ChevronRight size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info bar */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 font-medium print:hidden">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-700">Pacing Guide:</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500"></span> Red = Active Holds or Overdue</span>
            <span className="flex items-center gap-1 ml-2"><span className="w-2 h-2 rounded-full bg-amber-500"></span> Amber = Milestone &lt; 7d or 0 Recent Hours</span>
            <span className="flex items-center gap-1 ml-2"><span className="w-2 h-2 rounded-full bg-emerald-500"></span> Green = On Track</span>
          </div>

          <div>
            Showing <span className="font-black text-slate-800">{filteredProjects.length}</span> of {projectAnalyses.length} active projects
          </div>
        </div>
      </div>
    </div>
  );
};
