import React, { useState, useMemo } from 'react';
import { Project, AppSettings, Subtask, Milestone, ActivityLog } from '../types';
import { 
  BarChart3, Filter, Calendar, CheckCircle2, Circle, AlertCircle, Clock, 
  Activity, Target, Banknote, Download, FileSpreadsheet, ArrowUpRight, 
  ArrowDownLeft, DollarSign, ExternalLink, TrendingUp, TrendingDown, Layers, Hammer,
  ChevronDown, ChevronUp, MessageSquare, Sparkles, Flame, Repeat
} from 'lucide-react';
import { 
  exportCashFlowToExcel, exportCashFlowToCSV, getUnifiedCashFlowTransactions,
  getProjectFinancialSummary, getRecurringFrequencyLabel, formatCompactK, formatCurrency, formatDateWithSettings 
} from '../services/cashFlowExcelService';
import { ExecutiveReportGenerator } from './ExecutiveReportGenerator';
import { ProjectDriversReport } from './ProjectDriversReport';

interface ReportingViewProps {
  projects: Project[];
  settings: AppSettings;
  activityLogs: ActivityLog[];
  onTaskClick?: (projectId: string, taskId: string) => void;
  onEditProject?: (project: Project) => void;
  onUpdateProject?: (project: Project) => void;
}

export const ReportingView: React.FC<ReportingViewProps> = ({ 
  projects, 
  settings, 
  activityLogs, 
  onTaskClick, 
  onEditProject, 
  onUpdateProject 
}) => {
  const [activeTab, setActiveTab] = useState<'executive' | 'drivers' | 'progress' | 'current' | 'cashflow'>('drivers');
  
  const formatDate = (date: Date | number | undefined) => {
    if (!date) return 'N/A';
    return formatDateWithSettings(date instanceof Date ? date.getTime() : date, settings.dateFormat);
  };
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'ALL' | 'projected' | 'paid'>('ALL');
  const [filterProgressType, setFilterProgressType] = useState<'ALL' | 'STATUS' | 'COMMENTS'>('ALL');
  const [filterProject, setFilterProject] = useState<string>('ALL');
  const [filterMember, setFilterMember] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterFlowType, setFilterFlowType] = useState<'ALL' | 'inflow' | 'outflow'>('ALL');
  const [filterItem, setFilterItem] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState<string>(() => {
    return new Date().toISOString().split('T')[0];
  });
  const [cashFlowStartDate, setCashFlowStartDate] = useState<string>('');
  const [cashFlowEndDate, setCashFlowEndDate] = useState<string>('');
  const [isExporting, setIsExporting] = useState(false);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});

  // Flatten all tasks from non-archived projects
  const allTasks = useMemo(() => {
    const list: { task: Subtask, milestone: Milestone, project: Project }[] = [];
    projects.filter(p => !p.isArchived).forEach(project => {
      project.milestones.forEach(milestone => {
        milestone.subtasks.forEach(task => {
          list.push({ task, milestone, project });
        });
      });
    });
    return list;
  }, [projects]);

  // Non-archived projects filtered by selected project filter
  const displayedProjects = useMemo(() => {
    let list = projects.filter(p => !p.isArchived);
    if (filterProject !== 'ALL') {
      list = list.filter(p => p.id === filterProject);
    }
    return list;
  }, [projects, filterProject]);

  const filteredTasks = useMemo(() => {
    let result = allTasks;

    if (filterProject !== 'ALL') {
      result = result.filter(item => item.project.id === filterProject);
    }
    if (filterMember !== 'ALL') {
      result = result.filter(item => item.task.assignedTo === filterMember);
    }
    if (filterStatus !== 'ALL') {
      result = result.filter(item => item.task.status === filterStatus);
    }
    if (startDate) {
      const startMs = new Date(startDate).getTime();
      result = result.filter(item => item.task.dueDate && item.task.dueDate >= startMs);
    }
    if (endDate) {
      const endMs = new Date(endDate).getTime();
      result = result.filter(item => item.task.dueDate && item.task.dueDate <= (endMs + 86399999));
    }

    result.sort((a, b) => {
      if (a.task.dueDate && b.task.dueDate) return a.task.dueDate - b.task.dueDate;
      if (a.task.dueDate) return -1;
      if (b.task.dueDate) return 1;
      return a.project.name.localeCompare(b.project.name);
    });

    return result;
  }, [allTasks, filterProject, filterMember, filterStatus, startDate, endDate]);

  // Activity logs filtered for the progress report (Includes Status Changes and Comments)
  const progressLogs = useMemo(() => {
    let logs = activityLogs.filter(log => {
      const isComment = log.action === 'comment';
      const isStatusChange = log.action === 'updated' && !!log.details && (
        log.details.toLowerCase().includes('status') ||
        log.details.toLowerCase().includes('completed') ||
        log.details.toLowerCase().includes('approval') ||
        log.details.toLowerCase().includes('started')
      );

      if (!isComment && !isStatusChange) return false;

      if (filterProgressType === 'STATUS' && !isStatusChange) return false;
      if (filterProgressType === 'COMMENTS' && !isComment) return false;

      return true;
    });

    if (filterProject !== 'ALL') {
      logs = logs.filter(log => log.projectId === filterProject);
    }
    if (filterMember !== 'ALL') {
      // Find the task to check assigned member, or match user/author
      logs = logs.filter(log => {
        const taskObj = allTasks.find(t => t.task.id === log.taskId);
        return taskObj?.task.assignedTo === filterMember || 
               log.raci?.responsible === filterMember || 
               log.userId === filterMember;
      });
    }
    if (startDate) {
      const startMs = new Date(startDate).getTime();
      logs = logs.filter(log => log.timestamp >= startMs);
    }
    if (endDate) {
      const endMs = new Date(endDate).getTime();
      logs = logs.filter(log => log.timestamp <= (endMs + 86399999));
    }

    // Sort newest first
    logs.sort((a, b) => b.timestamp - a.timestamp);
    return logs;
  }, [activityLogs, filterProgressType, filterProject, filterMember, startDate, endDate, allTasks]);

  // Progress summary metrics
  const progressSummary = useMemo(() => {
    let completed = 0;
    let otherUpdates = 0;
    let comments = 0;

    progressLogs.forEach(log => {
      if (log.action === 'comment') {
        comments++;
      } else if (log.details?.includes('Completed') || log.details?.includes('Status changed to Complete')) {
        completed++;
      } else {
        otherUpdates++;
      }
    });

    // Determine total actual time grouped by task in these logs
    const taskIdsInLogs = new Set(progressLogs.map(l => l.taskId));
    let totalActualTimeInPeriod = 0;
    allTasks.forEach(({ task }) => {
      if (taskIdsInLogs.has(task.id) && task.actualTime) {
        totalActualTimeInPeriod += task.actualTime;
      }
    });

    return { completed, otherUpdates, comments, totalActualTimeInPeriod };
  }, [progressLogs, allTasks]);

  // Current state summary
  const currentSummary = useMemo(() => {
    let totalTasks = filteredTasks.length;
    let completedTasks = 0; let totalEstimated = 0; let totalActual = 0; let overdueTasks = 0;
    const now = Date.now();

    filteredTasks.forEach(({ task }) => {
      if (task.status === 'Complete') completedTasks++;
      if (task.estimatedTime) totalEstimated += task.estimatedTime;
      if (task.actualTime) totalActual += task.actualTime;
      if (task.dueDate && task.dueDate < now && task.status !== 'Complete') overdueTasks++;
    });

    return { totalTasks, completedTasks, totalEstimated, totalActual, overdueTasks };
  }, [filteredTasks]);

  // Unified Cash Flow Calculations
  const uniqueFinancialItems = useMemo(() => {
    const incomeCategories = new Set<string>();
    const expenseCategories = new Set<string>();

    displayedProjects.forEach(p => {
      (p.incomes || []).forEach(inc => {
        if (inc.category) incomeCategories.add(inc.category);
      });
      (p.expenses || []).forEach(exp => {
        if (exp.category) expenseCategories.add(exp.category);
      });
    });

    return {
      incomes: Array.from(incomeCategories).sort(),
      expenses: Array.from(expenseCategories).sort()
    };
  }, [displayedProjects]);

  const cashFlowTransactions = useMemo(() => {
    let txs = getUnifiedCashFlowTransactions(displayedProjects);

    if (cashFlowStartDate) {
      txs = txs.filter(t => t.date >= cashFlowStartDate);
    }
    if (cashFlowEndDate) {
      txs = txs.filter(t => t.date <= cashFlowEndDate);
    }
    if (filterFlowType !== 'ALL') {
      txs = txs.filter(t => t.type === filterFlowType);
    }
    if (paymentStatusFilter !== 'ALL') {
      txs = txs.filter(t => (t.status || 'projected') === paymentStatusFilter);
    }
    if (filterItem !== 'ALL') {
      txs = txs.filter(t => t.item === filterItem || t.category === filterItem);
    }
    return txs;
  }, [displayedProjects, paymentStatusFilter, cashFlowStartDate, cashFlowEndDate, filterFlowType, filterItem]);

  const cashFlowSummary = useMemo(() => {
    let totalInflowsK = 0;
    let totalOutflowsK = 0;
    let peakCapitalK = 0;
    let runningBalanceK = 0;

    let paidInflowsK = 0;
    let projectedInflowsK = 0;
    let paidOutflowsK = 0;
    let projectedOutflowsK = 0;
    let paidCount = 0;
    let projectedCount = 0;

    cashFlowTransactions.forEach(t => {
      if (t.type === 'inflow') {
        totalInflowsK += t.amountK;
        runningBalanceK += t.amountK;
        if (t.status === 'paid') {
          paidInflowsK += t.amountK;
          paidCount++;
        } else {
          projectedInflowsK += t.amountK;
          projectedCount++;
        }
      } else {
        totalOutflowsK += t.amountK;
        runningBalanceK -= t.amountK;
        if (runningBalanceK < peakCapitalK) {
          peakCapitalK = runningBalanceK;
        }
        if (t.status === 'paid') {
          paidOutflowsK += t.amountK;
          paidCount++;
        } else {
          projectedOutflowsK += t.amountK;
          projectedCount++;
        }
      }
    });

    const netCashFlowK = totalInflowsK - totalOutflowsK;
    const netActualCashK = paidInflowsK - paidOutflowsK;

    return {
      totalInflowsK,
      totalOutflowsK,
      netCashFlowK,
      peakCapitalK: Math.abs(peakCapitalK),
      transactionCount: cashFlowTransactions.length,
      paidInflowsK,
      projectedInflowsK,
      paidOutflowsK,
      projectedOutflowsK,
      netActualCashK,
      paidCount,
      projectedCount
    };
  }, [cashFlowTransactions]);

  const handleToggleItemStatus = (tx: { id: string; projectId: string; status?: 'projected' | 'paid' }) => {
    if (!onUpdateProject) return;
    const project = projects.find(p => p.id === tx.projectId);
    if (!project) return;

    const newStatus: 'paid' | 'projected' = tx.status === 'paid' ? 'projected' : 'paid';

    let updated = false;
    const newIncomes = project.incomes ? [...project.incomes] : [];
    const newExpenses = project.expenses ? [...project.expenses] : [];

    const incIdx = newIncomes.findIndex(i => i.id === tx.id);
    if (incIdx !== -1) {
      newIncomes[incIdx] = { ...newIncomes[incIdx], status: newStatus };
      updated = true;
    } else {
      const expIdx = newExpenses.findIndex(e => e.id === tx.id);
      if (expIdx !== -1) {
        newExpenses[expIdx] = { ...newExpenses[expIdx], status: newStatus };
        updated = true;
      }
    }

    if (updated) {
      onUpdateProject({
        ...project,
        incomes: newIncomes,
        expenses: newExpenses,
        updatedAt: Date.now()
      });
    }
  };

  const handleExportExcel = () => {
    setIsExporting(true);
    try {
      exportCashFlowToExcel({
        projects,
        settings,
        filterProjectId: filterProject,
        startDate: cashFlowStartDate,
        endDate: cashFlowEndDate,
        filterType: filterFlowType,
        filterItem: filterItem,
        filterStatus: paymentStatusFilter
      });
    } catch (e) {
      console.error("Export Excel error", e);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCSV = () => {
    exportCashFlowToCSV({
      projects,
      settings,
      filterProjectId: filterProject,
      startDate: cashFlowStartDate,
      endDate: cashFlowEndDate,
      filterType: filterFlowType,
      filterItem: filterItem,
      filterStatus: paymentStatusFilter
    });
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-slate-50">
      <div className="p-6 border-b border-slate-200 bg-white shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <h2 className="text-2xl font-black text-slate-900 flex items-center gap-2">
            <BarChart3 className="text-indigo-600" size={24} /> 
            Reporting
          </h2>
          
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleExportExcel}
              disabled={isExporting}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-black tracking-wide shadow-md shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50"
              title="Export Project Financial Projections & Cash Flow Report to Microsoft Excel (.xlsx)"
            >
              <FileSpreadsheet size={16} />
              <span>{isExporting ? 'Exporting...' : 'Export to Excel'}</span>
            </button>

            {activeTab === 'cashflow' && (
              <button
                onClick={handleExportCSV}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                title="Download CSV"
              >
                <Download size={14} />
                <span>CSV</span>
              </button>
            )}

            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setActiveTab('drivers')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  activeTab === 'drivers' ? 'bg-white text-indigo-700 shadow-sm font-black' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Flame size={16} className={activeTab === 'drivers' ? 'text-amber-500 animate-pulse' : ''} /> Project Drivers
              </button>
              <button
                onClick={() => setActiveTab('executive')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  activeTab === 'executive' ? 'bg-white text-indigo-700 shadow-sm font-black' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Sparkles size={16} className={activeTab === 'executive' ? 'text-indigo-600' : ''} /> Executive Brief
              </button>
              <button
                onClick={() => setActiveTab('progress')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  activeTab === 'progress' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Activity size={16} /> Progress
              </button>
              <button
                onClick={() => setActiveTab('current')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  activeTab === 'current' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Target size={16} /> Current State
              </button>
              <button
                onClick={() => setActiveTab('cashflow')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  activeTab === 'cashflow' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Banknote size={16} className={activeTab === 'cashflow' ? 'text-emerald-600' : ''} /> Cash Flow Report
              </button>
            </div>
          </div>
        </div>

        {/* Filters (Hidden on Executive Brief and Project Drivers as they have their own comprehensive multi-project & date palettes) */}
        {activeTab !== 'executive' && activeTab !== 'drivers' && (
        <div className="flex flex-wrap gap-4 items-end">
          <div className="w-48">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Project</label>
            <select 
              value={filterProject} 
              onChange={e => setFilterProject(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">All Projects</option>
              {projects.filter(p => !p.isArchived).map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          {activeTab !== 'cashflow' ? (
            <>
              {activeTab === 'progress' && (
                <div className="w-48">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                    <Filter size={10} /> Activity Type
                  </label>
                  <select 
                    value={filterProgressType} 
                    onChange={e => setFilterProgressType(e.target.value as any)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="ALL">All (Status & Comments)</option>
                    <option value="STATUS">Status Changes Only</option>
                    <option value="COMMENTS">Comments Only</option>
                  </select>
                </div>
              )}
              <div className="w-40">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Member</label>
                <select 
                  value={filterMember} 
                  onChange={e => setFilterMember(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Members</option>
                  {(settings.people || []).map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                  <option value="">Unassigned</option>
                </select>
              </div>
              {activeTab === 'current' && (
                <div className="w-40">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Status</label>
                  <select 
                    value={filterStatus} 
                    onChange={e => setFilterStatus(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="ALL">All Statuses</option>
                    {(settings.statuses || []).map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="w-40">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1"><Calendar size={10}/> {activeTab === 'progress' ? 'From' : 'Due After'}</label>
                <input 
                  type="date" 
                  value={startDate} 
                  onChange={e => setStartDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="w-40">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1"><Calendar size={10}/> {activeTab === 'progress' ? 'To' : 'Due Before'}</label>
                <input 
                  type="date" 
                  value={endDate} 
                  onChange={e => setEndDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </>
          ) : (
            <>
              <div className="w-44">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Flow Type</label>
                <select 
                  value={filterFlowType} 
                  onChange={e => setFilterFlowType(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="ALL">All Flows (In & Out)</option>
                  <option value="outflow">Outflows (Costs & Expenses)</option>
                  <option value="inflow">Inflows (Revenues & Incomes)</option>
                </select>
              </div>
              <div className="w-48">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Category</label>
                <select 
                  value={filterItem} 
                  onChange={e => setFilterItem(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Categories</option>
                  {uniqueFinancialItems.incomes.length > 0 && (
                    <optgroup label="Income Categories">
                      {uniqueFinancialItems.incomes.map(cat => (
                        <option key={`inc-${cat}`} value={cat}>{cat}</option>
                      ))}
                    </optgroup>
                  )}
                  {uniqueFinancialItems.expenses.length > 0 && (
                    <optgroup label="Expense Categories">
                      {uniqueFinancialItems.expenses.map(cat => (
                        <option key={`exp-${cat}`} value={cat}>{cat}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              <div className="w-40">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Payment Status</label>
                <select 
                  value={paymentStatusFilter} 
                  onChange={e => setPaymentStatusFilter(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="projected">Projected Only</option>
                  <option value="paid">Paid Only</option>
                </select>
              </div>
              <div className="w-40">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1"><Calendar size={10}/> From Date</label>
                <input 
                  type="date" 
                  value={cashFlowStartDate} 
                  onChange={e => setCashFlowStartDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="w-40">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1"><Calendar size={10}/> To Date</label>
                <input 
                  type="date" 
                  value={cashFlowEndDate} 
                  onChange={e => setCashFlowEndDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </>
          )}

          <button 
            onClick={() => {
              setFilterProgressType('ALL');
              setFilterProject('ALL');
              setFilterMember('ALL');
              setFilterStatus('ALL');
              setPaymentStatusFilter('ALL');
              setFilterFlowType('ALL');
              setFilterItem('ALL');
              setCashFlowStartDate('');
              setCashFlowEndDate('');
              const d = new Date();
              setEndDate(d.toISOString().split('T')[0]);
              d.setDate(d.getDate() - 7);
              setStartDate(d.toISOString().split('T')[0]);
            }}
            className="px-4 py-2 hover:bg-slate-100 rounded-xl text-xs font-bold text-slate-500 transition-colors uppercase tracking-wider"
          >
            Clear Filters
          </button>
        </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        
        {activeTab === 'drivers' ? (
          <ProjectDriversReport
            projects={projects}
            settings={settings}
            activityLogs={activityLogs}
            onTaskClick={onTaskClick}
            onEditProject={onEditProject}
            formatDate={formatDate}
          />
        ) : activeTab === 'executive' ? (
          <ExecutiveReportGenerator 
            projects={projects}
            settings={settings}
            activityLogs={activityLogs}
            onTaskClick={onTaskClick}
            onEditProject={onEditProject}
            formatDate={formatDate}
          />
        ) : activeTab === 'progress' ? (
          <>
            {/* Progress Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 shadow-sm">
                <div className="text-[10px] font-black text-emerald-600 uppercase tracking-widest mb-1 flex items-center gap-1.5">
                  <CheckCircle2 size={12} /> Tasks Completed
                </div>
                <div className="text-3xl font-black text-emerald-900">{progressSummary.completed}</div>
              </div>
              <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4 shadow-sm">
                <div className="text-[10px] font-black text-blue-600 uppercase tracking-widest mb-1 flex items-center gap-1.5">
                  <Activity size={12} /> Status Moves
                </div>
                <div className="text-3xl font-black text-blue-900">{progressSummary.otherUpdates}</div>
              </div>
              <div className="bg-indigo-50 border border-indigo-100 rounded-2xl p-4 shadow-sm">
                <div className="text-[10px] font-black text-indigo-600 uppercase tracking-widest mb-1 flex items-center gap-1.5">
                  <MessageSquare size={12} /> Comments Logged
                </div>
                <div className="text-3xl font-black text-indigo-900">{progressSummary.comments}</div>
              </div>
              <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 shadow-sm">
                <div className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-1 flex items-center gap-1.5">
                  <Clock size={12} /> Total Actual Time
                </div>
                <div className="text-3xl font-black text-amber-900">{progressSummary.totalActualTimeInPeriod.toFixed(1)} <span className="text-sm font-bold text-amber-500">units</span></div>
              </div>
            </div>

            {/* Progress Table */}
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                    <th className="p-4 w-40">Date/Time</th>
                    <th className="p-4 w-52">Task Name</th>
                    <th className="p-4 w-40">Project</th>
                    <th className="p-4">Change / Comment</th>
                    <th className="p-4 w-44">User / Assignee</th>
                  </tr>
                </thead>
                <tbody>
                  {progressLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-12 text-center text-slate-400 font-medium">
                        No progress or comments logged matching your criteria.
                      </td>
                    </tr>
                  ) : (
                    progressLogs.map(log => {
                      const taskObj = allTasks.find(t => t.task.id === log.taskId);
                      const projectName = projects.find(p => p.id === log.projectId)?.name || 'Unknown Project';
                      const isComment = log.action === 'comment';
                      const isCompleted = log.details?.toLowerCase().includes('completed') || log.details?.toLowerCase().includes('complete');

                      return (
                        <tr 
                          key={log.id} 
                          className="border-b border-slate-100 hover:bg-slate-50/80 cursor-pointer transition-colors group"
                          onClick={() => onTaskClick?.(log.projectId, log.taskId)}
                        >
                          <td className="p-4 text-xs font-medium text-slate-500 whitespace-nowrap align-top">
                            <div>{new Date(log.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</div>
                            <div className="text-[10px] text-slate-400">{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                          </td>
                          <td className="p-4 align-top">
                            <div className="font-bold text-slate-900 group-hover:text-indigo-600 transition-colors text-sm">
                              {log.taskName}
                            </div>
                            {taskObj?.task.displayId && (
                              <div className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.2 rounded border border-indigo-100 inline-block mt-1">
                                {taskObj.task.displayId}
                              </div>
                            )}
                          </td>
                          <td className="p-4 text-xs font-semibold text-slate-600 align-top">
                            {projectName}
                          </td>
                          <td className="p-4 align-top">
                            {isComment ? (
                              <div className="space-y-1.5">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  <MessageSquare size={11} className="text-indigo-600" />
                                  Comment
                                </span>
                                <div className="text-xs text-slate-800 bg-slate-50/90 border border-slate-200 rounded-xl p-3 whitespace-pre-wrap leading-relaxed shadow-2xs">
                                  {log.details}
                                </div>
                              </div>
                            ) : (
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
                                isCompleted 
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                                  : 'bg-blue-50 text-blue-700 border border-blue-200'
                              }`}>
                                {isCompleted ? <CheckCircle2 size={12} /> : <Activity size={12} />}
                                {log.details || 'Status updated'}
                              </span>
                            )}
                          </td>
                          <td className="p-4 text-xs font-medium text-slate-700 align-top">
                            {isComment ? (
                              <div>
                                <div className="font-bold text-slate-900 flex items-center gap-1">
                                  <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[10px] font-black shrink-0">
                                    {(log.userId || 'U').charAt(0).toUpperCase()}
                                  </span>
                                  <span className="truncate">{log.userId || 'Team Member'}</span>
                                </div>
                                {taskObj?.task.assignedTo && (
                                  <div className="text-[10px] text-slate-400 mt-1 pl-6">
                                    Assigned: {taskObj.task.assignedTo}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div>
                                <div className="font-bold text-slate-800">
                                  {taskObj?.task.assignedTo || <span className="text-slate-400 font-normal italic">Unassigned</span>}
                                </div>
                                {log.userId && log.userId !== taskObj?.task.assignedTo && (
                                  <div className="text-[10px] text-slate-400 mt-0.5">
                                    By: {log.userId}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : activeTab === 'current' ? (
          <>
            {/* Current Summary Cards */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Tasks</div>
                <div className="text-3xl font-black text-slate-900">{currentSummary.totalTasks}</div>
              </div>
              <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 shadow-sm">
                <div className="text-[10px] font-black text-emerald-600 uppercase tracking-widest mb-1">Completed</div>
                <div className="text-3xl font-black text-emerald-900">{currentSummary.completedTasks}</div>
              </div>
              <div className="bg-rose-50 border border-rose-100 rounded-2xl p-4 shadow-sm">
                <div className="text-[10px] font-black text-rose-600 uppercase tracking-widest mb-1">Overdue</div>
                <div className="text-3xl font-black text-rose-900">{currentSummary.overdueTasks}</div>
              </div>
              <div className="bg-indigo-50 border border-indigo-100 rounded-2xl p-4 shadow-sm">
                <div className="text-[10px] font-black text-indigo-600 uppercase tracking-widest mb-1">Est. Time</div>
                <div className="text-3xl font-black text-indigo-900">{currentSummary.totalEstimated.toFixed(1)} <span className="text-sm font-bold text-indigo-500 line-clamp-1">units</span></div>
              </div>
              <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 shadow-sm">
                <div className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-1">Actual Time</div>
                <div className="text-3xl font-black text-amber-900">{currentSummary.totalActual.toFixed(1)} <span className="text-sm font-bold text-amber-500 line-clamp-1">units</span></div>
              </div>
            </div>

            {/* Current Data Table */}
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                    <th className="p-4">Task Name</th>
                    <th className="p-4">Project</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Assignee</th>
                    <th className="p-4">Due Date</th>
                    <th className="p-4 text-right">Est. Time</th>
                    <th className="p-4 text-right">Actual</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-12 text-center text-slate-400 font-medium">
                        No tasks found matching your criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredTasks.map(({ task, project }) => (
                      <tr 
                        key={`${project.id}-${task.id}`} 
                        className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer transition-colors group"
                        onClick={() => onTaskClick?.(project.id, task.id)}
                      >
                        <td className="p-4">
                          <div className="font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                            {task.name}
                          </div>
                          {task.displayId && <div className="text-[10px] text-slate-400 mt-0.5">{task.displayId}</div>}
                        </td>
                        <td className="p-4 text-sm font-medium text-slate-600">{project.name}</td>
                        <td className="p-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                            task.status === 'Complete' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 
                            task.status === 'Not started' ? 'bg-slate-100 text-slate-600 border-slate-200' : 
                            'bg-indigo-50 text-indigo-700 border-indigo-200'
                          }`}>
                            {task.status === 'Complete' ? <CheckCircle2 size={12} /> : task.status === 'Not started' ? <Circle size={12} /> : <AlertCircle size={12} />}
                            {task.status}
                          </span>
                        </td>
                        <td className="p-4 text-sm font-medium text-slate-700">{task.assignedTo || <span className="text-slate-400">Unassigned</span>}</td>
                        <td className="p-4 text-sm font-medium text-slate-600">
                          {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : '-'}
                        </td>
                        <td className="p-4 text-right text-sm font-medium text-slate-600">{task.estimatedTime || '-'}</td>
                        <td className="p-4 text-right text-sm font-medium text-slate-600">{task.actualTime || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          /* Unified Cash Flow Report Tab */
          <div className="space-y-6">
            {/* Unified Executive KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-black text-emerald-700 uppercase tracking-widest flex items-center gap-1.5">
                    <ArrowDownLeft size={14} className="text-emerald-600" /> Total Income
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                    {formatCurrency(cashFlowSummary.totalInflowsK * 1000)}
                  </span>
                </div>
                <div className="text-3xl font-black text-emerald-950 tabular-nums mt-1">
                  ${cashFlowSummary.totalInflowsK.toLocaleString(undefined, { maximumFractionDigits: 1 })}k
                </div>
                <p className="text-xs text-slate-500 font-medium tabular-nums mt-1.5">
                  <span className="text-emerald-700 font-semibold">${cashFlowSummary.paidInflowsK.toLocaleString(undefined, { maximumFractionDigits: 1 })}k paid</span>
                  {' · '}
                  <span>${cashFlowSummary.projectedInflowsK.toLocaleString(undefined, { maximumFractionDigits: 1 })}k projected</span>
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-black text-rose-700 uppercase tracking-widest flex items-center gap-1.5">
                    <ArrowUpRight size={14} className="text-rose-600" /> Total Expenses
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                    {formatCurrency(cashFlowSummary.totalOutflowsK * 1000)}
                  </span>
                </div>
                <div className="text-3xl font-black text-rose-950 tabular-nums mt-1">
                  ${cashFlowSummary.totalOutflowsK.toLocaleString(undefined, { maximumFractionDigits: 1 })}k
                </div>
                <p className="text-xs text-slate-500 font-medium tabular-nums mt-1.5">
                  <span className="text-rose-700 font-semibold">${cashFlowSummary.paidOutflowsK.toLocaleString(undefined, { maximumFractionDigits: 1 })}k paid</span>
                  {' · '}
                  <span>${cashFlowSummary.projectedOutflowsK.toLocaleString(undefined, { maximumFractionDigits: 1 })}k projected</span>
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 ${
                    cashFlowSummary.netCashFlowK >= 0 ? 'text-indigo-700' : 'text-rose-700'
                  }`}>
                    {cashFlowSummary.netCashFlowK >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                    Net Projected Cash Flow
                  </span>
                </div>
                <div className={`text-3xl font-black tabular-nums mt-1 ${
                  cashFlowSummary.netCashFlowK >= 0 ? 'text-indigo-950' : 'text-rose-950'
                }`}>
                  {cashFlowSummary.netCashFlowK >= 0 ? '+' : '-'}${Math.abs(cashFlowSummary.netCashFlowK).toLocaleString(undefined, { maximumFractionDigits: 1 })}k
                </div>
                <p className="text-xs text-slate-500 font-medium tabular-nums mt-1.5">
                  Paid net position:{' '}
                  <span className={`font-semibold ${cashFlowSummary.netActualCashK >= 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                    {cashFlowSummary.netActualCashK >= 0 ? '+' : '-'}${Math.abs(cashFlowSummary.netActualCashK).toLocaleString(undefined, { maximumFractionDigits: 1 })}k
                  </span>
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                    <DollarSign size={14} className="text-slate-400" /> Peak Capital Exposure
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                    {cashFlowSummary.transactionCount} items
                  </span>
                </div>
                <div className="text-3xl font-black text-slate-900 tabular-nums mt-1">
                  ${cashFlowSummary.peakCapitalK.toLocaleString(undefined, { maximumFractionDigits: 1 })}k
                </div>
                <p className="text-xs text-slate-500 font-medium tabular-nums mt-1.5">
                  <span className="text-emerald-700 font-semibold">{cashFlowSummary.paidCount} paid</span>
                  {' · '}
                  <span className="text-amber-700 font-semibold">{cashFlowSummary.projectedCount} projected</span>
                </p>
              </div>
            </div>

            {/* Unified Cash Flow Schedule Data Table */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                <div className="flex items-center gap-2.5">
                  <Banknote className="text-indigo-600 shrink-0" size={18} />
                  <div>
                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                      Unified Cash Flow Ledger
                    </h3>
                    <p className="text-xs text-slate-500">
                      All scheduled inflows and outflows across deposits, settlement, soft/holding/build costs, sales, and progressive entries
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 font-medium tabular-nums">
                    {cashFlowTransactions.length} {cashFlowTransactions.length === 1 ? 'transaction' : 'transactions'}
                  </span>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileSpreadsheet size={13} />
                    <span>Download Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCSV}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download size={13} />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Project</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Flow</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-center">GST</th>
                      <th className="py-3 px-4 text-right">Amount ($K)</th>
                      <th className="py-3 px-4 text-right">Amount ($)</th>
                      <th className="py-3 px-4 text-right">Net Flow ($)</th>
                      <th className="py-3 px-4 text-right">Cumulative ($)</th>
                      <th className="py-3 px-4 text-center">Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cashFlowTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="p-12 text-center text-slate-500 text-sm">
                          No cash flow entries match the selected filters. Add projected incomes or expenses in Project Settings to populate this ledger.
                        </td>
                      </tr>
                    ) : (() => {
                      let runningBal = 0;
                      return cashFlowTransactions.map((tx) => {
                        const netAmount = tx.type === 'inflow' ? tx.amount : -tx.amount;
                        runningBal += netAmount;

                        return (
                          <tr
                            key={tx.id}
                            className="border-b border-slate-100 hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="py-3 px-4 text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                              {formatDateWithSettings(tx.date, settings.dateFormat)}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-900 text-sm">{tx.projectName}</div>
                              <div className="text-[11px] text-slate-400">
                                {[tx.projectDisplayId, tx.company].filter(Boolean).join(' · ')}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-800 text-sm flex items-center gap-1.5">
                                {tx.milestoneKey === 'buildCost' && <Hammer size={13} className="text-amber-600 shrink-0" />}
                                {tx.recurringFrequency && <Repeat size={12} className="text-indigo-500 shrink-0" />}
                                <span>{tx.item}</span>
                              </div>
                              {(tx.recurringFrequency || (tx.description && tx.description !== tx.item)) && (
                                <div className="text-[11px] text-slate-500 truncate max-w-xs">
                                  {[
                                    tx.recurringFrequency ? `Recurring · ${getRecurringFrequencyLabel(tx.recurringFrequency)}` : null,
                                    tx.description && tx.description !== tx.item ? tx.description : null
                                  ].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                              {tx.category || tx.item}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1 text-xs font-bold ${
                                tx.type === 'inflow' ? 'text-emerald-700' : 'text-rose-700'
                              }`}>
                                {tx.type === 'inflow' ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                                {tx.type === 'inflow' ? 'Income' : 'Expense'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                type="button"
                                onClick={() => handleToggleItemStatus(tx)}
                                title="Click to toggle between Paid and Projected"
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap cursor-pointer ${
                                  tx.status === 'paid'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                }`}
                              >
                                {tx.status === 'paid' ? (
                                  <CheckCircle2 size={11} className="text-emerald-700" />
                                ) : (
                                  <Clock size={11} className="text-amber-600" />
                                )}
                                <span>{tx.status === 'paid' ? 'Paid' : 'Projected'}</span>
                              </button>
                            </td>
                            <td className="py-3 px-4 text-center text-xs font-semibold text-slate-600">
                              {tx.gstType || 'INC'}
                            </td>
                            <td className="py-3 px-4 text-right text-sm font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              ${tx.amountK.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 1 })}k
                            </td>
                            <td className="py-3 px-4 text-right text-sm font-medium text-slate-700 tabular-nums whitespace-nowrap">
                              ${tx.amount.toLocaleString()}
                            </td>
                            <td className={`py-3 px-4 text-right text-sm font-bold tabular-nums whitespace-nowrap ${
                              tx.type === 'inflow' ? 'text-emerald-700' : 'text-rose-700'
                            }`}>
                              {tx.type === 'inflow' ? '+' : '-'}${tx.amount.toLocaleString()}
                            </td>
                            <td className={`py-3 px-4 text-right text-sm font-bold tabular-nums whitespace-nowrap ${
                              runningBal >= 0 ? 'text-emerald-700' : 'text-slate-900'
                            }`}>
                              {runningBal >= 0 ? '+' : '-'}${Math.abs(runningBal).toLocaleString()}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {tx.link ? (
                                <a
                                  href={tx.link.startsWith('http') ? tx.link : `https://${tx.link}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center justify-center p-1.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded-lg transition-colors"
                                  title="Open Document / Link"
                                >
                                  <ExternalLink size={14} />
                                </a>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Project-by-Project Unified Financial Overview */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Layers size={18} className="text-indigo-600" />
                  Project Financial Overview
                </h3>
                <span className="text-xs text-slate-500 font-medium">
                  {displayedProjects.length} {displayedProjects.length === 1 ? 'Project' : 'Active Projects'}
                  {filterProject !== 'ALL' && ' · Filtered'}
                </span>
              </div>

              {displayedProjects.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500 text-sm">
                  No projects found matching the selected filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {displayedProjects.map(project => {
                    const summary = getProjectFinancialSummary(project);
                    const isExpanded = !!expandedProjects[project.id];
                    const hasItems = summary.incomeCount > 0 || summary.expenseCount > 0;
                    const paidExpensePct = summary.totalExpenses > 0
                      ? Math.min(100, Math.round((summary.paidExpenses / summary.totalExpenses) * 100))
                      : 0;

                    const activeCategories = [
                      { label: 'Deposits', amount: summary.categoryTotals.deposits },
                      { label: 'Settlement', amount: summary.categoryTotals.settlement },
                      { label: 'Soft Costs', amount: summary.categoryTotals.softCosts },
                      { label: 'Holding Costs', amount: summary.categoryTotals.holdingCosts },
                      { label: 'Build & Construction', amount: summary.categoryTotals.buildCosts },
                      { label: 'Other Expenses', amount: summary.categoryTotals.otherExpenses }
                    ].filter(c => c.amount > 0);

                    return (
                      <div
                        key={project.id}
                        className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-slate-300 transition-colors space-y-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-slate-400">
                              {[project.displayId, project.type, project.company].filter(Boolean).join(' · ')}
                            </div>
                            <h4 className="text-base font-black text-slate-900 truncate mt-0.5">{project.name}</h4>
                          </div>
                          {onEditProject && (
                            <button
                              type="button"
                              onClick={() => onEditProject(project)}
                              className="px-3 py-1.5 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Banknote size={14} />
                              <span>Edit Financials</span>
                            </button>
                          )}
                        </div>

                        {/* Unified 3-Metric Summary */}
                        <div className="grid grid-cols-3 gap-3 pt-1">
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Income</span>
                            <span className="text-base font-black text-emerald-700 tabular-nums block mt-0.5">
                              {formatCompactK(summary.totalIncome)}
                            </span>
                            <span className="text-[10px] text-slate-500 tabular-nums">
                              {formatCompactK(summary.paidIncome)} paid
                            </span>
                          </div>

                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Expenses</span>
                            <span className="text-base font-black text-rose-700 tabular-nums block mt-0.5">
                              {formatCompactK(summary.totalExpenses)}
                            </span>
                            <span className="text-[10px] text-slate-500 tabular-nums">
                              {formatCompactK(summary.paidExpenses)} paid ({paidExpensePct}%)
                            </span>
                          </div>

                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                            <span className="text-[10px] font-bold text-slate-400 uppercase block">Net Projected</span>
                            <span className={`text-base font-black tabular-nums block mt-0.5 ${
                              summary.netProjected >= 0 ? 'text-indigo-700' : 'text-rose-700'
                            }`}>
                              {summary.netProjected >= 0 ? '+' : ''}{formatCompactK(summary.netProjected)}
                            </span>
                            <span className="text-[10px] text-slate-500 tabular-nums">
                              {summary.totalIncome > 0 ? `${summary.marginPct}% margin` : 'No income yet'}
                            </span>
                          </div>
                        </div>

                        {/* Dynamic Expense Category Rollup */}
                        {activeCategories.length > 0 && (
                          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs pt-2 border-t border-slate-100">
                            {activeCategories.map(cat => (
                              <div key={cat.label} className="flex items-center gap-1.5 tabular-nums">
                                <span className="text-slate-500">{cat.label}:</span>
                                <span className="font-bold text-slate-900">{formatCompactK(cat.amount)}</span>
                              </div>
                            ))}
                            {project.builderName && (
                              <div className="flex items-center gap-1.5">
                                <span className="text-slate-500">Builder:</span>
                                <span className="font-bold text-slate-900">{project.builderName}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Expandable Unified Line Items Breakdown */}
                        {hasItems ? (
                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => setExpandedProjects(prev => ({ ...prev, [project.id]: !prev[project.id] }))}
                              className="w-full py-2 px-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 flex items-center justify-between transition-colors cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5">
                                <Banknote size={13} className="text-indigo-600" />
                                <span>
                                  View Line Items ({summary.incomeCount} income · {summary.expenseCount} expenses)
                                </span>
                              </span>
                              {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>

                            {isExpanded && (
                              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-2.5 text-xs">
                                {(project.incomes || []).length > 0 && (
                                  <div className="space-y-1.5">
                                    <span className="text-[10px] font-black text-emerald-700 uppercase tracking-wider block">
                                      Income
                                    </span>
                                    {(project.incomes || []).map((inc, i) => (
                                      <div key={inc.id || i} className="bg-white px-2.5 py-2 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <ArrowDownLeft size={13} className="text-emerald-600 shrink-0" />
                                          <div className="truncate">
                                            <span className="font-bold text-slate-800">{inc.category}</span>
                                            {inc.description && <span className="text-slate-500"> · {inc.description}</span>}
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                                          <span className="text-slate-400 text-[11px]">
                                            {inc.date ? formatDateWithSettings(inc.date, settings.dateFormat) : ''}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => handleToggleItemStatus({ id: inc.id, projectId: project.id, status: inc.status })}
                                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                                              inc.status === 'paid'
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                            }`}
                                          >
                                            {inc.status === 'paid' ? 'Paid' : 'Projected'}
                                          </button>
                                          <span className="text-[10px] font-semibold text-slate-500">{inc.gstType || 'INC'}</span>
                                          <span className="font-black text-emerald-700">${Number(inc.amount).toLocaleString()}</span>
                                          {inc.link && (
                                            <a
                                              href={inc.link.startsWith('http') ? inc.link : `https://${inc.link}`}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="text-indigo-600 hover:text-indigo-800"
                                              title="Open link"
                                            >
                                              <ExternalLink size={12} />
                                            </a>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {(project.expenses || []).length > 0 && (
                                  <div className="space-y-1.5">
                                    <span className="text-[10px] font-black text-rose-700 uppercase tracking-wider block">
                                      Expenses
                                    </span>
                                    {(project.expenses || []).map((exp, i) => (
                                      <div key={exp.id || i} className="bg-white px-2.5 py-2 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <ArrowUpRight size={13} className="text-rose-600 shrink-0" />
                                          <div className="truncate">
                                            <span className="font-bold text-slate-800">{exp.category}</span>
                                            {exp.description && <span className="text-slate-500"> · {exp.description}</span>}
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                                          <span className="text-slate-400 text-[11px]">
                                            {exp.date ? formatDateWithSettings(exp.date, settings.dateFormat) : ''}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => handleToggleItemStatus({ id: exp.id, projectId: project.id, status: exp.status })}
                                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                                              exp.status === 'paid'
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                            }`}
                                          >
                                            {exp.status === 'paid' ? 'Paid' : 'Projected'}
                                          </button>
                                          <span className="text-[10px] font-semibold text-slate-500">{exp.gstType || 'INC'}</span>
                                          <span className="font-black text-rose-700">${Number(exp.amount).toLocaleString()}</span>
                                          {exp.link && (
                                            <a
                                              href={exp.link.startsWith('http') ? exp.link : `https://${exp.link}`}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="text-indigo-600 hover:text-indigo-800"
                                              title="Open link"
                                            >
                                              <ExternalLink size={12} />
                                            </a>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-400 pt-1">
                            No cash flow entries configured yet for this project.
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

