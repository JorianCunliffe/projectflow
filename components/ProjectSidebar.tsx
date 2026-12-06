import React, { useState, useMemo } from 'react';
import { 
  Activity, Calendar, Wand2, Banknote, AlertTriangle, Users, 
  CheckCircle2, Clock, DollarSign, TrendingUp, TrendingDown, 
  Hammer, X, ChevronRight, AlertCircle, ArrowUpRight, ArrowDownLeft,
  Percent, Star, Flame, ShieldAlert, Sparkles, User, Briefcase, Plus, Repeat
} from 'lucide-react';
import { AppSettings, Project, Subtask, Milestone } from '../types';
import { getStatusBorderColor } from '../constants';
import {
  getProjectFinancialSummary,
  formatCompactK,
  getRecurringFrequencyLabel,
  migrateProjectToNewCashFlow
} from '../services/cashFlowExcelService';

interface ProjectSidebarProps {
  stats: {
    totalTasks: number;
    completedTasks: number;
    totalEstimatedDays: number;
    totalEstimatedInUnit: number;
    bufferUsedInUnit: number;
    finishDate: Date;
    statusCount: Record<string, number>;
  } | null;
  settings: AppSettings;
  formatDate: (date: Date | number) => string;
  projectTimeUnit: string;
  projectTimeBuffer: number;
  project?: Project;
  onTaskClick?: (milestoneId: string, subtaskIndex: number) => void;
  onEditProject?: (project: Project) => void;
  onClose?: () => void;
}

export const ProjectSidebar: React.FC<ProjectSidebarProps> = ({ 
  stats, 
  settings, 
  formatDate, 
  projectTimeUnit, 
  projectTimeBuffer,
  project,
  onTaskClick,
  onEditProject,
  onClose
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'financials' | 'risks' | 'team'>('overview');

  // Flatten all subtasks with milestone references for deep analysis
  const taskAnalysis = useMemo(() => {
    type AssigneeData = { total: number; completed: number; open: number; totalEstimatedTime: number };
    const emptyAssignees: Record<string, AssigneeData> = {};
    if (!project) return { all: [], held: [], overdue: [], pendingApprovals: [], unstaffed: [], assignees: emptyAssignees };
    
    const now = Date.now();
    const all: { task: Subtask; milestoneId: string; milestoneName: string; subtaskIndex: number }[] = [];
    const held: { task: Subtask; milestoneId: string; milestoneName: string; subtaskIndex: number }[] = [];
    const overdue: { task: Subtask; milestoneId: string; milestoneName: string; subtaskIndex: number; daysOverdue: number }[] = [];
    const pendingApprovals: { task: Subtask; milestoneId: string; milestoneName: string; subtaskIndex: number }[] = [];
    const unstaffed: { task: Subtask; milestoneId: string; milestoneName: string; subtaskIndex: number }[] = [];
    const assignees: Record<string, AssigneeData> = {};

    project.milestones.forEach(m => {
      (m.subtasks || []).forEach((s, idx) => {
        const item = { task: s, milestoneId: m.id, milestoneName: m.name, subtaskIndex: idx };
        all.push(item);

        if (s.status === 'Held') {
          held.push(item);
        }

        if (s.dueDate && s.dueDate < now && s.status !== 'Complete') {
          const daysOverdue = Math.max(1, Math.round((now - s.dueDate) / (1000 * 60 * 60 * 24)));
          overdue.push({ ...item, daysOverdue });
        }

        if (s.requiresApproval && s.approvalStatus === 'pending') {
          pendingApprovals.push(item);
        }

        if (s.role && !s.assignedTo) {
          unstaffed.push(item);
        }

        const person = s.assignedTo || 'Unassigned';
        if (!assignees[person]) {
          assignees[person] = { total: 0, completed: 0, open: 0, totalEstimatedTime: 0 };
        }
        assignees[person].total += 1;
        if (s.status === 'Complete') {
          assignees[person].completed += 1;
        } else {
          assignees[person].open += 1;
        }
        if (s.estimatedTime) {
          assignees[person].totalEstimatedTime += s.estimatedTime;
        }
      });
    });

    return { all, held, overdue, pendingApprovals, unstaffed, assignees };
  }, [project]);

  if (!stats) return null;

  const bufferRemaining = projectTimeBuffer - stats.bufferUsedInUnit;
  const bufferColor = bufferRemaining < 0 ? 'text-rose-600' : 'text-emerald-600';
  const bufferBg = bufferRemaining < 0 ? 'bg-rose-50 border-rose-100' : 'bg-emerald-50 border-emerald-100';

  // Overall progress percentage
  const progressPct = Math.round((stats.completedTasks / (stats.totalTasks || 1)) * 100);

  // Composite Health Score (0 - 100)
  const healthMetrics = useMemo(() => {
    let score = 50; // base score

    // Buffer impact: up to +25 or -25
    if (projectTimeBuffer > 0) {
      const bufferRatio = bufferRemaining / projectTimeBuffer;
      score += Math.max(-25, Math.min(25, Math.round(bufferRatio * 25)));
    } else {
      score += 15;
    }

    // Completion progress impact: up to +25
    score += Math.round((progressPct / 100) * 25);

    // Penalties for risks
    score -= taskAnalysis.held.length * 10;
    score -= taskAnalysis.overdue.length * 8;
    score -= taskAnalysis.unstaffed.length * 4;

    const finalScore = Math.max(15, Math.min(100, score));
    let label = 'On Track';
    let colorClass = 'text-emerald-700 bg-emerald-50 border-emerald-200';
    let barColor = 'bg-emerald-500';

    if (finalScore < 60) {
      label = 'Critical Attention';
      colorClass = 'text-rose-700 bg-rose-50 border-rose-200';
      barColor = 'bg-rose-500';
    } else if (finalScore < 80) {
      label = 'Moderate Risk';
      colorClass = 'text-amber-700 bg-amber-50 border-amber-200';
      barColor = 'bg-amber-500';
    }

    return { score: finalScore, label, colorClass, barColor };
  }, [bufferRemaining, projectTimeBuffer, progressPct, taskAnalysis]);

  // Unified Financial Calculations
  const financials = useMemo(() => {
    if (!project) return null;

    const unified = migrateProjectToNewCashFlow(project);
    const summary = getProjectFinancialSummary(unified);

    const transactions = [
      ...(unified.incomes || []).map(inc => ({
        id: inc.id,
        name: inc.description || inc.category || 'Income',
        category: inc.category || 'Income',
        amount: Number(inc.amount) || 0,
        date: inc.date || '',
        type: 'inflow' as const,
        status: inc.status || 'projected',
        milestoneKey: inc.milestoneKey,
        recurringFrequency: inc.recurringFrequency
      })),
      ...(unified.expenses || []).map(exp => ({
        id: exp.id,
        name: exp.description || exp.category || 'Expense',
        category: exp.category || 'Expense',
        amount: Number(exp.amount) || 0,
        date: exp.date || '',
        type: 'outflow' as const,
        status: exp.status || 'projected',
        milestoneKey: exp.milestoneKey,
        recurringFrequency: exp.recurringFrequency
      }))
    ].sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return a.date.localeCompare(b.date);
    });

    const todayStr = new Date().toISOString().split('T')[0];
    const nextUpcoming = transactions.find(t => t.date && t.date >= todayStr) || transactions[0];

    const categoryBreakdown = [
      { label: 'Deposits', amount: summary.categoryTotals.deposits },
      { label: 'Settlement', amount: summary.categoryTotals.settlement },
      { label: 'Soft Costs', amount: summary.categoryTotals.softCosts },
      { label: 'Holding Costs', amount: summary.categoryTotals.holdingCosts },
      { label: 'Build & Construction', amount: summary.categoryTotals.buildCosts, isBuild: true },
      { label: 'Other Expenses', amount: summary.categoryTotals.otherExpenses }
    ].filter(c => c.amount > 0);

    return {
      summary,
      transactions,
      nextUpcoming,
      categoryBreakdown,
      itemCount: transactions.length
    };
  }, [project]);

  // Dynamic AI & Heuristic Project Insights
  const dynamicInsights = useMemo(() => {
    const list: string[] = [];

    if (taskAnalysis.held.length > 0) {
      list.push(`⚠️ ${taskAnalysis.held.length} task${taskAnalysis.held.length > 1 ? 's are' : ' is'} currently Held. Review blocker reasons in the Risks tab.`);
    }

    if (taskAnalysis.overdue.length > 0) {
      list.push(`🚨 ${taskAnalysis.overdue.length} task${taskAnalysis.overdue.length > 1 ? 's are' : ' is'} past due date and require immediate rescheduling or completion.`);
    }

    if (bufferRemaining < 0) {
      list.push(`⏱️ Project time buffer is depleted by ${Math.abs(bufferRemaining)} ${projectTimeUnit}. Consider fast-tracking dependent milestones.`);
    } else if (bufferRemaining > 0 && bufferRemaining <= 3) {
      list.push(`⏳ Time buffer is running thin (${bufferRemaining} ${projectTimeUnit} remaining). Monitor critical path closely.`);
    }

    if (financials && financials.summary.buildCostTotal > 0 && !project?.builderName) {
      list.push(`🔨 Build Cost allocated (${formatCompactK(financials.summary.buildCostTotal)}), but builder contractor has not yet been appointed.`);
    }

    if (taskAnalysis.unstaffed.length > 0) {
      list.push(`👤 ${taskAnalysis.unstaffed.length} task${taskAnalysis.unstaffed.length > 1 ? 's have' : ' has'} roles assigned but remain unstaffed.`);
    }

    if (list.length === 0) {
      list.push(`✨ Project is executing smoothly! All milestones are pacing toward ${formatDate(stats.finishDate)}.`);
      if (financials && financials.summary.netProjected > 0) {
        list.push(`📈 Financial projections show a healthy projected net return of ${formatCompactK(financials.summary.netProjected)} (${financials.summary.marginPct}% margin).`);
      }
    }

    return list;
  }, [taskAnalysis, bufferRemaining, projectTimeUnit, financials, project, formatDate, stats.finishDate]);

  const totalRisksCount = taskAnalysis.held.length + taskAnalysis.overdue.length + taskAnalysis.unstaffed.length;

  return (
    <div className="hidden lg:flex w-[370px] bg-white border-l border-slate-200 shrink-0 flex-col z-30 shadow-xl shadow-slate-200/50 print:hidden h-full">
      {/* Top Header */}
      <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-200">
            <Sparkles size={16} />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              Project Intelligence
            </h3>
            <p className="text-[10px] text-slate-400 font-semibold truncate max-w-[200px]">
              {project?.name || 'Active Project Analysis'}
            </p>
          </div>
        </div>
        {onClose && (
          <button 
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
            title="Collapse Intelligence Panel"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Composite Health Score Banner */}
      <div className="px-5 py-3 border-b border-slate-100 bg-white shrink-0">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1">
            <Activity size={12} className="text-indigo-600" /> Health Index
          </span>
          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${healthMetrics.colorClass}`}>
            {healthMetrics.score}% • {healthMetrics.label}
          </span>
        </div>
        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden shadow-inner">
          <div 
            className={`h-full rounded-full transition-all duration-700 ${healthMetrics.barColor}`} 
            style={{ width: `${healthMetrics.score}%` }}
          />
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 bg-slate-50/80 px-3 pt-2 shrink-0 gap-1 text-xs">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex-1 py-2 px-1 text-center font-bold text-[11px] rounded-t-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'overview'
              ? 'bg-white text-indigo-600 border-t-2 border-indigo-600 shadow-xs'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
          }`}
        >
          <Calendar size={13} />
          <span>Timeline</span>
        </button>

        <button
          onClick={() => setActiveTab('financials')}
          className={`flex-1 py-2 px-1 text-center font-bold text-[11px] rounded-t-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'financials'
              ? 'bg-white text-indigo-600 border-t-2 border-indigo-600 shadow-xs'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
          }`}
        >
          <Banknote size={13} />
          <span>Financials</span>
        </button>

        <button
          onClick={() => setActiveTab('risks')}
          className={`flex-1 py-2 px-1 text-center font-bold text-[11px] rounded-t-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'risks'
              ? 'bg-white text-rose-600 border-t-2 border-rose-600 shadow-xs'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
          }`}
        >
          <ShieldAlert size={13} />
          <span>Risks</span>
          {totalRisksCount > 0 && (
            <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
              {totalRisksCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('team')}
          className={`flex-1 py-2 px-1 text-center font-bold text-[11px] rounded-t-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'team'
              ? 'bg-white text-indigo-600 border-t-2 border-indigo-600 shadow-xs'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
          }`}
        >
          <Users size={13} />
          <span>Team</span>
        </button>
      </div>

      {/* Main Tab Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">

        {/* ===================== TAB 1: OVERVIEW / TIMELINE ===================== */}
        {activeTab === 'overview' && (
          <>
            {/* Timeline Summary Card */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between text-slate-800 font-bold text-xs uppercase tracking-wider">
                <span className="flex items-center gap-1.5">
                  <Calendar size={14} className="text-indigo-600" /> Timeline & Velocity
                </span>
                <span className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full border border-indigo-100 font-bold">
                  Critical Path
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-0.5">Est. Duration</span>
                  <span className="text-sm font-black text-slate-900 capitalize">
                    {stats.totalEstimatedInUnit} {projectTimeUnit}
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-0.5">Target Finish</span>
                  <span className="text-sm font-black text-indigo-950">
                    {formatDate(stats.finishDate)}
                  </span>
                </div>
              </div>
            </div>

            {/* Time Buffer Health Gauge */}
            <div className={`rounded-2xl p-4 border shadow-xs space-y-3 ${bufferBg}`}>
              <div className="flex items-center justify-between">
                <div className={`flex items-center gap-2 ${bufferColor} font-bold text-xs uppercase tracking-wider`}>
                  <Activity size={14} /> Time Buffer Analysis
                </div>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                  bufferRemaining < 0 ? 'bg-rose-200 text-rose-900' : 'bg-emerald-200 text-emerald-900'
                }`}>
                  {bufferRemaining >= 0 ? `${bufferRemaining} ${projectTimeUnit?.[0] || 'd'} Safe` : 'Deficit'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-white/70 p-2 rounded-xl">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-tighter block">Allocated</span>
                  <span className="text-sm font-black text-slate-800 capitalize">{projectTimeBuffer} {projectTimeUnit?.[0] || 'd'}</span>
                </div>
                <div className="bg-white/70 p-2 rounded-xl">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-tighter block">Consumed</span>
                  <span className="text-sm font-black text-slate-800 capitalize">{stats.bufferUsedInUnit} {projectTimeUnit?.[0] || 'd'}</span>
                </div>
                <div className="bg-white/70 p-2 rounded-xl">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-tighter block">Remaining</span>
                  <span className={`text-sm font-black capitalize ${bufferColor}`}>
                    {bufferRemaining} {projectTimeUnit?.[0] || 'd'}
                  </span>
                </div>
              </div>
            </div>

            {/* Overall Progress Section */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
              <div className="flex justify-between items-end">
                <div>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">Overall Execution</span>
                  <span className="text-xs text-slate-400 font-medium">
                    {stats.completedTasks} of {stats.totalTasks} tasks complete
                  </span>
                </div>
                <span className="text-xl font-black text-slate-900">{progressPct}%</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden shadow-inner">
                <div 
                  className="bg-gradient-to-r from-indigo-500 via-indigo-600 to-emerald-500 h-full transition-all duration-700"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Status Breakdown Mini Bars */}
            <div className="space-y-3">
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                <CheckCircle2 size={13} className="text-indigo-600" /> Status Distribution
              </span>
              <div className="space-y-2">
                {(settings.statuses || []).map(status => {
                  const count = stats.statusCount[status] || 0;
                  const pct = Math.round((count / (stats.totalTasks || 1)) * 100);
                  const color = getStatusBorderColor(status);
                  return (
                    <div key={status} className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                      <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                        <span className="flex items-center gap-2">
                          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                          {status}
                        </span>
                        <span className="text-slate-500">{count} <span className="text-[10px] font-normal text-slate-400">({pct}%)</span></span>
                      </div>
                      <div className="w-full bg-slate-200/60 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className="h-full rounded-full transition-all duration-500" 
                          style={{ width: `${pct}%`, backgroundColor: color }} 
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* AI Strategic Intelligence Insights */}
            <div className="bg-indigo-50/70 rounded-2xl p-4 border border-indigo-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-bold text-indigo-700 uppercase tracking-widest flex items-center gap-1.5">
                  <Wand2 size={13} className="text-indigo-600" /> Strategic Briefing
                </h4>
                <span className="text-[9px] font-bold text-indigo-600 bg-indigo-100/70 px-2 py-0.5 rounded-full">
                  Live Engine
                </span>
              </div>
              <ul className="space-y-2">
                {dynamicInsights.map((insight, idx) => (
                  <li key={idx} className="text-xs text-indigo-950 leading-relaxed font-medium flex items-start gap-2">
                    <span>{insight}</span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {/* ===================== TAB 2: UNIFIED FINANCIALS ===================== */}
        {activeTab === 'financials' && (
          <div className="space-y-4">
            {financials && project ? (
              financials.itemCount === 0 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center mx-auto text-slate-400">
                    <Banknote size={18} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-800">No Cash Flow Entries Yet</p>
                    <p className="text-[11px] text-slate-500">
                      Add projected sales, deposits, settlement, or build costs to track this project&apos;s financial position.
                    </p>
                  </div>
                  {onEditProject && (
                    <button
                      type="button"
                      onClick={() => onEditProject(project)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Add Cash Flow Item</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Unified Net Projected Return Card */}
                  <div className={`p-4 rounded-xl border space-y-2.5 ${
                    financials.summary.netProjected >= 0
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-rose-50/50 border-rose-200'
                  }`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Net Projected Return
                      </span>
                      <span className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md border ${
                        financials.summary.netProjected >= 0
                          ? 'bg-white text-emerald-700 border-emerald-200'
                          : 'bg-white text-rose-700 border-rose-200'
                      }`}>
                        {financials.summary.marginPct}% Margin
                      </span>
                    </div>
                    <div>
                      <div className={`text-2xl font-black tabular-nums ${
                        financials.summary.netProjected >= 0 ? 'text-emerald-900' : 'text-rose-900'
                      }`}>
                        {financials.summary.netProjected >= 0 ? '+' : '-'}${Math.abs(financials.summary.netProjected).toLocaleString()}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
                        <span>{financials.itemCount} unified {financials.itemCount === 1 ? 'entry' : 'entries'}</span>
                        <span className="tabular-nums font-semibold text-slate-600">
                          Actual: {financials.summary.netActual >= 0 ? '+' : '-'}{formatCompactK(Math.abs(financials.summary.netActual))}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Two-Column Inflow vs Outflow Cards */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
                      <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                        <ArrowDownLeft size={12} /> Total Income
                      </div>
                      <div className="text-base font-black text-slate-900 tabular-nums">
                        {formatCompactK(financials.summary.totalIncome)}
                      </div>
                      <div className="text-[10px] text-slate-500 tabular-nums leading-snug">
                        <span className="text-emerald-700 font-semibold">{formatCompactK(financials.summary.paidIncome)}</span> paid ·{' '}
                        <span className="text-amber-700 font-semibold">{formatCompactK(financials.summary.projectedIncome)}</span> proj
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
                      <div className="flex items-center gap-1 text-[10px] font-bold text-rose-700 uppercase tracking-wider">
                        <ArrowUpRight size={12} /> Total Expenses
                      </div>
                      <div className="text-base font-black text-slate-900 tabular-nums">
                        {formatCompactK(financials.summary.totalExpenses)}
                      </div>
                      <div className="text-[10px] text-slate-500 tabular-nums leading-snug">
                        <span className="text-rose-700 font-semibold">{formatCompactK(financials.summary.paidExpenses)}</span> paid ·{' '}
                        <span className="text-amber-700 font-semibold">{formatCompactK(financials.summary.projectedExpenses)}</span> proj
                      </div>
                    </div>
                  </div>

                  {/* Category Summary Breakdown */}
                  {financials.categoryBreakdown.length > 0 && (
                    <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                          Expense Category Rollup
                        </span>
                        {project.builderName && (
                          <span className="text-[10px] font-semibold text-amber-800 flex items-center gap-1 truncate max-w-[140px]" title={`Builder: ${project.builderName}`}>
                            <Hammer size={11} className="text-amber-600 shrink-0" />
                            <span className="truncate">{project.builderName}</span>
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 text-xs">
                        {financials.categoryBreakdown.map((cat) => (
                          <div key={cat.label} className="flex justify-between items-center py-1 border-b border-slate-200/70 last:border-b-0">
                            <span className={`font-medium flex items-center gap-1.5 ${cat.isBuild ? 'text-amber-900 font-semibold' : 'text-slate-600'}`}>
                              {cat.isBuild && <Hammer size={11} className="text-amber-600 shrink-0" />}
                              {cat.label}
                            </span>
                            <span className="font-bold text-slate-900 tabular-nums">
                              ${cat.amount.toLocaleString()}
                            </span>
                          </div>
                        ))}
                        <div className="flex justify-between items-center pt-1.5 mt-1 border-t border-slate-300 font-bold text-slate-900">
                          <span>Total Expenses</span>
                          <span className="tabular-nums">${financials.summary.totalExpenses.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Chronological Cash Flow Entries */}
                  <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Cash Flow Ledger ({financials.transactions.length})
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium">
                        Chronological
                      </span>
                    </div>

                    <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                      {financials.transactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="flex justify-between items-center py-2 px-2.5 bg-white rounded-lg border border-slate-200 text-xs gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-800 truncate flex items-center gap-1.5">
                              {tx.milestoneKey === 'buildCost' && (
                                <Hammer size={11} className="text-amber-600 shrink-0" />
                              )}
                              {tx.recurringFrequency && (
                                <Repeat size={11} className="text-indigo-500 shrink-0" />
                              )}
                              <span className="truncate">{tx.name}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              {tx.category} · {tx.date || 'No date'}
                              {tx.recurringFrequency ? ` · ${getRecurringFrequencyLabel(tx.recurringFrequency)}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className={`font-bold tabular-nums block ${
                              tx.type === 'inflow' ? 'text-emerald-700' : 'text-rose-700'
                            }`}>
                              {tx.type === 'inflow' ? '+' : '-'}${tx.amount.toLocaleString()}
                            </span>
                            <span className={`text-[10px] font-semibold ${
                              tx.status === 'paid' ? 'text-emerald-600' : 'text-amber-600'
                            }`}>
                              {tx.status === 'paid' ? 'Paid' : 'Projected'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Manage Cash Flow Action Button */}
                  {onEditProject && (
                    <button
                      type="button"
                      onClick={() => onEditProject(project)}
                      className="w-full py-2.5 bg-slate-900 hover:bg-indigo-600 text-white font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                    >
                      <Banknote size={14} />
                      <span>Manage Cash Flow in Settings</span>
                    </button>
                  )}
                </>
              )
            ) : (
              <div className="text-center py-10 text-slate-400 text-xs">
                No financial projections configured.
              </div>
            )}
          </div>
        )}

        {/* ===================== TAB 3: RISKS & BLOCKERS ===================== */}
        {activeTab === 'risks' && (
          <div className="space-y-5">
            {/* Risk Counters Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className={`p-3 rounded-xl border ${taskAnalysis.held.length > 0 ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold text-slate-600 uppercase">Held Tasks</span>
                  <AlertCircle size={14} className={taskAnalysis.held.length > 0 ? 'text-rose-600' : 'text-slate-400'} />
                </div>
                <div className={`text-xl font-black ${taskAnalysis.held.length > 0 ? 'text-rose-700' : 'text-slate-800'}`}>
                  {taskAnalysis.held.length}
                </div>
              </div>

              <div className={`p-3 rounded-xl border ${taskAnalysis.overdue.length > 0 ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold text-slate-600 uppercase">Overdue Tasks</span>
                  <Clock size={14} className={taskAnalysis.overdue.length > 0 ? 'text-amber-600' : 'text-slate-400'} />
                </div>
                <div className={`text-xl font-black ${taskAnalysis.overdue.length > 0 ? 'text-amber-700' : 'text-slate-800'}`}>
                  {taskAnalysis.overdue.length}
                </div>
              </div>

              <div className="p-3 rounded-xl border bg-slate-50 border-slate-200">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold text-slate-600 uppercase">Unstaffed Roles</span>
                  <Briefcase size={14} className="text-slate-400" />
                </div>
                <div className="text-xl font-black text-slate-800">
                  {taskAnalysis.unstaffed.length}
                </div>
              </div>

              <div className="p-3 rounded-xl border bg-slate-50 border-slate-200">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold text-slate-600 uppercase">Signoff Pending</span>
                  <CheckCircle2 size={14} className="text-slate-400" />
                </div>
                <div className="text-xl font-black text-slate-800">
                  {taskAnalysis.pendingApprovals.length}
                </div>
              </div>
            </div>

            {/* Held / Blocked Tasks Radar */}
            <div className="space-y-2.5">
              <span className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <AlertTriangle size={14} className="text-rose-500" /> Active Blockers ({taskAnalysis.held.length})
              </span>
              {taskAnalysis.held.length === 0 ? (
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3.5 text-center text-xs text-emerald-800 font-medium">
                  ✨ No held tasks. Workflows are flowing smoothly.
                </div>
              ) : (
                <div className="space-y-2">
                  {taskAnalysis.held.map(({ task, milestoneId, milestoneName, subtaskIndex }) => (
                    <div 
                      key={task.id}
                      onClick={() => onTaskClick?.(milestoneId, subtaskIndex)}
                      className="bg-white border-2 border-rose-200 hover:border-rose-400 rounded-xl p-3 shadow-xs transition-all cursor-pointer group"
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <span className="font-bold text-xs text-slate-900 group-hover:text-rose-600 transition-colors line-clamp-1">
                          {task.name}
                        </span>
                        <ChevronRight size={14} className="text-slate-400 group-hover:text-rose-600 shrink-0" />
                      </div>
                      <div className="text-[10px] text-slate-400 mb-1.5 font-medium">
                        Milestone: {milestoneName}
                      </div>
                      {task.holdQuestion && (
                        <div className="bg-rose-50 rounded-lg p-2 text-rose-900 text-xs font-medium leading-snug">
                          <span className="font-bold">Blocker Question:</span> {task.holdQuestion}
                        </div>
                      )}
                      {task.holdOwner && (
                        <div className="text-[10px] text-slate-500 font-semibold mt-1">
                          Owner waiting on: <span className="text-rose-700">{task.holdOwner}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Overdue Tasks Radar */}
            <div className="space-y-2.5">
              <span className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Clock size={14} className="text-amber-600" /> Overdue Tasks ({taskAnalysis.overdue.length})
              </span>
              {taskAnalysis.overdue.length === 0 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center text-xs text-slate-500">
                  No overdue tasks. All deadlines are within schedule.
                </div>
              ) : (
                <div className="space-y-2">
                  {taskAnalysis.overdue.slice(0, 5).map(({ task, milestoneId, subtaskIndex, daysOverdue }) => (
                    <div 
                      key={task.id}
                      onClick={() => onTaskClick?.(milestoneId, subtaskIndex)}
                      className="bg-white border border-amber-200 hover:border-amber-400 rounded-xl p-2.5 shadow-xs transition-all cursor-pointer flex items-center justify-between group"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-bold text-xs text-slate-900 group-hover:text-amber-700 truncate">
                          {task.name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Assigned to: {task.assignedTo || 'Unassigned'}
                        </div>
                      </div>
                      <span className="bg-amber-100 text-amber-800 text-[10px] font-black px-2 py-0.5 rounded-full shrink-0">
                        {daysOverdue}d late
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ===================== TAB 4: TEAM & WORKLOAD ===================== */}
        {activeTab === 'team' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Users size={14} className="text-indigo-600" /> Team Workload
              </span>
              <span className="text-[10px] text-slate-400 font-bold">
                {Object.keys(taskAnalysis.assignees).length} Members
              </span>
            </div>

            {/* Assignee Workload List */}
            <div className="space-y-3">
              {Object.entries(taskAnalysis.assignees).map(([member, rawData]) => {
                const data = rawData as { total: number; completed: number; open: number; totalEstimatedTime: number };
                const memberPct = Math.round((data.completed / (data.total || 1)) * 100);
                const isUnassigned = member === 'Unassigned';

                return (
                  <div key={member} className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs space-y-2">
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-2">
                        <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black ${
                          isUnassigned ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-700'
                        }`}>
                          <User size={12} />
                        </div>
                        <div>
                          <span className={`text-xs font-bold block ${isUnassigned ? 'text-amber-800' : 'text-slate-900'}`}>
                            {member}
                          </span>
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-500 font-bold">
                        {data.completed}/{data.total} tasks
                      </span>
                    </div>

                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-500 ${isUnassigned ? 'bg-amber-500' : 'bg-indigo-600'}`} 
                        style={{ width: `${memberPct}%` }}
                      />
                    </div>

                    <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                      <span>{data.open} open</span>
                      <span>{data.totalEstimatedTime > 0 ? `${data.totalEstimatedTime} ${projectTimeUnit} total` : ''}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Unstaffed Tasks Notice */}
            {taskAnalysis.unstaffed.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <Briefcase size={14} className="text-amber-600" />
                  <span>Unstaffed Tasks ({taskAnalysis.unstaffed.length})</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-snug">
                  These tasks have designated roles but are not assigned to a team member yet:
                </p>
                <div className="space-y-1">
                  {taskAnalysis.unstaffed.slice(0, 4).map(({ task, milestoneId, subtaskIndex }) => (
                    <div 
                      key={task.id}
                      onClick={() => onTaskClick?.(milestoneId, subtaskIndex)}
                      className="bg-white/80 p-2 rounded-lg text-xs font-bold text-slate-800 flex justify-between items-center cursor-pointer hover:bg-white"
                    >
                      <span className="truncate pr-2">{task.name}</span>
                      <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-bold shrink-0">
                        {task.role}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
};
