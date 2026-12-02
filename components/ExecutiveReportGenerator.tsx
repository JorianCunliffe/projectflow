import React, { useState, useMemo } from 'react';
import { Project, AppSettings, Subtask, Milestone, ActivityLog } from '../types';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Clock,
  Activity,
  Target,
  Download,
  Printer,
  ChevronDown,
  ChevronUp,
  User,
  Layers,
  Sparkles,
  ShieldAlert,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Filter,
  CheckSquare,
  Search,
  ExternalLink,
  Flame,
  X,
  FileSpreadsheet
} from 'lucide-react';
import { geminiService } from '../services/geminiService';
import { getStatusBorderColor } from '../constants';

interface ExecutiveReportGeneratorProps {
  projects: Project[];
  settings: AppSettings;
  activityLogs: ActivityLog[];
  onTaskClick?: (projectId: string, taskId: string) => void;
  onEditProject?: (project: Project) => void;
  formatDate: (date: Date | number | undefined) => string;
}

// Visual Dial / Speedometer Gauge Component
export const ExecutiveTrackGauge: React.FC<{
  score: number; // 0 to 100
  label?: string;
  size?: 'normal' | 'compact' | 'mini';
  subLabel?: string;
}> = ({ score, label, size = 'normal', subLabel }) => {
  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));

  // Determine track status category
  const statusConfig = useMemo(() => {
    if (clampedScore >= 80) {
      return {
        text: 'ON TRACK',
        color: '#10b981', // emerald-500
        textColor: 'text-emerald-700',
        bgColor: 'bg-emerald-50',
        borderColor: 'border-emerald-200'
      };
    }
    if (clampedScore >= 60) {
      return {
        text: 'AT RISK',
        color: '#f59e0b', // amber-500
        textColor: 'text-amber-700',
        bgColor: 'bg-amber-50',
        borderColor: 'border-amber-200'
      };
    }
    return {
      text: 'OFF TRACK',
      color: '#f43f5e', // rose-500
      textColor: 'text-rose-700',
      bgColor: 'bg-rose-50',
      borderColor: 'border-rose-200'
    };
  }, [clampedScore]);

  // Semicircle geometry (180 degrees)
  // Scale spans from 0% (Left, 9 o'clock) to 50% (Top, 12 o'clock) to 100% (Right, 3 o'clock).
  // With unrotated needle pointing West (Left at 0%), positive clockwise rotation maps:
  // 0% -> 0 deg, 50% -> 90 deg (Up), 100% -> 180 deg (Right).
  const rotationAngle = (clampedScore / 100) * 180;

  // Exact coordinates on the track arc (angle in radians from Right [0] to Left [PI]):
  const radFromRight = ((100 - clampedScore) / 100) * Math.PI;

  // Normal dial arc coordinates (R = 100, cx = 120, cy = 120)
  const normalArcX = 120 + 100 * Math.cos(radFromRight);
  const normalArcY = 120 - 100 * Math.sin(radFromRight);

  // Compact dial arc coordinates (R = 65, cx = 80, cy = 80)
  const compactArcX = 80 + 65 * Math.cos(radFromRight);
  const compactArcY = 80 - 65 * Math.sin(radFromRight);

  if (size === 'mini') {
    return (
      <div className="flex items-center gap-1.5" title={`Health Score: ${clampedScore}/100 (${statusConfig.text})`}>
        <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: statusConfig.color }} />
        <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${statusConfig.bgColor} ${statusConfig.textColor} border ${statusConfig.borderColor}`}>
          {statusConfig.text} ({clampedScore}%)
        </span>
      </div>
    );
  }

  if (size === 'compact') {
    return (
      <div className="flex flex-col items-center">
        <svg viewBox="0 0 160 90" className="w-28 h-16 overflow-visible">
          <defs>
            <linearGradient id="compactTrackGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f43f5e" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="85%" stopColor="#10b981" />
            </linearGradient>
          </defs>
          {/* Background Arc */}
          <path
            d="M 15 80 A 65 65 0 0 1 145 80"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="12"
            strokeLinecap="round"
          />
          {/* Colored Arc */}
          <path
            d="M 15 80 A 65 65 0 0 1 145 80"
            fill="none"
            stroke="url(#compactTrackGrad)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          {/* Needle */}
          <g transform={`rotate(${rotationAngle} 80 80)`}>
            <line x1="80" y1="80" x2="25" y2="80" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="80" cy="80" r="4.5" fill="#0f172a" stroke="#ffffff" strokeWidth="1.5" />
          </g>
          {/* Active Target Indicator Bead on Track */}
          <circle
            cx={compactArcX}
            cy={compactArcY}
            r="5"
            fill="#ffffff"
            stroke="#0f172a"
            strokeWidth="2"
          />
          <circle
            cx={compactArcX}
            cy={compactArcY}
            r="2.5"
            fill={statusConfig.color}
          />
        </svg>
        <span className={`text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-md -mt-2 ${statusConfig.bgColor} ${statusConfig.textColor} border ${statusConfig.borderColor}`}>
          {statusConfig.text} · {clampedScore}%
        </span>
      </div>
    );
  }

  // Full Normal Size Dial
  return (
    <div className="flex flex-col items-center p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
      <div className="relative">
        <svg viewBox="0 0 240 135" className="w-56 h-32 overflow-visible">
          <defs>
            <linearGradient id="mainGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f43f5e" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="80%" stopColor="#10b981" />
            </linearGradient>
          </defs>

          {/* Background track */}
          <path
            d="M 20 120 A 100 100 0 0 1 220 120"
            fill="none"
            stroke="#f1f5f9"
            strokeWidth="20"
            strokeLinecap="round"
          />

          {/* Semicircle Gradient Colored Track */}
          <path
            d="M 20 120 A 100 100 0 0 1 220 120"
            fill="none"
            stroke="url(#mainGaugeGrad)"
            strokeWidth="18"
            strokeLinecap="round"
          />

          {/* Gauge Ticks */}
          <line x1="20" y1="120" x2="30" y2="120" stroke="#94a3b8" strokeWidth="2" />
          <line x1="120" y1="20" x2="120" y2="30" stroke="#94a3b8" strokeWidth="2" />
          <line x1="220" y1="120" x2="210" y2="120" stroke="#94a3b8" strokeWidth="2" />

          {/* Tick Labels */}
          <text x="18" y="132" fill="#64748b" fontSize="9" fontWeight="700" textAnchor="middle">0%</text>
          <text x="120" y="14" fill="#64748b" fontSize="9" fontWeight="700" textAnchor="middle">50%</text>
          <text x="222" y="132" fill="#64748b" fontSize="9" fontWeight="700" textAnchor="middle">100%</text>

          {/* Needle Pointer */}
          <g transform={`rotate(${rotationAngle} 120 120)`}>
            <polygon points="120,116 34,120 120,124" fill="#0f172a" />
            <circle cx="120" cy="120" r="7" fill="#0f172a" stroke="#ffffff" strokeWidth="2" />
            <circle cx="120" cy="120" r="2.5" fill="#f8fafc" />
          </g>

          {/* Active Target Indicator Bead on Arc */}
          <circle
            cx={normalArcX}
            cy={normalArcY}
            r="7.5"
            fill="#ffffff"
            stroke="#0f172a"
            strokeWidth="2.5"
            className="filter drop-shadow-sm"
          />
          <circle
            cx={normalArcX}
            cy={normalArcY}
            r="3.5"
            fill={statusConfig.color}
          />
        </svg>

        {/* Center Readout */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 flex flex-col items-center text-center pointer-events-none">
          <div className="text-3xl font-black text-slate-900 tabular-nums tracking-tight">
            {clampedScore}<span className="text-base text-slate-400 font-bold">%</span>
          </div>
          <span className={`text-[11px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full border shadow-xs ${statusConfig.bgColor} ${statusConfig.textColor} ${statusConfig.borderColor}`}>
            {statusConfig.text}
          </span>
        </div>
      </div>

      {label && (
        <div className="mt-2 text-center">
          <h4 className="text-xs font-bold text-slate-700">{label}</h4>
          {subLabel && <p className="text-[10px] text-slate-400">{subLabel}</p>}
        </div>
      )}
    </div>
  );
};

export const ExecutiveReportGenerator: React.FC<ExecutiveReportGeneratorProps> = ({
  projects,
  settings: _settings,
  activityLogs,
  onTaskClick,
  onEditProject: _onEditProject,
  formatDate
}) => {
  // Active non-archived projects
  const activeProjects = useMemo(() => projects.filter(p => !p.isArchived), [projects]);

  // Multi-select Project Range
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>(() => 
    activeProjects.map(p => p.id)
  );
  const [isProjectDropdownOpen, setIsProjectDropdownOpen] = useState(false);
  const [projectSearch, setProjectSearch] = useState('');

  // Date Range Controls
  const [datePreset, setDatePreset] = useState<'7d' | '14d' | '30d' | 'month' | 'quarter' | 'ytd' | 'all' | 'custom'>('14d');
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 14);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState<string>(() => {
    return new Date().toISOString().split('T')[0];
  });

  // AI Narrative state
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiExecutiveBrief, setAiExecutiveBrief] = useState<{
    headline?: string;
    narrative?: string;
    strategicTakeaways?: string[];
    recommendedActions?: string[];
  } | null>(null);

  // Quick Date Preset handler
  const handleApplyPreset = (preset: '7d' | '14d' | '30d' | 'month' | 'quarter' | 'ytd' | 'all') => {
    setDatePreset(preset);
    const now = new Date();
    const endStr = now.toISOString().split('T')[0];
    let start = new Date();

    if (preset === '7d') {
      start.setDate(now.getDate() - 7);
    } else if (preset === '14d') {
      start.setDate(now.getDate() - 14);
    } else if (preset === '30d') {
      start.setDate(now.getDate() - 30);
    } else if (preset === 'month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (preset === 'quarter') {
      start.setDate(now.getDate() - 90);
    } else if (preset === 'ytd') {
      start = new Date(now.getFullYear(), 0, 1);
    } else if (preset === 'all') {
      start = new Date(2020, 0, 1);
    }

    setStartDate(start.toISOString().split('T')[0]);
    setEndDate(endStr);
  };

  // Projects filtered by multi-select
  const scopedProjects = useMemo(() => {
    return activeProjects.filter(p => selectedProjectIds.includes(p.id));
  }, [activeProjects, selectedProjectIds]);

  // Timestamps for date filtering
  const startMs = useMemo(() => startDate ? new Date(startDate).setHours(0, 0, 0, 0) : 0, [startDate]);
  const endMs = useMemo(() => endDate ? new Date(endDate).setHours(23, 59, 59, 999) : Infinity, [endDate]);

  // ------------------------------------------------------------------------
  // QUANTITATIVE COMPUTATION ENGINE (McKinsey Style Performance Synthesis)
  // ------------------------------------------------------------------------
  const reportData = useMemo(() => {
    const now = Date.now();

    let totalTasksCount = 0;
    let completedTasksInPeriod = 0;
    let totalCompletedTasks = 0;
    let totalOverdueOrSlipped = 0;
    let totalHeldTasks = 0;
    let totalEstimatedHours = 0;
    let totalLoggedHours = 0;
    let datesMetCount = 0;
    let datesSlippedCount = 0;

    // Detailed collections
    const datesMetList: {
      task: Subtask;
      milestone: Milestone;
      project: Project;
      completedDate: number;
    }[] = [];

    const datesSlippedList: {
      task: Subtask;
      milestone: Milestone;
      project: Project;
      daysLate: number;
      reason?: string;
    }[] = [];

    const heldBlockersList: {
      task: Subtask;
      milestone: Milestone;
      project: Project;
      owner?: string;
      question?: string;
    }[] = [];

    // Contributor Velocity aggregation
    type ContributorStats = {
      name: string;
      role?: string;
      completed: number;
      inProgress: number;
      slipped: number;
      loggedHours: number;
      estimatedHours: number;
      onTimeRate: number;
    };
    const contributorsMap: Record<string, ContributorStats> = {};

    const getOrCreateContributor = (name: string, role?: string) => {
      if (!contributorsMap[name]) {
        contributorsMap[name] = {
          name,
          role: role || 'Team Member',
          completed: 0,
          inProgress: 0,
          slipped: 0,
          loggedHours: 0,
          estimatedHours: 0,
          onTimeRate: 100
        };
      }
      return contributorsMap[name];
    };

    // Project-specific TL;DR and performance summaries
    const projectSummaries = scopedProjects.map(project => {
      let pTasks = 0;
      let pCompletedTotal = 0;
      let pCompletedInPeriod = 0;
      let pSlippedInPeriod = 0;
      let pHeld = 0;
      let pLoggedHours = 0;
      let pEstHours = 0;
      let pDatesMet = 0;

      // Track upcoming milestone
      let upcomingMilestone: { milestone: Milestone; targetDate: number; daysRemaining: number } | null = null;

      project.milestones.forEach(m => {
        const subtasks = m.subtasks || [];
        pTasks += subtasks.length;

        // Check if milestone has a target deadline
        const taskDueDates = subtasks.map(s => s.dueDate).filter((d): d is number => !!d && d > 0);
        const milestoneEffectiveDueDate = m.completedAt || (taskDueDates.length > 0 ? Math.max(...taskDueDates) : null);

        if (milestoneEffectiveDueDate && !m.completedAt) {
          const daysRemaining = Math.round((milestoneEffectiveDueDate - now) / (1000 * 60 * 60 * 24));
          if (!upcomingMilestone || milestoneEffectiveDueDate < upcomingMilestone.targetDate) {
            upcomingMilestone = { milestone: m, targetDate: milestoneEffectiveDueDate, daysRemaining };
          }
        }

        subtasks.forEach(task => {
          totalTasksCount++;
          const taskEst = task.estimatedTime || 0;
          const taskActual = task.actualTime || task.todayLoggedHours || 0;
          pEstHours += taskEst;
          pLoggedHours += taskActual;
          totalEstimatedHours += taskEst;
          totalLoggedHours += taskActual;

          const person = task.assignedTo || 'Unassigned';
          const contrib = getOrCreateContributor(person, task.role);
          contrib.estimatedHours += taskEst;
          contrib.loggedHours += taskActual;

          if (task.status === 'Complete') {
            pCompletedTotal++;
            totalCompletedTasks++;
            const compTime = task.completedAt || now;

            // Checked if completed inside this reporting period
            if (compTime >= startMs && compTime <= endMs) {
              pCompletedInPeriod++;
              completedTasksInPeriod++;
              contrib.completed++;

              // Check if completed on time
              if (task.dueDate && compTime <= task.dueDate + 86400000) {
                pDatesMet++;
                datesMetCount++;
                datesMetList.push({ task, milestone: m, project, completedDate: compTime });
              } else if (task.dueDate && compTime > task.dueDate + 86400000) {
                // Completed late
                const daysLate = Math.max(1, Math.round((compTime - task.dueDate) / (1000 * 60 * 60 * 24)));
                pSlippedInPeriod++;
                datesSlippedCount++;
                contrib.slipped++;
                datesSlippedList.push({ task, milestone: m, project, daysLate, reason: 'Completed after scheduled deadline' });
              } else {
                pDatesMet++;
                datesMetCount++;
                datesMetList.push({ task, milestone: m, project, completedDate: compTime });
              }
            }
          } else {
            // Task is open / in progress / held
            contrib.inProgress++;

            if (task.status === 'Held') {
              pHeld++;
              totalHeldTasks++;
              heldBlockersList.push({
                task,
                milestone: m,
                project,
                owner: task.holdOwner,
                question: task.holdQuestion
              });
            }

            // Check if task is currently overdue / slipped within or up to this period
            if (task.dueDate && task.dueDate <= endMs && task.dueDate < now) {
              const daysLate = Math.max(1, Math.round((now - task.dueDate) / (1000 * 60 * 60 * 24)));
              pSlippedInPeriod++;
              totalOverdueOrSlipped++;
              datesSlippedCount++;
              contrib.slipped++;
              datesSlippedList.push({
                task,
                milestone: m,
                project,
                daysLate,
                reason: task.status === 'Held' ? `Blocked: ${task.holdQuestion || 'On hold'}` : 'Past scheduled deadline'
              });
            }
          }
        });
      });

      // Calculate project specific health score (0 to 100)
      let pHealthScore = 100;
      if (pTasks > 0) {
        const slipRate = pSlippedInPeriod / Math.max(1, pTasks);
        const holdRate = pHeld / Math.max(1, pTasks);
        pHealthScore -= Math.round(slipRate * 45);
        pHealthScore -= Math.round(holdRate * 35);
        if (pCompletedInPeriod > 0) {
          pHealthScore += Math.min(10, pCompletedInPeriod * 2);
        }
      }
      pHealthScore = Math.max(15, Math.min(100, pHealthScore));

      // Dynamic Project TL;DR Formulation
      const completionPct = pTasks > 0 ? Math.round((pCompletedTotal / pTasks) * 100) : 0;
      let tldrText = '';

      if (pHealthScore >= 80) {
        tldrText = `${project.name} is tracking strongly at ${completionPct}% total completion. Delivered ${pCompletedInPeriod} tasks during this reporting window with zero critical schedule friction. Next milestone checkpoint is ${upcomingMilestone ? `"${upcomingMilestone.milestone.name}" (${upcomingMilestone.daysRemaining >= 0 ? `due in ${upcomingMilestone.daysRemaining} days` : `${Math.abs(upcomingMilestone.daysRemaining)} days overdue`})` : 'fully on schedule'}.`;
      } else if (pHealthScore >= 60) {
        tldrText = `${project.name} requires executive monitoring (${completionPct}% complete). Experiencing delivery friction with ${pSlippedInPeriod} slipped dates and ${pHeld} held deliverables. Immediate operational priority is clearing blocker dependencies on "${upcomingMilestone?.milestone.name || 'active milestones'}".`;
      } else {
        tldrText = `${project.name} is off-track and requires immediate leadership intervention. ${pSlippedInPeriod} deliverables have breached scheduled deadlines, and ${pHeld} critical workstreams are currently held. Escalation required to re-baseline delivery timelines and reassign blockers.`;
      }

      return {
        project,
        totalTasks: pTasks,
        completedTotal: pCompletedTotal,
        completionPct,
        completedInPeriod: pCompletedInPeriod,
        slippedInPeriod: pSlippedInPeriod,
        heldCount: pHeld,
        loggedHours: pLoggedHours,
        estHours: pEstHours,
        datesMetCount: pDatesMet,
        healthScore: pHealthScore,
        tldrText,
        upcomingMilestone
      };
    });

    // Calculate Portfolio-Wide On-Track Score
    let overallHealthScore = 100;
    if (projectSummaries.length > 0) {
      const avgProjectScore = projectSummaries.reduce((acc, p) => acc + p.healthScore, 0) / projectSummaries.length;
      overallHealthScore = Math.round(avgProjectScore);
    }

    // Schedule Integrity Rate: dates met vs (dates met + dates slipped)
    const totalAssessedDates = datesMetCount + datesSlippedCount;
    const scheduleIntegrityRate = totalAssessedDates > 0 ? Math.round((datesMetCount / totalAssessedDates) * 100) : 100;

    // Delivery Throughput Velocity
    const velocityScore = Math.min(100, Math.round((completedTasksInPeriod / Math.max(1, totalTasksCount)) * 100 * 2));

    // Blocker Density
    const unblockedRate = totalTasksCount > 0 ? Math.max(0, 100 - Math.round((totalHeldTasks / totalTasksCount) * 100)) : 100;

    // Compute on-time rate for each contributor
    const contributorsList = Object.values(contributorsMap).map(c => {
      const total = c.completed + c.slipped;
      const onTimeRate = total > 0 ? Math.round(((total - c.slipped) / total) * 100) : 100;
      return { ...c, onTimeRate: Math.max(0, onTimeRate) };
    }).sort((a, b) => b.completed - a.completed);

    // Dynamic Overall Executive Synthesis Headline & Narrative
    let defaultHeadline = '';
    let defaultNarrative = '';

    if (overallHealthScore >= 80) {
      defaultHeadline = `Portfolio Execution Confirmed At ${overallHealthScore}% Health Across ${scopedProjects.length} Projects`;
      defaultNarrative = `During the period ${formatDate(startMs)} to ${formatDate(endMs)}, the organization maintained high operational velocity, delivering ${completedTasksInPeriod} tasks and checkpoints. Schedule integrity is holding steady at ${scheduleIntegrityRate}%, with ${datesMetCount} target dates achieved on time. Minor slippage (${datesSlippedCount} items) is contained within contingency buffers and does not threaten primary milestone objectives.`;
    } else if (overallHealthScore >= 60) {
      defaultHeadline = `Delivery Tempo Moderate At ${overallHealthScore}% Health: ${totalOverdueOrSlipped} Deliverables At Risk`;
      defaultNarrative = `Cross-project review indicates moderate friction across ${scopedProjects.length} active initiatives. While ${completedTasksInPeriod} deliverables were finalized, ${datesSlippedCount} dates slipped past scheduled commitments and ${totalHeldTasks} tasks remain held on dependency questions. Project leads should unblock held deliverables and adjust resource bandwidth on critical path milestones.`;
    } else {
      defaultHeadline = `Critical Delivery Variance: Immediate Portfolio Intervention Recommended (${overallHealthScore}% Health)`;
      defaultNarrative = `Portfolio health has dropped below executive thresholds to ${overallHealthScore}%. High concentration of slipping deliverables (${datesSlippedCount}) and blocked workflows (${totalHeldTasks} held tasks) threatens delivery milestones. Executive action is required to re-allocate engineering capacity, resolve open hold questions, and re-baseline delivery targets.`;
    }

    const defaultTakeaways = [
      `**Throughput Velocity:** ${completedTasksInPeriod} tasks completed across ${scopedProjects.length} selected projects during this reporting window (${totalLoggedHours.toFixed(1)} hours logged).`,
      `**Schedule Integrity:** ${scheduleIntegrityRate}% on-time completion rate (${datesMetCount} dates met vs ${datesSlippedCount} dates slipped or overdue).`,
      `**Critical Path Risk:** ${totalHeldTasks} deliverables currently flagged with active hold status or open dependency questions requiring ownership clearance.`
    ];

    const defaultActions = [
      `Resolve ${totalHeldTasks} held tasks by holding an immediate blocker clearing session with assigned owners.`,
      `Review and re-baseline ${datesSlippedCount} slipping deliverables to safeguard downstream milestone dependencies.`,
      `Optimize contributor bandwidth across key high-load team members to prevent delivery bottlenecks.`
    ];

    return {
      totalTasksCount,
      completedTasksInPeriod,
      totalCompletedTasks,
      totalOverdueOrSlipped,
      totalHeldTasks,
      totalEstimatedHours,
      totalLoggedHours,
      datesMetCount,
      datesSlippedCount,
      scheduleIntegrityRate,
      velocityScore,
      unblockedRate,
      overallHealthScore,
      projectSummaries,
      contributorsList,
      datesMetList,
      datesSlippedList,
      heldBlockersList,
      defaultHeadline,
      defaultNarrative,
      defaultTakeaways,
      defaultActions
    };
  }, [scopedProjects, startMs, endMs, formatDate]);

  // Trigger Gemini AI Executive Synthesis
  const handleGenerateAiNarrative = async () => {
    setIsGeneratingAi(true);
    try {
      const payload = {
        dateRange: `${startDate} to ${endDate}`,
        projectsCount: scopedProjects.length,
        projectNames: scopedProjects.map(p => p.name),
        overallHealthScore: reportData.overallHealthScore,
        completedTasksInPeriod: reportData.completedTasksInPeriod,
        datesMetCount: reportData.datesMetCount,
        datesSlippedCount: reportData.datesSlippedCount,
        heldCount: reportData.totalHeldTasks,
        scheduleIntegrityRate: `${reportData.scheduleIntegrityRate}%`,
        totalLoggedHours: reportData.totalLoggedHours,
        topBlockers: reportData.heldBlockersList.slice(0, 5).map(b => ({
          project: b.project.name,
          task: b.task.name,
          owner: b.owner,
          question: b.question
        })),
        projectBreakdowns: reportData.projectSummaries.map(ps => ({
          name: ps.project.name,
          healthScore: ps.healthScore,
          completed: ps.completedInPeriod,
          slipped: ps.slippedInPeriod,
          held: ps.heldCount
        }))
      };

      const result = await geminiService.generateExecutiveSummary(payload);
      if (result) {
        setAiExecutiveBrief(result);
      }
    } catch (err) {
      console.error('Failed to generate AI executive brief', err);
    } finally {
      setIsGeneratingAi(false);
    }
  };

  // Export Executive Report findings to CSV
  const handleExportCsv = () => {
    const lines: string[] = [];
    lines.push('PROJECTFLOW EXECUTIVE PORTFOLIO REPORT');
    lines.push(`Reporting Period,${startDate} to ${endDate}`);
    lines.push(`Overall Health Score,${reportData.overallHealthScore}%`);
    lines.push(`Schedule Integrity Rate,${reportData.scheduleIntegrityRate}%`);
    lines.push(`Tasks Completed in Period,${reportData.completedTasksInPeriod}`);
    lines.push(`Dates Slipped / Overdue,${reportData.datesSlippedCount}`);
    lines.push(`Held Deliverables,${reportData.totalHeldTasks}`);
    lines.push('');

    // Project Summaries
    lines.push('PROJECT PERFORMANCE TL;DR');
    lines.push('Project,Company,Health Score,Status,Completed in Period,Slipped Dates,Held Tasks,Completion %,TLDR');
    reportData.projectSummaries.forEach(ps => {
      const status = ps.healthScore >= 80 ? 'ON TRACK' : ps.healthScore >= 60 ? 'AT RISK' : 'OFF TRACK';
      lines.push(`"${ps.project.name}","${ps.project.company || ''}",${ps.healthScore}%,${status},${ps.completedInPeriod},${ps.slippedInPeriod},${ps.heldCount},${ps.completionPct}%,"${ps.tldrText.replace(/"/g, '""')}"`);
    });
    lines.push('');

    // Slipped Dates Register
    lines.push('SCHEDULE DELAYS & SLIPPED DELIVERABLES');
    lines.push('Project,Milestone,Task Name,Assignee,Days Late,Reason');
    reportData.datesSlippedList.forEach(s => {
      lines.push(`"${s.project.name}","${s.milestone.name}","${s.task.name}","${s.task.assignedTo || 'Unassigned'}",+${s.daysLate}d,"${(s.reason || '').replace(/"/g, '""')}"`);
    });
    lines.push('');

    // Contributor Velocity
    lines.push('CONTRIBUTOR VELOCITY & ALLOCATION');
    lines.push('Member,Role,Completed,In Progress,Slipped,Logged Hours,On-Time Rate');
    reportData.contributorsList.forEach(c => {
      lines.push(`"${c.name}","${c.role || ''}",${c.completed},${c.inProgress},${c.slipped},${c.loggedHours},${c.onTimeRate}%`);
    });

    const csvContent = lines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Executive_Report_${startDate}_to_${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Print Executive Brief
  const handlePrint = () => {
    window.print();
  };

  // Toggle Project selection
  const handleToggleProject = (id: string) => {
    setSelectedProjectIds(prev =>
      prev.includes(id) ? prev.filter(pId => pId !== id) : [...prev, id]
    );
  };

  const handleSelectAllProjects = () => {
    setSelectedProjectIds(activeProjects.map(p => p.id));
  };

  const handleClearAllProjects = () => {
    setSelectedProjectIds([]);
  };

  const filteredDropdownProjects = useMemo(() => {
    if (!projectSearch.trim()) return activeProjects;
    return activeProjects.filter(p => p.name.toLowerCase().includes(projectSearch.toLowerCase()));
  }, [activeProjects, projectSearch]);

  const activeHeadline = aiExecutiveBrief?.headline || reportData.defaultHeadline;
  const activeNarrative = aiExecutiveBrief?.narrative || reportData.defaultNarrative;
  const activeTakeaways = aiExecutiveBrief?.strategicTakeaways || reportData.defaultTakeaways;
  const activeActions = aiExecutiveBrief?.recommendedActions || reportData.defaultActions;

  return (
    <div className="space-y-6 pb-12 print:p-0 print:m-0 print:space-y-4">
      
      {/* ========================================================================= */}
      {/* 1. REPORT CONTROL PALETTE: MULTI-SELECT PROJECT & DATE RANGE FILTERS     */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                Executive Intelligence
              </span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-semibold text-slate-500">
                McKinsey-Style Performance Brief
              </span>
            </div>
            <h3 className="text-xl font-black text-slate-900 tracking-tight mt-1">
              Dynamic Executive Portfolio Generator
            </h3>
          </div>

          {/* Action buttons: Print & CSV & AI */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleGenerateAiNarrative}
              disabled={isGeneratingAi}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white rounded-xl text-xs font-black shadow-xs transition-all cursor-pointer disabled:opacity-50"
              title="Synthesize C-Suite executive briefing narrative with Gemini AI"
            >
              <Sparkles size={14} className={isGeneratingAi ? 'animate-spin' : ''} />
              <span>{isGeneratingAi ? 'Synthesizing...' : 'AI Executive Synthesis'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              title="Print or save as PDF"
            >
              <Printer size={14} />
              <span>Print Brief</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              title="Download full report dataset in CSV"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Filter Controls Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4 items-end">
          
          {/* Multi-Select Project Range Dropdown (5 Cols) */}
          <div className="md:col-span-5 relative">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center justify-between">
              <span>Project Scope (Multi-Select)</span>
              <span className="text-indigo-600 font-bold lowercase">
                {selectedProjectIds.length} of {activeProjects.length} selected
              </span>
            </label>

            <button
              type="button"
              onClick={() => setIsProjectDropdownOpen(!isProjectDropdownOpen)}
              className="w-full bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs font-bold text-slate-800 flex items-center justify-between transition-all cursor-pointer text-left shadow-xs"
            >
              <div className="flex items-center gap-2 truncate">
                <Layers size={14} className="text-indigo-600 shrink-0" />
                <span className="truncate">
                  {selectedProjectIds.length === activeProjects.length
                    ? 'All Active Projects'
                    : selectedProjectIds.length === 0
                      ? 'No Projects Selected'
                      : `${selectedProjectIds.length} Projects Selected`}
                </span>
              </div>
              <ChevronDown size={14} className={`text-slate-400 transition-transform ${isProjectDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {/* Dropdown Menu */}
            {isProjectDropdownOpen && (
              <div className="absolute left-0 top-full mt-2 w-full bg-white rounded-2xl shadow-xl border border-slate-200 p-3 z-50 animate-in fade-in slide-in-from-top-2">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 text-xs">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllProjects}
                      className="text-indigo-600 hover:text-indigo-800 font-black text-[11px]"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={handleClearAllProjects}
                      className="text-slate-400 hover:text-slate-600 font-bold text-[11px]"
                    >
                      Clear
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsProjectDropdownOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-600"
                  >
                    <X size={14} />
                  </button>
                </div>

                <div className="relative mb-2">
                  <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={projectSearch}
                    onChange={(e) => setProjectSearch(e.target.value)}
                    placeholder="Search projects..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-7 pr-3 py-1.5 text-xs outline-none"
                  />
                </div>

                <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                  {filteredDropdownProjects.map(p => {
                    const isChecked = selectedProjectIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl cursor-pointer transition-colors text-xs ${
                          isChecked ? 'bg-indigo-50/60 text-indigo-900 font-bold' : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleProject(p.id)}
                          className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5 cursor-pointer"
                        />
                        <span className="truncate flex-1">{p.name}</span>
                        <span className="text-[10px] text-slate-400 font-normal shrink-0">
                          {p.milestones.length} milestones
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Date Range Presets & Inputs (7 Cols) */}
          <div className="md:col-span-7 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1">
                <Calendar size={11} className="text-slate-400" />
                <span>Date Range:</span>
              </label>

              {/* Quick Preset Pills */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {(['7d', '14d', '30d', 'month', 'quarter', 'all'] as const).map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleApplyPreset(p)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black transition-all cursor-pointer uppercase ${
                      datePreset === p
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {p === '7d' ? '7D' : p === '14d' ? '14D' : p === '30d' ? '30D' : p === 'month' ? 'Month' : p === 'quarter' ? 'QTR' : 'All'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDatePreset('custom');
                }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:bg-white focus:ring-1 focus:ring-indigo-500"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDatePreset('custom');
                }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 outline-none focus:bg-white focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. EXECUTIVE HERO: SPEEDOMETER DIAL & DIAGNOSTIC KPI RIBBON              */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        
        {/* On-Track / Off-Track Speedometer Dial (4 Cols) */}
        <div className="lg:col-span-4 flex flex-col">
          <ExecutiveTrackGauge
            score={reportData.overallHealthScore}
            label="Portfolio Execution Index"
            subLabel={`${scopedProjects.length} active projects evaluated`}
          />
        </div>

        {/* 4 Quantitative Diagnostic Pillars (8 Cols) */}
        <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
          
          {/* Schedule Integrity */}
          <div className="flex flex-col justify-between p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                Schedule Integrity
              </div>
              <div className="text-2xl font-black text-slate-900 tabular-nums">
                {reportData.scheduleIntegrityRate}<span className="text-xs font-bold text-slate-400">%</span>
              </div>
            </div>
            <div className="mt-3">
              <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    reportData.scheduleIntegrityRate >= 80 ? 'bg-emerald-500' : reportData.scheduleIntegrityRate >= 60 ? 'bg-amber-500' : 'bg-rose-500'
                  }`}
                  style={{ width: `${reportData.scheduleIntegrityRate}%` }}
                />
              </div>
              <span className="text-[10px] text-slate-500 font-semibold mt-1 block">
                {reportData.datesMetCount} met · {reportData.datesSlippedCount} slipped
              </span>
            </div>
          </div>

          {/* Delivery Velocity */}
          <div className="flex flex-col justify-between p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                Period Throughput
              </div>
              <div className="text-2xl font-black text-slate-900 tabular-nums">
                {reportData.completedTasksInPeriod}
                <span className="text-xs font-normal text-slate-400 ml-1">tasks</span>
              </div>
            </div>
            <div className="mt-3">
              <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                <TrendingUp size={12} />
                <span>{reportData.totalCompletedTasks} lifetime</span>
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">
                of {reportData.totalTasksCount} total tasks
              </span>
            </div>
          </div>

          {/* Blocker & Hold Density */}
          <div className="flex flex-col justify-between p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                Active Blockers
              </div>
              <div className={`text-2xl font-black tabular-nums ${reportData.totalHeldTasks > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
                {reportData.totalHeldTasks}
                <span className="text-xs font-normal text-slate-400 ml-1">held</span>
              </div>
            </div>
            <div className="mt-3">
              <span className="text-[10px] font-bold text-slate-500 block">
                {reportData.unblockedRate}% unobstructed
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">
                {reportData.heldBlockersList.length} hold questions
              </span>
            </div>
          </div>

          {/* Resource Effort */}
          <div className="flex flex-col justify-between p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                Hours Invested
              </div>
              <div className="text-2xl font-black text-slate-900 tabular-nums">
                {reportData.totalLoggedHours.toFixed(1)}
                <span className="text-xs font-normal text-slate-400 ml-1">hrs</span>
              </div>
            </div>
            <div className="mt-3">
              <span className="text-[10px] text-slate-500 font-semibold block">
                Est: {reportData.totalEstimatedHours.toFixed(1)} hrs
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">
                {reportData.contributorsList.length} contributors
              </span>
            </div>
          </div>

        </div>

      </div>

      {/* ========================================================================= */}
      {/* 3. EXECUTIVE BRIEF: DYNAMIC NARRATIVE & STRATEGIC TAKEAWAYS              */}
      {/* ========================================================================= */}
      <div className="bg-slate-900 text-white rounded-3xl p-6 md:p-8 shadow-xl relative overflow-hidden border border-slate-800">
        
        {/* Subtle Decorative Background Lines */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-gradient-to-br from-indigo-500/10 to-transparent rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-5">
          
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <span className="text-[10px] font-black tracking-widest uppercase text-indigo-400">
                McKinsey Executive Overview
              </span>
              <h2 className="text-xl md:text-2xl font-black text-white tracking-tight mt-0.5">
                {activeHeadline}
              </h2>
            </div>
            <div className="text-xs font-mono text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700/60 self-start sm:self-auto shrink-0">
              {formatDate(startMs)} → {formatDate(endMs)}
            </div>
          </div>

          {/* Executive Narrative Paragraph */}
          <p className="text-sm md:text-base text-slate-200 leading-relaxed max-w-4xl font-normal">
            {activeNarrative}
          </p>

          {/* Strategic Takeaways & Recommended Interventions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3">
            
            {/* Takeaways */}
            <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4">
              <div className="text-[11px] font-black uppercase tracking-wider text-indigo-300 mb-2.5 flex items-center gap-1.5">
                <Target size={13} />
                <span>Executive Insights</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-300">
                {activeTakeaways.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0 mt-1.5" />
                    <span
                      dangerouslySetInnerHTML={{
                        __html: point.replace(/\*\*(.*?)\*\*/g, '<strong class="text-white font-bold">$1</strong>')
                      }}
                    />
                  </li>
                ))}
              </ul>
            </div>

            {/* Recommended Interventions */}
            <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4">
              <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 mb-2.5 flex items-center gap-1.5">
                <ShieldAlert size={13} />
                <span>Recommended Interventions</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-300">
                {activeActions.map((action, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 mt-1.5" />
                    <span>{action}</span>
                  </li>
                ))}
              </ul>
            </div>

          </div>

        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. PROJECT BY PROJECT TL;DR ACCORDION & HEALTH CARDS                     */}
      {/* ========================================================================= */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div>
            <h3 className="text-base font-black text-slate-900 tracking-tight">
              Project Performance & TL;DR Portfolio
            </h3>
            <p className="text-xs text-slate-400">
              Individual project health indicators, executive briefs, and critical path deadlines
            </p>
          </div>
          <span className="text-xs font-bold text-slate-400">
            {reportData.projectSummaries.length} projects analyzed
          </span>
        </div>

        <div className="space-y-3">
          {reportData.projectSummaries.map((ps) => (
            <div
              key={ps.project.id}
              className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 transition-all hover:border-slate-300"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-slate-100">
                
                {/* Project Title & Metadata */}
                <div className="flex items-start gap-3">
                  <div className="p-2.5 bg-slate-100 rounded-2xl text-indigo-600 shrink-0 mt-0.5">
                    <Layers size={20} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-black text-slate-900">
                        {ps.project.name}
                      </h4>
                      {ps.project.company && (
                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                          {ps.project.company}
                        </span>
                      )}
                      {ps.project.type && (
                        <span className="text-[10px] font-semibold text-slate-400">
                          · {ps.project.type}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
                      <span>{ps.totalTasks} tasks</span>
                      <span>·</span>
                      <span>{ps.completionPct}% completed</span>
                      <span>·</span>
                      <span>{ps.loggedHours.toFixed(1)} hrs logged</span>
                    </div>
                  </div>
                </div>

                {/* Health Status Dial / Pill */}
                <div className="flex items-center gap-3 shrink-0 self-start lg:self-auto">
                  <ExecutiveTrackGauge
                    score={ps.healthScore}
                    size="compact"
                  />
                </div>
              </div>

              {/* Dynamic Project TL;DR Statement */}
              <div className="pt-3 pb-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                  <Sparkles size={11} className="text-indigo-500" />
                  <span>Executive TL;DR</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed bg-slate-50/80 p-3 rounded-2xl border border-slate-100 font-medium">
                  {ps.tldrText}
                </p>
              </div>

              {/* Next Milestone & Vital Indicators Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                
                {/* Upcoming Milestone */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Next Milestone
                    </span>
                    <span className="font-bold text-slate-800 truncate block max-w-[160px]" title={ps.upcomingMilestone?.milestone.name || 'All milestones finished'}>
                      {ps.upcomingMilestone?.milestone.name || 'All Finished'}
                    </span>
                  </div>
                  {ps.upcomingMilestone && (
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ${
                      ps.upcomingMilestone.daysRemaining < 0
                        ? 'bg-rose-100 text-rose-800'
                        : ps.upcomingMilestone.daysRemaining <= 3
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      {ps.upcomingMilestone.daysRemaining < 0 ? `${Math.abs(ps.upcomingMilestone.daysRemaining)}d late` : `${ps.upcomingMilestone.daysRemaining}d left`}
                    </span>
                  )}
                </div>

                {/* Delivery Slippage */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Period Slippage
                    </span>
                    <span className={`font-bold ${ps.slippedInPeriod > 0 ? 'text-rose-600' : 'text-slate-800'}`}>
                      {ps.slippedInPeriod} dates slipped
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-400">
                    {ps.datesMetCount} on-time
                  </span>
                </div>

                {/* Blocked / Held Count */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Active Holds
                    </span>
                    <span className={`font-bold ${ps.heldCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {ps.heldCount === 0 ? 'No Blockers' : `${ps.heldCount} Held Tasks`}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-semibold">
                    {ps.heldCount > 0 ? 'Requires Clearance' : 'Clear Path'}
                  </span>
                </div>

              </div>

            </div>
          ))}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 5. WORK DONE BY WHO: CONTRIBUTOR VELOCITY & RESOURCE ALLOCATION         */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 md:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-black text-slate-900 tracking-tight">
              Work Completed by Contributor
            </h3>
            <p className="text-xs text-slate-400">
              Throughput, logged effort, and on-time completion rates per team member
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {reportData.contributorsList.length} active team members
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                <th className="py-2.5 px-3">Contributor</th>
                <th className="py-2.5 px-3 text-center">Completed (Period)</th>
                <th className="py-2.5 px-3 text-center">In Progress</th>
                <th className="py-2.5 px-3 text-center">Slipped / Late</th>
                <th className="py-2.5 px-3 text-right">Logged Hours</th>
                <th className="py-2.5 px-3 text-right">On-Time Rate</th>
                <th className="py-2.5 px-3 text-right">Velocity Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {reportData.contributorsList.map((c) => {
                const totalCompletedAll = Math.max(1, reportData.completedTasksInPeriod);
                const velocityShare = Math.round((c.completed / totalCompletedAll) * 100);

                return (
                  <tr key={c.name} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-indigo-50 text-indigo-700 font-black text-xs flex items-center justify-center shrink-0 border border-indigo-100">
                          {c.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{c.name}</div>
                          <div className="text-[10px] text-slate-400">{c.role}</div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-center">
                      <span className="font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 tabular-nums">
                        {c.completed}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-center text-slate-600 tabular-nums">
                      {c.inProgress}
                    </td>

                    <td className="py-3 px-3 text-center">
                      <span className={`tabular-nums font-bold ${c.slipped > 0 ? 'text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200' : 'text-slate-400'}`}>
                        {c.slipped}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-right font-bold text-slate-700 tabular-nums">
                      {c.loggedHours.toFixed(1)} hrs
                    </td>

                    <td className="py-3 px-3 text-right">
                      <span className={`font-black tabular-nums ${c.onTimeRate >= 85 ? 'text-emerald-700' : c.onTimeRate >= 70 ? 'text-amber-700' : 'text-rose-700'}`}>
                        {c.onTimeRate}%
                      </span>
                    </td>

                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="bg-indigo-600 h-full rounded-full"
                            style={{ width: `${velocityShare}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-slate-400 font-bold tabular-nums w-7">
                          {velocityShare}%
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 6. SCHEDULE INTEGRITY: DATES MET VS DATES SLIPPING REGISTER              */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        
        {/* Dates Met (On-Time Delivery Wins) */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-emerald-50 rounded-xl text-emerald-600">
                <CheckCircle2 size={16} />
              </div>
              <div>
                <h4 className="text-sm font-black text-slate-900">Dates Met (On-Time Delivery)</h4>
                <p className="text-[10px] text-slate-400">Deliverables completed on or before scheduled deadline</p>
              </div>
            </div>
            <span className="text-xs font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              {reportData.datesMetList.length} deliverables
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
            {reportData.datesMetList.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400 italic">
                No dates met in this reporting window.
              </div>
            ) : (
              reportData.datesMetList.map(({ task, milestone, project, completedDate }) => (
                <div
                  key={task.id}
                  onClick={() => onTaskClick?.(project.id, task.id)}
                  className="p-3 bg-slate-50/60 hover:bg-emerald-50/30 rounded-2xl border border-slate-100 hover:border-emerald-200 transition-all cursor-pointer flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-0.5">
                      <span className="font-bold text-slate-600">{project.name}</span>
                      <span>/ {milestone.name}</span>
                    </div>
                    <div className="font-bold text-slate-900 truncate">{task.name}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] font-semibold text-emerald-700 block">
                      Met {formatDate(completedDate)}
                    </span>
                    <span className="text-[9px] text-slate-400 font-normal">
                      {task.assignedTo || 'Unassigned'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Dates Slipping / Delays Register */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-rose-50 rounded-xl text-rose-600">
                <AlertCircle size={16} />
              </div>
              <div>
                <h4 className="text-sm font-black text-slate-900">Dates Slipping (Delay Register)</h4>
                <p className="text-[10px] text-slate-400">Deliverables breaching committed target dates</p>
              </div>
            </div>
            <span className="text-xs font-black text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
              {reportData.datesSlippedList.length} slipping
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
            {reportData.datesSlippedList.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400 italic">
                All milestones and deliverables are currently on schedule!
              </div>
            ) : (
              reportData.datesSlippedList.map(({ task, milestone, project, daysLate, reason }) => (
                <div
                  key={task.id}
                  onClick={() => onTaskClick?.(project.id, task.id)}
                  className="p-3 bg-rose-50/40 hover:bg-rose-50/80 rounded-2xl border border-rose-200/80 transition-all cursor-pointer flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-0.5">
                      <span className="font-bold text-slate-600">{project.name}</span>
                      <span>/ {milestone.name}</span>
                    </div>
                    <div className="font-bold text-slate-900 truncate">{task.name}</div>
                    {reason && (
                      <div className="text-[10px] text-rose-600 font-medium truncate mt-0.5">
                        {reason}
                      </div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded-md block">
                      +{daysLate}d late
                    </span>
                    <span className="text-[9px] text-slate-500 font-semibold block mt-0.5">
                      {task.assignedTo || 'Unassigned'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

      </div>

      {/* ========================================================================= */}
      {/* 7. CRITICAL BLOCKERS & HOLD REGISTER (Actionable Root Causes)            */}
      {/* ========================================================================= */}
      {reportData.heldBlockersList.length > 0 && (
        <div className="bg-amber-50/40 border border-amber-200 rounded-3xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-amber-200/60">
            <div className="flex items-center gap-2">
              <ShieldAlert size={18} className="text-amber-600" />
              <div>
                <h4 className="text-sm font-black text-amber-900">
                  Critical Hold Register ({reportData.heldBlockersList.length} Active Blockers)
                </h4>
                <p className="text-[10px] text-amber-700">Tasks requiring owner decision or executive clearance to resume</p>
              </div>
            </div>
            <span className="text-[10px] font-black text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-full border border-amber-300 uppercase">
              Action Required
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {reportData.heldBlockersList.map(({ task, milestone, project, owner, question }) => (
              <div
                key={task.id}
                onClick={() => onTaskClick?.(project.id, task.id)}
                className="bg-white p-3.5 rounded-2xl border border-amber-200/90 shadow-xs hover:border-amber-400 transition-all cursor-pointer flex flex-col justify-between text-xs"
              >
                <div>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                    <span className="font-bold text-slate-700 truncate max-w-[150px]">{project.name}</span>
                    <span>/ {milestone.name}</span>
                  </div>
                  <h5 className="font-bold text-slate-900">{task.name}</h5>
                  {question && (
                    <div className="mt-1.5 p-2 bg-amber-50/70 rounded-xl border border-amber-100 text-[11px] text-amber-900 font-medium italic">
                      "{question}"
                    </div>
                  )}
                </div>

                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                  <span>Hold Owner: <strong className="text-slate-800">{owner || task.assignedTo || 'Unassigned'}</strong></span>
                  <span className="text-indigo-600 font-bold hover:underline">Inspect Task →</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
};
