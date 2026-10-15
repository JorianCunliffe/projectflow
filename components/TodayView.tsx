import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Project, Subtask, ScratchTask, AppSettings, ActivityLog } from '../types';
import { 
  Play, 
  Pause, 
  Square, 
  Plus, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  ChevronUp, 
  ChevronDown, 
  Trash2, 
  FolderPlus, 
  Sparkles, 
  Calendar, 
  History, 
  Check, 
  FileText,
  Briefcase,
  Layers,
  ArrowRight,
  User,
  Filter
} from 'lucide-react';
import { getStatusBorderColor } from '../constants';

export interface TodayTaskItem {
  key: string; // unique key: `project_${projectId}_${milestoneId}_${subtaskIndex}` or `scratch_${scratchTaskId}`
  type: 'project' | 'scratch';
  id: string; // taskId or scratchTaskId
  name: string;
  projectName?: string;
  projectId?: string;
  milestoneId?: string;
  milestoneName?: string;
  subtaskIndex?: number;
  assignedTo?: string;
  status: string;
  isImportant?: boolean;
  estimatedHours: number;
  loggedHours: number;
  todayOrder: number;
  isRolledOver?: boolean;
  originalDueDate?: number;
  isDueToday?: boolean;
  isOverdue?: boolean;
  daysOverdue?: number;
  formattedDueDate?: string;
  isMarkedToday?: boolean;
}

interface TodayViewProps {
  projects: Project[];
  scratchTasks: ScratchTask[];
  settings: AppSettings;
  currentUser: any;
  onUpdateSubtask: (mId: string, sIdx: number, updates: Partial<Subtask>, targetProjectId?: string) => void;
  onUpdateScratchTasks: (tasks: ScratchTask[]) => void;
  onLogActivity: (
    projectId: string, 
    taskId: string, 
    taskName: string, 
    action: 'created'|'updated'|'deleted'|'comment', 
    details?: string, 
    raci?: ActivityLog['raci'],
    userId?: string
  ) => void;
  onTaskClick?: (projectId: string, milestoneId: string, subtaskIndex: number) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  projects,
  scratchTasks,
  settings,
  currentUser,
  onUpdateSubtask,
  onUpdateScratchTasks,
  onLogActivity,
  onTaskClick
}) => {
  // Current user identification
  const currentUserName = currentUser?.displayName || (currentUser?.email ? currentUser.email.split('@')[0] : '') || 'You';
  const currentUserIdentifier = currentUser?.uid || currentUser?.email || '';

  // Today's date string YYYY-MM-DD
  const todayStr = useMemo(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, []);

  const formattedDateTitle = useMemo(() => {
    const d = new Date();
    return d.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }, []);

  // Configurable Daily Capacity (stored in localStorage per user/browser)
  const [dailyCapacity, setDailyCapacity] = useState<number>(() => {
    const saved = localStorage.getItem(`projectflow_today_capacity_${currentUserIdentifier || 'default'}`);
    return saved ? Math.max(0.5, parseFloat(saved)) : 8.0;
  });

  const handleUpdateCapacity = (val: number) => {
    const clamped = Math.max(0.5, Math.min(24, Math.round(val * 10) / 10));
    setDailyCapacity(clamped);
    localStorage.setItem(`projectflow_today_capacity_${currentUserIdentifier || 'default'}`, clamped.toString());
  };

  // Timer state: running item key, timer start timestamp, elapsed seconds before this run
  const [activeTimerKey, setActiveTimerKey] = useState<string | null>(null);
  const [activeTimerElapsedSeconds, setActiveTimerElapsedSeconds] = useState<number>(0);
  const timerIntervalRef = useRef<any>(null);

  // Manage active live timer tick
  useEffect(() => {
    if (activeTimerKey) {
      const startTime = Date.now();
      timerIntervalRef.current = setInterval(() => {
        setActiveTimerElapsedSeconds(prev => prev + 1);
      }, 1000);
    } else {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    }
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [activeTimerKey]);

  // Drawer / Modal for adding existing tasks into Today View
  const [isTaskPickerOpen, setIsTaskPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerFilter, setPickerFilter] = useState<'mine' | 'all'>('mine');

  // Ad-hoc task creation inputs
  const [isAddingAdHoc, setIsAddingAdHoc] = useState(false);
  const [newAdHocName, setNewAdHocName] = useState('');
  const [newAdHocHours, setNewAdHocHours] = useState('1.0');
  const [newAdHocProjectId, setNewAdHocProjectId] = useState('');

  // Tab filters and scope for Today's Focus
  const [filterTab, setFilterTab] = useState<'all' | 'overdue' | 'dueToday' | 'planned'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'mine'>('all');
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(new Set());

  // Helper to determine due date urgency (Due Today vs Overdue)
  const getDueStatus = (dueDate?: number) => {
    if (!dueDate || isNaN(dueDate)) {
      return { isDueToday: false, isOverdue: false, daysOverdue: 0, formattedDueDate: '' };
    }

    const d = new Date(dueDate);
    if (isNaN(d.getTime())) {
      return { isDueToday: false, isOverdue: false, daysOverdue: 0, formattedDueDate: '' };
    }

    const dueYear = d.getFullYear();
    const dueMonth = String(d.getMonth() + 1).padStart(2, '0');
    const dueDay = String(d.getDate()).padStart(2, '0');
    const dueLocalStr = `${dueYear}-${dueMonth}-${dueDay}`;
    const dueUtcStr = d.toISOString().split('T')[0];

    const formattedDueDate = settings.dateFormat === 'DD/MM/YY'
      ? `${dueDay}/${dueMonth}/${String(dueYear).slice(-2)}`
      : `${dueMonth}/${dueDay}/${String(dueYear).slice(-2)}`;

    // Today start of day timestamp
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const isDueToday = dueLocalStr === todayStr || dueUtcStr === todayStr;

    let isOverdue = false;
    let daysOverdue = 0;

    if (!isDueToday) {
      if (dueLocalStr < todayStr || dueUtcStr < todayStr || dueDate < startOfToday.getTime()) {
        isOverdue = true;
        const diffMs = startOfToday.getTime() - dueDate;
        daysOverdue = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      }
    }

    return { isDueToday, isOverdue, daysOverdue, formattedDueDate };
  };

  // Extract all tasks marked for today, rolled over, due today, or overdue
  const todayTasks: TodayTaskItem[] = useMemo(() => {
    const list: TodayTaskItem[] = [];

    // 1. Project subtasks
    projects.filter(p => !p.isArchived).forEach(p => {
      p.milestones.forEach(m => {
        m.subtasks.forEach((s, sIdx) => {
          // EXCLUDE completed tasks as requested ("we shouldnt show completed tasks")
          if (s.status === 'Complete') return;

          const key = `project_${p.id}_${m.id}_${sIdx}`;
          if (dismissedKeys.has(key)) return;

          const isMarkedToday = s.isToday === true || s.todayDate === todayStr;
          
          let isRolledOver = false;
          if (s.isToday && s.todayDate && s.todayDate !== todayStr && s.status !== 'Complete') {
            isRolledOver = true;
          }

          const dueStatus = getDueStatus(s.dueDate);

          // Task belongs in Today's Focus if:
          // a. explicitly marked for today
          // b. rolled over from previous day
          // c. due today
          // d. overdue
          if (isMarkedToday || isRolledOver || dueStatus.isDueToday || dueStatus.isOverdue) {
            let estHours = s.todayEstimatedHours;
            if (estHours === undefined) {
              if (s.estimatedTime !== undefined) {
                if (s.timeUnit === 'hours') estHours = s.estimatedTime;
                else if (s.timeUnit === 'days') estHours = s.estimatedTime * 8;
                else if (s.timeUnit === 'weeks') estHours = s.estimatedTime * 40;
                else estHours = s.estimatedTime;
              } else {
                estHours = 1.0;
              }
            }

            let logged = s.todayLoggedHours ?? (s.actualTime ?? 0);

            list.push({
              key,
              type: 'project',
              id: s.id,
              name: s.name,
              projectName: p.name,
              projectId: p.id,
              milestoneId: m.id,
              milestoneName: m.name,
              subtaskIndex: sIdx,
              assignedTo: s.assignedTo,
              status: s.status || 'Not started',
              isImportant: s.isImportant,
              estimatedHours: Math.round(estHours * 10) / 10,
              loggedHours: Math.round(logged * 10) / 10,
              todayOrder: s.todayOrder ?? (dueStatus.isOverdue ? 100 : dueStatus.isDueToday ? 500 : 9999),
              isRolledOver,
              originalDueDate: s.dueDate,
              isDueToday: dueStatus.isDueToday,
              isOverdue: dueStatus.isOverdue,
              daysOverdue: dueStatus.daysOverdue,
              formattedDueDate: dueStatus.formattedDueDate,
              isMarkedToday: !!(s.isToday || s.todayDate === todayStr)
            });
          }
        });
      });
    });

    // 2. Scratchpad tasks (Ad hoc tasks)
    scratchTasks.forEach(st => {
      // EXCLUDE completed scratchpad tasks as requested ("we shouldnt show completed tasks")
      if (st.todayStatus === 'Complete') return;

      const key = `scratch_${st.id}`;
      if (dismissedKeys.has(key)) return;

      const isMarked = st.isToday === true || st.todayDate === todayStr;
      let isRolledOver = false;
      if (st.isToday && st.todayDate && st.todayDate !== todayStr && st.todayStatus !== 'Complete') {
        isRolledOver = true;
      }

      if (isMarked || isRolledOver) {
        const pObj = projects.find(p => p.id === st.projectId);
        list.push({
          key,
          type: 'scratch',
          id: st.id,
          name: st.name,
          projectName: pObj ? pObj.name : 'Ad Hoc (Scratchpad)',
          projectId: st.projectId,
          status: st.todayStatus || 'Not started',
          estimatedHours: st.todayEstimatedHours ? Math.round(st.todayEstimatedHours * 10) / 10 : 1.0,
          loggedHours: st.todayLoggedHours ? Math.round(st.todayLoggedHours * 10) / 10 : 0.0,
          todayOrder: st.todayOrder ?? 9999,
          isRolledOver,
          isMarkedToday: isMarked
        });
      }
    });

    // Sort order: Overdue first (oldest due date first), then Due Today, then custom order
    return list.sort((a, b) => {
      if (a.isOverdue && !b.isOverdue) return -1;
      if (!a.isOverdue && b.isOverdue) return 1;
      if (a.isOverdue && b.isOverdue) {
        if (a.todayOrder !== b.todayOrder && a.todayOrder < 9000 && b.todayOrder < 9000) {
          return a.todayOrder - b.todayOrder;
        }
        return (a.originalDueDate || 0) - (b.originalDueDate || 0);
      }

      if (a.isDueToday && !b.isDueToday) return -1;
      if (!a.isDueToday && b.isDueToday) return 1;

      if (a.todayOrder !== b.todayOrder) return a.todayOrder - b.todayOrder;
      return a.name.localeCompare(b.name);
    });
  }, [projects, scratchTasks, todayStr, dismissedKeys, settings.dateFormat]);

  // Overdue, Due Today and Planned counts
  const overdueCount = useMemo(() => todayTasks.filter(t => t.isOverdue).length, [todayTasks]);
  const dueTodayCount = useMemo(() => todayTasks.filter(t => t.isDueToday).length, [todayTasks]);
  const plannedCount = useMemo(() => todayTasks.filter(t => t.isMarkedToday || t.isRolledOver).length, [todayTasks]);

  // Tasks filtered by active scope and filter tab
  const displayedTasks = useMemo(() => {
    return todayTasks.filter(t => {
      // Scope filter: My tasks vs All tasks
      if (scopeFilter === 'mine') {
        const isMine = t.assignedTo === currentUserName ||
                       (currentUser?.displayName && t.assignedTo === currentUser.displayName) ||
                       (currentUser?.email && t.assignedTo === currentUser.email) ||
                       t.type === 'scratch';
        if (!isMine) return false;
      }

      // Tab filter
      if (filterTab === 'overdue') return t.isOverdue;
      if (filterTab === 'dueToday') return t.isDueToday;
      if (filterTab === 'planned') return t.isMarkedToday || t.isRolledOver;

      return true; // 'all'
    });
  }, [todayTasks, scopeFilter, filterTab, currentUserName, currentUser]);

  // Aggregate Calculations
  const totalAllocated = useMemo(() => {
    const sum = todayTasks.reduce((acc, t) => acc + (t.estimatedHours || 0), 0);
    return Math.round(sum * 10) / 10;
  }, [todayTasks]);

  const totalLogged = useMemo(() => {
    const sum = todayTasks.reduce((acc, t) => acc + (t.loggedHours || 0), 0);
    // Add active timer live seconds if any
    const activeSecHours = activeTimerKey ? activeTimerElapsedSeconds / 3600 : 0;
    return Math.round((sum + activeSecHours) * 10) / 10;
  }, [todayTasks, activeTimerKey, activeTimerElapsedSeconds]);

  const completedCount = useMemo(() => {
    let count = 0;
    projects.filter(p => !p.isArchived).forEach(p => {
      p.milestones.forEach(m => {
        m.subtasks.forEach(s => {
          if (s.status === 'Complete' && (s.isToday || s.todayDate === todayStr)) {
            count++;
          }
        });
      });
    });
    scratchTasks.forEach(st => {
      if (st.todayStatus === 'Complete' && (st.isToday || st.todayDate === todayStr)) {
        count++;
      }
    });
    return count;
  }, [projects, scratchTasks, todayStr]);

  // Handle Order Reorganization (Move Up / Down)
  const handleMoveOrder = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= displayedTasks.length) return;

    const currentItem = displayedTasks[index];
    const targetItem = displayedTasks[targetIndex];

    // Swap their todayOrder values
    const currentOrder = index;
    const targetOrder = targetIndex;

    const applyOrder = (item: TodayTaskItem, newOrder: number) => {
      if (item.type === 'project' && item.milestoneId && item.subtaskIndex !== undefined) {
        onUpdateSubtask(item.milestoneId, item.subtaskIndex, {
          todayOrder: newOrder,
          isToday: true,
          todayDate: todayStr
        }, item.projectId);
      } else if (item.type === 'scratch') {
        onUpdateScratchTasks(scratchTasks.map(st => st.id === item.id ? {
          ...st,
          todayOrder: newOrder,
          isToday: true,
          todayDate: todayStr
        } : st));
      }
    };

    applyOrder(currentItem, targetOrder);
    applyOrder(targetItem, currentOrder);
  };

  // Timer controls: Start / Pause / Stop
  const handleStartTimer = (item: TodayTaskItem) => {
    // If another timer was running, stop and save it first
    if (activeTimerKey && activeTimerKey !== item.key) {
      handleStopAndSaveTimer(activeTimerKey);
    }
    setActiveTimerKey(item.key);
    setActiveTimerElapsedSeconds(0);

    // If task status was 'Not started', automatically transition to 'Started'
    if (item.status === 'Not started') {
      handleStatusChange(item, 'Started');
    }
  };

  const handlePauseOrStopTimer = (item: TodayTaskItem) => {
    if (activeTimerKey === item.key) {
      handleStopAndSaveTimer(item.key);
    }
  };

  const handleStopAndSaveTimer = (keyToSave: string) => {
    const item = todayTasks.find(t => t.key === keyToSave);
    if (!item) {
      setActiveTimerKey(null);
      setActiveTimerElapsedSeconds(0);
      return;
    }

    // Convert elapsed seconds to hours with 0.1 precision (minimum 0.1 hour if worked for at least 30 seconds)
    const hoursEarned = Math.max(0.1, Math.round((activeTimerElapsedSeconds / 3600) * 10) / 10);
    const updatedLogged = Math.round(((item.loggedHours || 0) + hoursEarned) * 10) / 10;

    if (item.type === 'project' && item.milestoneId && item.subtaskIndex !== undefined) {
      onUpdateSubtask(item.milestoneId, item.subtaskIndex, {
        todayLoggedHours: updatedLogged,
        actualTime: updatedLogged
      }, item.projectId);

      onLogActivity(
        item.projectId || '',
        item.id,
        item.name,
        'updated',
        `Logged ${hoursEarned.toFixed(1)}h via Today timer (Total: ${updatedLogged.toFixed(1)}h)`,
        undefined,
        currentUserName
      );
    } else if (item.type === 'scratch') {
      onUpdateScratchTasks(scratchTasks.map(st => st.id === item.id ? {
        ...st,
        todayLoggedHours: updatedLogged
      } : st));
    }

    setActiveTimerKey(null);
    setActiveTimerElapsedSeconds(0);
  };

  // Update estimate
  const handleUpdateEstimate = (item: TodayTaskItem, delta: number) => {
    const newEst = Math.max(0.1, Math.round(((item.estimatedHours || 0) + delta) * 10) / 10);
    if (item.type === 'project' && item.milestoneId && item.subtaskIndex !== undefined) {
      onUpdateSubtask(item.milestoneId, item.subtaskIndex, {
        todayEstimatedHours: newEst
      }, item.projectId);
    } else if (item.type === 'scratch') {
      onUpdateScratchTasks(scratchTasks.map(st => st.id === item.id ? {
        ...st,
        todayEstimatedHours: newEst
      } : st));
    }
  };

  // Direct manual log adjustments (+0.1, -0.1, +0.5, etc.)
  const handleManualAddLog = (item: TodayTaskItem, delta: number) => {
    const newLogged = Math.max(0, Math.round(((item.loggedHours || 0) + delta) * 10) / 10);
    if (item.type === 'project' && item.milestoneId && item.subtaskIndex !== undefined) {
      onUpdateSubtask(item.milestoneId, item.subtaskIndex, {
        todayLoggedHours: newLogged,
        actualTime: newLogged
      }, item.projectId);

      onLogActivity(
        item.projectId || '',
        item.id,
        item.name,
        'updated',
        `Adjusted logged hours by ${delta > 0 ? '+' : ''}${delta.toFixed(1)}h (Total: ${newLogged.toFixed(1)}h)`,
        undefined,
        currentUserName
      );
    } else if (item.type === 'scratch') {
      onUpdateScratchTasks(scratchTasks.map(st => st.id === item.id ? {
        ...st,
        todayLoggedHours: newLogged
      } : st));
    }
  };

  // Status changes
  const handleStatusChange = (item: TodayTaskItem, newStatus: string) => {
    if (item.type === 'project' && item.milestoneId && item.subtaskIndex !== undefined) {
      onUpdateSubtask(item.milestoneId, item.subtaskIndex, {
        status: newStatus,
        completedAt: newStatus === 'Complete' ? Date.now() : undefined
      }, item.projectId);
    } else if (item.type === 'scratch') {
      onUpdateScratchTasks(scratchTasks.map(st => st.id === item.id ? {
        ...st,
        todayStatus: newStatus
      } : st));
    }
  };

  // Pin an overdue or due today task explicitly to Today's schedule
  const handlePinToToday = (item: TodayTaskItem) => {
    let est = item.estimatedHours;
    if (item.type === 'project' && item.milestoneId && item.subtaskIndex !== undefined) {
      onUpdateSubtask(item.milestoneId, item.subtaskIndex, {
        isToday: true,
        todayDate: todayStr,
        todayOrder: todayTasks.length,
        todayEstimatedHours: est
      }, item.projectId);
      onLogActivity(
        item.projectId || '',
        item.id,
        item.name,
        'updated',
        `Pinned task to Today's Focus`,
        undefined,
        currentUserName
      );
    } else if (item.type === 'scratch') {
      onUpdateScratchTasks(scratchTasks.map(st => st.id === item.id ? {
        ...st,
        isToday: true,
        todayDate: todayStr,
        todayOrder: todayTasks.length,
        todayEstimatedHours: est
      } : st));
    }
  };

  // Remove task from Today View (unpin or dismiss from today without deleting)
  const handleRemoveFromToday = (item: TodayTaskItem) => {
    if (activeTimerKey === item.key) {
      handleStopAndSaveTimer(item.key);
    }

    setDismissedKeys(prev => {
      const next = new Set(prev);
      next.add(item.key);
      return next;
    });

    if (item.type === 'project' && item.milestoneId && item.subtaskIndex !== undefined) {
      onUpdateSubtask(item.milestoneId, item.subtaskIndex, {
        isToday: false,
        todayDate: undefined
      }, item.projectId);
    } else if (item.type === 'scratch') {
      onUpdateScratchTasks(scratchTasks.map(st => st.id === item.id ? {
        ...st,
        isToday: false,
        todayDate: undefined
      } : st));
    }
  };

  // Add Ad Hoc task directly into Scratchpad system
  const handleCreateAdHocTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdHocName.trim()) return;

    const est = Math.max(0.1, parseFloat(newAdHocHours) || 1.0);
    const newScratchTask: ScratchTask = {
      id: Math.random().toString(36).substr(2, 9),
      name: newAdHocName.trim(),
      projectId: newAdHocProjectId || undefined,
      createdBy: currentUserIdentifier || 'user',
      createdAt: Date.now(),
      isToday: true,
      todayDate: todayStr,
      todayOrder: todayTasks.length,
      todayEstimatedHours: Math.round(est * 10) / 10,
      todayLoggedHours: 0.0,
      todayStatus: 'Not started'
    };

    onUpdateScratchTasks([...scratchTasks, newScratchTask]);
    setNewAdHocName('');
    setNewAdHocHours('1.0');
    setNewAdHocProjectId('');
    setIsAddingAdHoc(false);
  };

  // Search/Pick existing project tasks to add into Today
  const availableProjectTasks = useMemo(() => {
    const list: Array<{
      projectId: string;
      projectName: string;
      milestoneId: string;
      milestoneName: string;
      subtaskIndex: number;
      task: Subtask;
    }> = [];

    projects.filter(p => !p.isArchived).forEach(p => {
      p.milestones.forEach(m => {
        m.subtasks.forEach((s, idx) => {
          // Exclude already added to today
          const alreadyAdded = todayTasks.some(t => t.type === 'project' && t.projectId === p.id && t.milestoneId === m.id && t.subtaskIndex === idx);
          if (alreadyAdded) return;

          // Exclude complete tasks as requested ("we shouldnt show completed tasks")
          if (s.status === 'Complete') return;

          // Filter by user assignment if 'mine' selected
          if (pickerFilter === 'mine') {
            const isMine = s.assignedTo === currentUserName || 
                           s.assignedTo === currentUser?.displayName || 
                           s.assignedTo === currentUser?.email ||
                           (s.assignedTo && currentUser?.email && s.assignedTo.toLowerCase() === currentUser.email.toLowerCase());
            if (!isMine) return;
          }

          // Search query
          if (pickerSearch.trim()) {
            const query = pickerSearch.toLowerCase();
            const matches = s.name.toLowerCase().includes(query) ||
                            (s.displayId && s.displayId.toLowerCase().includes(query)) ||
                            p.name.toLowerCase().includes(query) ||
                            m.name.toLowerCase().includes(query);
            if (!matches) return;
          }

          list.push({
            projectId: p.id,
            projectName: p.name,
            milestoneId: m.id,
            milestoneName: m.name,
            subtaskIndex: idx,
            task: s
          });
        });
      });
    });

    return list;
  }, [projects, todayTasks, pickerFilter, pickerSearch, currentUserName, currentUser]);

  const handleAddProjectTaskToToday = (item: {
    projectId: string;
    milestoneId: string;
    subtaskIndex: number;
    task: Subtask;
  }) => {
    let est = item.task.todayEstimatedHours;
    if (est === undefined) {
      if (item.task.estimatedTime !== undefined) {
        if (item.task.timeUnit === 'hours') est = item.task.estimatedTime;
        else if (item.task.timeUnit === 'days') est = item.task.estimatedTime * 8;
        else if (item.task.timeUnit === 'weeks') est = item.task.estimatedTime * 40;
        else est = item.task.estimatedTime;
      } else {
        est = 1.0;
      }
    }

    onUpdateSubtask(item.milestoneId, item.subtaskIndex, {
      isToday: true,
      todayDate: todayStr,
      todayOrder: todayTasks.length,
      todayEstimatedHours: Math.round(est * 10) / 10,
      todayLoggedHours: item.task.todayLoggedHours ?? (item.task.actualTime ?? 0)
    }, item.projectId);
  };

  // Rollover all incomplete tasks explicitly to today's date if user clicks "Acknowledge / Sync Rollover"
  const handleAcknowledgeRollovers = () => {
    todayTasks.filter(t => t.isRolledOver).forEach(item => {
      if (item.type === 'project' && item.milestoneId && item.subtaskIndex !== undefined) {
        onUpdateSubtask(item.milestoneId, item.subtaskIndex, {
          todayDate: todayStr
        }, item.projectId);
      } else if (item.type === 'scratch') {
        onUpdateScratchTasks(scratchTasks.map(st => st.id === item.id ? {
          ...st,
          todayDate: todayStr
        } : st));
      }
    });
  };

  // Helper formatting for live timer display
  const formatLiveTimer = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hrs > 0 ? `${hrs}:` : ''}${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const capacityPct = Math.min(150, Math.round((totalAllocated / dailyCapacity) * 100));
  const loggedPct = Math.min(150, Math.round((totalLogged / dailyCapacity) * 100));

  const rolledOverCount = todayTasks.filter(t => t.isRolledOver).length;

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden select-none">
      {/* TOP HEADER: Prominent Daily Capacity & Focus Stats */}
      <div className="bg-white border-b border-slate-200 px-6 py-4 shrink-0 shadow-sm z-10">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          
          {/* Title and Date */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-100 shrink-0">
              <Calendar size={22} className="stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-black text-slate-900 tracking-tight">Today's Focus</h1>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {currentUserName}
                </span>

                {overdueCount > 0 && (
                  <button 
                    type="button"
                    onClick={() => setFilterTab(filterTab === 'overdue' ? 'all' : 'overdue')}
                    className={`flex items-center gap-1 text-[11px] font-black px-2.5 py-0.5 rounded-full border transition-all cursor-pointer ${
                      filterTab === 'overdue'
                        ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                        : 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100'
                    }`}
                    title="Click to toggle filter to Overdue tasks"
                  >
                    <AlertCircle size={12} className={filterTab === 'overdue' ? 'text-white' : 'text-rose-600 animate-pulse'} />
                    <span>{overdueCount} Overdue</span>
                  </button>
                )}

                {dueTodayCount > 0 && (
                  <button 
                    type="button"
                    onClick={() => setFilterTab(filterTab === 'dueToday' ? 'all' : 'dueToday')}
                    className={`flex items-center gap-1 text-[11px] font-black px-2.5 py-0.5 rounded-full border transition-all cursor-pointer ${
                      filterTab === 'dueToday'
                        ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                        : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                    }`}
                    title="Click to toggle filter to tasks Due Today"
                  >
                    <Clock size={12} className={filterTab === 'dueToday' ? 'text-white' : 'text-amber-600'} />
                    <span>{dueTodayCount} Due Today</span>
                  </button>
                )}

                {rolledOverCount > 0 && (
                  <button 
                    onClick={handleAcknowledgeRollovers}
                    className="flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-300 hover:bg-amber-100 transition-colors"
                    title="Incomplete tasks carried forward from yesterday. Click to sync."
                  >
                    <History size={12} />
                    <span>{rolledOverCount} Rolled Over</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium">{formattedDateTitle}</p>
            </div>
          </div>

          {/* CONFIGURABLE DAILY CAPACITY & LIVE VS ALLOCATED TIME */}
          <div className="flex flex-wrap items-center gap-4 bg-slate-50 border border-slate-200 p-2.5 rounded-2xl">
            
            {/* Editable Day Capacity */}
            <div className="flex items-center gap-2 px-3 py-1 bg-white rounded-xl border border-slate-200 shadow-xs">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">Day Capacity:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleUpdateCapacity(dailyCapacity - 0.5)}
                  className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs transition-colors"
                  title="Decrease Capacity (-0.5h)"
                >
                  -
                </button>
                <div className="flex items-center">
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="24"
                    value={dailyCapacity}
                    onChange={(e) => handleUpdateCapacity(parseFloat(e.target.value) || 1)}
                    className="w-12 text-center text-sm font-black text-slate-800 bg-transparent outline-none border-b border-dashed border-indigo-400 focus:border-indigo-600"
                  />
                  <span className="text-xs font-bold text-slate-500 ml-0.5">h</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleUpdateCapacity(dailyCapacity + 0.5)}
                  className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs transition-colors"
                  title="Increase Capacity (+0.5h)"
                >
                  +
                </button>
              </div>
            </div>

            {/* Quick Metrics */}
            <div className="flex items-center gap-4 text-xs font-semibold px-2">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
                <span className="text-slate-500">Allocated:</span>
                <span className={`font-black ${totalAllocated > dailyCapacity ? 'text-amber-600 font-extrabold' : 'text-slate-900'}`}>
                  {totalAllocated.toFixed(1)}h
                </span>
                <span className="text-slate-400">/ {dailyCapacity.toFixed(1)}h</span>
              </div>

              <div className="w-px h-4 bg-slate-300"></div>

              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                <span className="text-slate-500">Logged:</span>
                <span className="font-black text-emerald-700">
                  {totalLogged.toFixed(1)}h
                </span>
              </div>

              <div className="w-px h-4 bg-slate-300"></div>

              <div className="flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-500" />
                <span className="text-slate-500">Done Today:</span>
                <span className="font-black text-emerald-700">
                  {completedCount}
                </span>
              </div>
            </div>

            {/* Visual Gauge Bar */}
            <div className="w-40 sm:w-48 flex flex-col gap-1 pl-1 pr-2">
              <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden flex relative">
                {/* Allocated Fill */}
                <div 
                  className={`h-full transition-all duration-300 ${totalAllocated > dailyCapacity ? 'bg-amber-500' : 'bg-indigo-500'}`}
                  style={{ width: `${Math.min(100, capacityPct)}%` }}
                  title={`Allocated: ${capacityPct}%`}
                />
              </div>
              <div className="flex justify-between items-center text-[10px] text-slate-400 font-bold px-0.5">
                <span>{capacityPct}% Planned</span>
                <span>{loggedPct}% Done</span>
              </div>
            </div>

            {/* Add Task Actions */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsTaskPickerOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs transition-colors border border-indigo-200 shadow-xs"
              >
                <FolderPlus size={14} />
                <span>Add from Projects</span>
              </button>

              <button
                onClick={() => setIsAddingAdHoc(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition-colors shadow-sm active:scale-95"
              >
                <Plus size={14} />
                <span>New Ad Hoc</span>
              </button>
            </div>

          </div>

        </div>
      </div>

      {/* MAIN TASK LIST & WORKSPACE */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-7xl mx-auto space-y-4">
          
          {/* In-flight Active Timer Banner if running */}
          {activeTimerKey && (() => {
            const activeItem = todayTasks.find(t => t.key === activeTimerKey);
            if (!activeItem) return null;
            return (
              <div className="bg-gradient-to-r from-indigo-900 to-indigo-800 text-white p-4 rounded-2xl shadow-lg flex items-center justify-between animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center animate-pulse">
                    <Clock size={20} className="text-emerald-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        Live Timer Active
                      </span>
                      <span className="text-xs text-indigo-200">{activeItem.projectName}</span>
                    </div>
                    <h3 className="font-bold text-base text-white truncate max-w-md">{activeItem.name}</h3>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-2xl font-black font-mono tracking-wider text-emerald-400">
                      {formatLiveTimer(activeTimerElapsedSeconds)}
                    </div>
                    <div className="text-[11px] text-indigo-200 font-medium">
                      +{(Math.max(0.1, Math.round((activeTimerElapsedSeconds / 3600) * 10) / 10)).toFixed(1)}h will log on stop
                    </div>
                  </div>

                  <button
                    onClick={() => handlePauseOrStopTimer(activeItem)}
                    className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-slate-900 font-black px-4 py-2.5 rounded-xl transition-all shadow-md"
                  >
                    <Square size={16} className="fill-current" />
                    <span>Stop & Log</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Ad Hoc Task Creation Form Banner */}
          {isAddingAdHoc && (
            <div className="bg-white border-2 border-indigo-200 rounded-2xl p-4 shadow-sm animate-in zoom-in-95 duration-150">
              <form onSubmit={handleCreateAdHocTask} className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles size={16} className="text-indigo-600" />
                    <span className="text-xs font-black uppercase tracking-wider text-slate-700">Quick Ad Hoc Task (Scratchpad)</span>
                  </div>
                  <button 
                    type="button" 
                    onClick={() => setIsAddingAdHoc(false)} 
                    className="text-xs text-slate-400 hover:text-slate-600 font-bold"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-6">
                    <input
                      type="text"
                      required
                      placeholder="What needs to be done today?"
                      value={newAdHocName}
                      onChange={(e) => setNewAdHocName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-800 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-indigo-500"
                      autoFocus
                    />
                  </div>

                  <div className="md:col-span-3">
                    <select
                      value={newAdHocProjectId}
                      onChange={(e) => setNewAdHocProjectId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="">No Project (General Scratchpad)</option>
                      {projects.filter(p => !p.isArchived).map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-500">Est:</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={newAdHocHours}
                      onChange={(e) => setNewAdHocHours(e.target.value)}
                      className="w-20 bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-sm font-bold text-slate-800 text-center outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <span className="text-xs font-bold text-slate-500">h</span>
                  </div>

                  <div className="md:col-span-1 flex justify-end">
                    <button
                      type="submit"
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 rounded-xl text-xs transition-colors flex items-center justify-center gap-1"
                    >
                      <Check size={16} />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          {/* FILTER TABS & SCOPE TOOLBAR */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-2 md:p-2.5 rounded-2xl border border-slate-200/80 shadow-xs">
            
            {/* Category / Urgency Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              <button
                type="button"
                onClick={() => setFilterTab('all')}
                className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  filterTab === 'all'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span>All Focus</span>
                <span className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${filterTab === 'all' ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {todayTasks.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setFilterTab('overdue')}
                className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  filterTab === 'overdue'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : overdueCount > 0
                      ? 'text-rose-700 bg-rose-50/70 hover:bg-rose-100 border border-rose-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <AlertCircle size={13} className={filterTab === 'overdue' ? 'text-white' : overdueCount > 0 ? 'text-rose-600' : 'text-slate-400'} />
                <span>Overdue</span>
                {overdueCount > 0 && (
                  <span className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${filterTab === 'overdue' ? 'bg-rose-800 text-white' : 'bg-rose-200 text-rose-800'}`}>
                    {overdueCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setFilterTab('dueToday')}
                className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  filterTab === 'dueToday'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : dueTodayCount > 0
                      ? 'text-amber-800 bg-amber-50/70 hover:bg-amber-100 border border-amber-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Clock size={13} className={filterTab === 'dueToday' ? 'text-white' : dueTodayCount > 0 ? 'text-amber-600' : 'text-slate-400'} />
                <span>Due Today</span>
                {dueTodayCount > 0 && (
                  <span className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${filterTab === 'dueToday' ? 'bg-amber-800 text-white' : 'bg-amber-200 text-amber-900'}`}>
                    {dueTodayCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setFilterTab('planned')}
                className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  filterTab === 'planned'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Calendar size={13} className={filterTab === 'planned' ? 'text-white' : 'text-indigo-500'} />
                <span>Planned Today</span>
                <span className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${filterTab === 'planned' ? 'bg-indigo-800 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {plannedCount}
                </span>
              </button>
            </div>

            {/* Scope Toggle: All Team vs Assigned to Me */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setScopeFilter('all')}
                className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  scopeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                All Team ({todayTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter('mine')}
                className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                  scopeFilter === 'mine'
                    ? 'bg-white text-indigo-700 shadow-xs font-black'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <User size={11} />
                <span>My Tasks</span>
              </button>
            </div>

          </div>

          {/* Today Tasks Table / Card List */}
          {displayedTasks.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center max-w-xl mx-auto shadow-sm my-6">
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                {filterTab === 'overdue' ? (
                  <CheckCircle2 size={30} className="text-emerald-500" />
                ) : filterTab === 'dueToday' ? (
                  <Clock size={30} className="text-amber-500" />
                ) : (
                  <Calendar size={30} className="text-indigo-600" />
                )}
              </div>
              <h3 className="text-base font-black text-slate-900 mb-1">
                {filterTab === 'overdue' 
                  ? 'No overdue tasks!' 
                  : filterTab === 'dueToday'
                    ? 'No tasks due today'
                    : filterTab === 'planned'
                      ? 'No tasks scheduled in today\'s plan'
                      : 'No tasks found in today\'s focus'}
              </h3>
              <p className="text-xs text-slate-500 mb-5 max-w-sm mx-auto">
                {filterTab === 'overdue' 
                  ? 'Great job staying ahead of deadlines! All project milestone tasks are on schedule.'
                  : filterTab === 'dueToday'
                    ? 'There are no active project subtasks scheduled with a due date of today.'
                    : 'Select tasks from your projects to schedule into your day, or create a quick ad hoc task.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {filterTab !== 'all' && (
                  <button
                    onClick={() => setFilterTab('all')}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
                  >
                    <span>View All Focus Tasks</span>
                  </button>
                )}
                <button
                  onClick={() => setIsTaskPickerOpen(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition-all shadow-sm active:scale-95 cursor-pointer"
                >
                  <FolderPlus size={14} />
                  <span>Select Tasks from Projects</span>
                </button>
                <button
                  onClick={() => setIsAddingAdHoc(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Create Ad Hoc Task</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedTasks.map((item, index) => {
                const isTimerRunning = activeTimerKey === item.key;
                const isComplete = item.status === 'Complete';

                return (
                  <div
                    key={item.key}
                    className={`bg-white rounded-2xl border transition-all duration-200 shadow-xs hover:shadow-md flex flex-col md:flex-row md:items-center justify-between p-3.5 md:p-4 gap-3 ${
                      isComplete 
                        ? 'border-emerald-200 bg-emerald-50/20 opacity-80' 
                        : isTimerRunning
                          ? 'border-indigo-400 ring-2 ring-indigo-100 shadow-sm'
                          : item.isOverdue
                            ? 'border-rose-300 bg-rose-50/20 border-l-4 border-l-rose-500'
                            : item.isDueToday
                              ? 'border-amber-300 bg-amber-50/20 border-l-4 border-l-amber-500'
                              : 'border-slate-200/80 hover:border-slate-300'
                    }`}
                  >
                    {/* Left: Reorder Controls + Task Info */}
                    <div className="flex items-start md:items-center gap-3 flex-1 min-w-0">
                      
                      {/* Up/Down order buttons */}
                      <div className="flex flex-col items-center gap-0.5 shrink-0 pt-0.5 md:pt-0">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => handleMoveOrder(index, 'up')}
                          className={`p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 transition-colors ${index === 0 ? 'opacity-20 cursor-not-allowed' : 'cursor-pointer'}`}
                          title="Move Up"
                        >
                          <ChevronUp size={14} />
                        </button>
                        <span className="text-[10px] font-black text-slate-400 select-none">
                          {index + 1}
                        </span>
                        <button
                          type="button"
                          disabled={index === displayedTasks.length - 1}
                          onClick={() => handleMoveOrder(index, 'down')}
                          className={`p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 transition-colors ${index === displayedTasks.length - 1 ? 'opacity-20 cursor-not-allowed' : 'cursor-pointer'}`}
                          title="Move Down"
                        >
                          <ChevronDown size={14} />
                        </button>
                      </div>

                      {/* Status Selector Pill */}
                      <div className="shrink-0 pt-0.5 md:pt-0">
                        <select
                          value={item.status}
                          onChange={(e) => handleStatusChange(item, e.target.value)}
                          className={`text-xs font-black uppercase tracking-wider rounded-xl px-2.5 py-1.5 border outline-none cursor-pointer transition-all ${
                            item.status === 'Complete'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : item.status === 'Started'
                                ? 'bg-blue-100 text-blue-800 border-blue-300'
                                : item.status === 'Held'
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-slate-100 text-slate-700 border-slate-300'
                          }`}
                        >
                          <option value="Not started">Not started</option>
                          <option value="Started">Started</option>
                          <option value="Held">Held</option>
                          <option value="Complete">Complete</option>
                        </select>
                      </div>

                      {/* Task Name, Context Tags, Badges */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          {item.type === 'scratch' ? (
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                              Ad Hoc
                            </span>
                          ) : (
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 truncate max-w-[140px]">
                              {item.projectName}
                            </span>
                          )}

                          {item.milestoneName && (
                            <span className="text-[10px] font-bold text-slate-400 truncate max-w-[140px]">
                              / {item.milestoneName}
                            </span>
                          )}

                          {item.isOverdue && (
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1 shadow-xs animate-in fade-in">
                              <AlertCircle size={11} className="text-rose-600 shrink-0" />
                              Overdue • {item.daysOverdue}d late ({item.formattedDueDate})
                            </span>
                          )}

                          {item.isDueToday && (
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1 shadow-xs animate-in fade-in">
                              <Clock size={11} className="text-amber-600 shrink-0" />
                              Due Today ({item.formattedDueDate})
                            </span>
                          )}

                          {item.isRolledOver && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1">
                              <History size={10} />
                              Rolled over
                            </span>
                          )}

                          {item.isImportant && (
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              ★ Important
                            </span>
                          )}

                          {item.assignedTo && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-1 truncate max-w-[140px]" title={`Assigned to ${item.assignedTo}`}>
                              <User size={10} className="text-slate-400 shrink-0" />
                              {item.assignedTo}
                            </span>
                          )}
                        </div>

                        <div 
                          onClick={() => {
                            if (item.type === 'project' && item.projectId && item.milestoneId && item.subtaskIndex !== undefined) {
                              onTaskClick?.(item.projectId, item.milestoneId, item.subtaskIndex);
                            }
                          }}
                          className={`font-bold text-sm md:text-base text-slate-900 truncate cursor-pointer hover:text-indigo-600 transition-colors ${
                            isComplete ? 'line-through text-slate-400' : ''
                          }`}
                        >
                          {item.name}
                        </div>
                      </div>

                    </div>

                    {/* Right: Time Controls (Estimate, Logged Hours, Live Timer Button) */}
                    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0">
                      
                      {/* Quick Pin to Today if not marked */}
                      {!item.isMarkedToday && (
                        <button
                          type="button"
                          onClick={() => handlePinToToday(item)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs border border-indigo-200 transition-colors cursor-pointer shadow-xs"
                          title="Pin this overdue/due task into today's planned focus"
                        >
                          <Plus size={12} />
                          <span>Plan for Today</span>
                        </button>
                      )}

                      {/* ESTIMATED TIME CONTROL (.1 hr precision) */}
                      <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 px-2 py-1 rounded-xl">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Est:</span>
                        <button
                          type="button"
                          onClick={() => handleUpdateEstimate(item, -0.1)}
                          className="w-5 h-5 rounded bg-white hover:bg-slate-200 text-slate-600 font-bold text-xs flex items-center justify-center border border-slate-200 cursor-pointer"
                          title="-0.1h"
                        >
                          -
                        </button>
                        <span className="text-xs font-black text-slate-800 w-10 text-center">
                          {item.estimatedHours.toFixed(1)}h
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUpdateEstimate(item, +0.1)}
                          className="w-5 h-5 rounded bg-white hover:bg-slate-200 text-slate-600 font-bold text-xs flex items-center justify-center border border-slate-200 cursor-pointer"
                          title="+0.1h"
                        >
                          +
                        </button>
                      </div>

                      {/* LOGGED HOURS CONTROL (.1 hr precision) */}
                      <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 px-2 py-1 rounded-xl">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Log:</span>
                        <button
                          type="button"
                          onClick={() => handleManualAddLog(item, -0.1)}
                          className="w-5 h-5 rounded bg-white hover:bg-slate-200 text-slate-600 font-bold text-xs flex items-center justify-center border border-slate-200 cursor-pointer"
                          title="-0.1h"
                        >
                          -
                        </button>
                        <span className="text-xs font-black text-emerald-700 w-10 text-center">
                          {item.loggedHours.toFixed(1)}h
                        </span>
                        <button
                          type="button"
                          onClick={() => handleManualAddLog(item, +0.1)}
                          className="w-5 h-5 rounded bg-white hover:bg-slate-200 text-slate-600 font-bold text-xs flex items-center justify-center border border-slate-200 cursor-pointer"
                          title="+0.1h"
                        >
                          +
                        </button>
                      </div>

                      {/* LIVE CLOCK START / STOP BUTTON */}
                      {isTimerRunning ? (
                        <button
                          type="button"
                          onClick={() => handlePauseOrStopTimer(item)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-900 font-black text-xs shadow-sm transition-all animate-pulse cursor-pointer"
                          title="Stop and save logged time"
                        >
                          <Pause size={14} className="fill-current" />
                          <span>{formatLiveTimer(activeTimerElapsedSeconds)}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStartTimer(item)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs transition-colors border border-indigo-200 cursor-pointer"
                          title="Start live clock timer"
                        >
                          <Play size={14} className="fill-current" />
                          <span>Start Clock</span>
                        </button>
                      )}

                      {/* REMOVE / DISMISS BUTTON */}
                      <button
                        type="button"
                        onClick={() => handleRemoveFromToday(item)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        title={item.isMarkedToday ? "Remove from Today View" : "Dismiss from Today View"}
                      >
                        <Trash2 size={16} />
                      </button>

                    </div>

                  </div>
                );
              })}
            </div>
          )}

        </div>
      </div>

      {/* MODAL / DRAWER: ADD EXISTING TASKS FROM PROJECTS INTO TODAY */}
      {isTaskPickerOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full p-6 border border-slate-200 max-h-[85vh] flex flex-col animate-in zoom-in-95 duration-200">
            
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <FolderPlus size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Add Tasks to Today's Focus</h3>
                  <p className="text-xs text-slate-500">Pick tasks from your projects to schedule into your day</p>
                </div>
              </div>
              <button
                onClick={() => setIsTaskPickerOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-xs p-1"
              >
                Close
              </button>
            </div>

            {/* Filter / Search Bar */}
            <div className="py-3 flex flex-wrap items-center gap-2 border-b border-slate-100 shrink-0">
              <div className="flex items-center bg-slate-100 p-1 rounded-xl">
                <button
                  onClick={() => setPickerFilter('mine')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${pickerFilter === 'mine' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500'}`}
                >
                  My Assigned Tasks
                </button>
                <button
                  onClick={() => setPickerFilter('all')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${pickerFilter === 'all' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500'}`}
                >
                  All Tasks
                </button>
              </div>

              <input
                type="text"
                placeholder="Search tasks or projects..."
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Task Candidates List */}
            <div className="flex-1 overflow-y-auto py-2 space-y-2">
              {availableProjectTasks.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">
                  No matching tasks found.
                </div>
              ) : (
                availableProjectTasks.map(cand => (
                  <div
                    key={`${cand.projectId}_${cand.milestoneId}_${cand.subtaskIndex}`}
                    className="p-3 bg-slate-50 hover:bg-indigo-50/50 rounded-xl border border-slate-200 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 truncate max-w-[120px]">
                          {cand.projectName}
                        </span>
                        <span className="text-[10px] text-slate-400 font-bold truncate max-w-[120px]">
                          {cand.milestoneName}
                        </span>
                        {cand.task.assignedTo && (
                          <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">
                            {cand.task.assignedTo}
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-sm text-slate-900 truncate">
                        {cand.task.name}
                      </div>
                    </div>

                    <button
                      onClick={() => handleAddProjectTaskToToday(cand)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition-colors shrink-0 shadow-xs active:scale-95"
                    >
                      <Plus size={14} />
                      <span>Add to Today</span>
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            <div className="pt-3 border-t border-slate-100 flex justify-end shrink-0">
              <button
                onClick={() => setIsTaskPickerOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
              >
                Done
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
