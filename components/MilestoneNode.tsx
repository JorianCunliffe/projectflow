import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Milestone, AppSettings, Subtask } from '../types';
import { MilestonePieChart } from './PieChart';
import { Plus, ChevronRight, ChevronLeft, User, Edit2, Wand2, Clock, CalendarCheck, Trash2, ExternalLink, Link as LinkIcon, Move, X, ArrowRight, ArrowLeft, AlertTriangle, Calendar, Mail, Loader2, Check, CheckSquare, GripVertical, MessageSquare } from 'lucide-react';
import { getStatusBorderColor } from '../constants';
import { sendTaskEmail } from '../lib/emailUtils';

const TaskEmailButton: React.FC<{
  task: Subtask,
  settings: AppSettings,
  projectName: string,
  milestoneName: string,
  formatDate: (d: Date | number | undefined) => string
}> = ({ task, settings, projectName, milestoneName, formatDate }) => {
  const [isSending, setIsSending] = useState(false);
  const [sendSuccess, setSendSuccess] = useState(false);

  if (!task.assignedTo || !settings.teamMemberDetails?.[task.assignedTo]?.email) return null;

  const handleSendEmail = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSending || sendSuccess) return;
    
    setIsSending(true);
    try {
      await sendTaskEmail(
        settings.teamMemberDetails![task.assignedTo].email!,
        {
          name: task.name,
          displayId: task.displayId,
          description: task.description,
          notes: task.notes,
          status: task.status,
          dueDate: task.dueDate ? formatDate(task.dueDate) : undefined
        },
        projectName,
        milestoneName
      );
      setSendSuccess(true);
      setTimeout(() => setSendSuccess(false), 3000);
    } catch (err) {
      console.error("Failed to send email", err);
      alert("Failed to send email");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <button 
      type="button"
      onClick={handleSendEmail}
      disabled={isSending || sendSuccess}
      className={`flex items-center gap-1 text-[9px] transition-colors ${sendSuccess ? 'text-green-600' : isSending ? 'text-slate-400' : 'text-blue-500 hover:text-blue-700'}`}
      title="Send Task via Email"
    >
      {isSending ? (
        <Loader2 size={10} className="animate-spin" />
      ) : sendSuccess ? (
        <Check size={10} />
      ) : (
        <Mail size={10} />
      )}
      <span>{sendSuccess ? 'Sent' : 'Email'}</span>
    </button>
  );
};

interface MilestoneNodeProps {
  milestone: Milestone;
  showSubtasks: boolean;
  onAddSubtask: (milestoneId: string, taskName?: string) => void;
  onAddSequence: (milestoneId: string) => void;
  onAddPrevious: (milestoneId: string) => void;
  onAddParallel: (milestoneId: string) => void;
  onEditSubtask: (milestoneId: string, subtaskIndex: number) => void;
  onReorderSubtasks?: (milestoneId: string, startIndex: number, endIndex: number) => void;
  onUpdateName: (milestoneId: string, newName: string) => void;
  onDeleteMilestone: (milestoneId: string) => void;
  onMove: (id: string, x: number, y: number, withSubtree: boolean) => void;
  onBrainstorm: (milestoneId: string) => void;
  onHover: (milestoneId: string | null) => void;
  
  // Linking props
  onStartLinking: (milestoneId: string) => void;
  onCompleteLinking: (milestoneId: string) => void;
  onRemoveLink: (otherId: string, type: 'parent' | 'child') => void;
  parents: { id: string, name: string }[];
  children: { id: string, name: string }[];
  isLinkingMode: boolean;
  isSource: boolean;

  targetDate?: Date;
  dateFormat: 'DD/MM/YY' | 'MM/DD/YY';
  onClick: () => void;
  settings: AppSettings;
  projectName: string;
  projectTimeUnit: string;
  duration: number;
  isCritical?: boolean;
}

export const MilestoneNode: React.FC<MilestoneNodeProps> = ({
  milestone,
  showSubtasks,
  onAddSubtask,
  onAddSequence,
  onAddPrevious,
  onAddParallel,
  onEditSubtask,
  onReorderSubtasks,
  onUpdateName,
  onDeleteMilestone,
  onMove,
  onBrainstorm,
  onHover,
  onStartLinking,
  onCompleteLinking,
  onRemoveLink,
  parents,
  children,
  isLinkingMode,
  isSource,
  targetDate,
  dateFormat,
  onClick,
  settings,
  projectName,
  projectTimeUnit,
  duration,
  isCritical
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [tempName, setTempName] = useState(milestone.name);
  const [isAddingTask, setIsAddingTask] = useState(false);
  const [newTaskName, setNewTaskName] = useState('');
  const newTaskInputRef = useRef<HTMLInputElement>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [showLinkMenu, setShowLinkMenu] = useState(false);
  const [draggedTaskIdx, setDraggedTaskIdx] = useState<number | null>(null);
  const [dragOverTaskIdx, setDragOverTaskIdx] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const linkMenuRef = useRef<HTMLDivElement>(null);

  // Dragging state
  const [isDragging, setIsDragging] = useState(false);
  const [currentPos, setCurrentPos] = useState({ x: milestone.x || 0, y: milestone.y || 0 });
  const dragStartMouse = useRef({ x: 0, y: 0 });
  const dragStartNode = useRef({ x: 0, y: 0 });

  // Sync prop position changes when not dragging (e.g. auto layout update)
  useEffect(() => {
    if (!isDragging) {
      setCurrentPos({ x: milestone.x || 0, y: milestone.y || 0 });
    }
  }, [milestone.x, milestone.y, isDragging]);

  useEffect(() => {
    if (isAddingTask && newTaskInputRef.current) {
      newTaskInputRef.current.focus();
    }
  }, [isAddingTask]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  // Close link menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (linkMenuRef.current && !linkMenuRef.current.contains(event.target as Node)) {
        setShowLinkMenu(false);
      }
    };
    if (showLinkMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showLinkMenu]);

  const formatDate = (date: Date | number | undefined) => {
    if (!date) return 'N/A';
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = String(d.getFullYear()).slice(-2);
    return dateFormat === 'DD/MM/YY' ? `${day}/${month}/${year}` : `${month}/${day}/${year}`;
  };

  const handleBlur = () => {
    setIsEditing(false);
    if (tempName.trim() && tempName !== milestone.name) {
      onUpdateName(milestone.id, tempName);
    } else {
      setTempName(milestone.name);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleBlur();
    if (e.key === 'Escape') {
      setIsEditing(false);
      setTempName(milestone.name);
    }
  };

  const handleBrainstorm = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsThinking(true);
    await onBrainstorm(milestone.id);
    setIsThinking(false);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (isLinkingMode || e.button !== 0 || isEditing || showLinkMenu) return;
    
    e.stopPropagation(); // Prevent canvas panning
    
    setIsDragging(true);
    dragStartMouse.current = { x: e.clientX, y: e.clientY };
    dragStartNode.current = { x: currentPos.x, y: currentPos.y };
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - dragStartMouse.current.x;
      const dy = e.clientY - dragStartMouse.current.y;
      setCurrentPos({
        x: dragStartNode.current.x + dx,
        y: dragStartNode.current.y + dy
      });
    };

    const handleMouseUp = (e: MouseEvent) => {
      setIsDragging(false);
      const dx = e.clientX - dragStartMouse.current.x;
      const dy = e.clientY - dragStartMouse.current.y;
      
      // If moved more than a few pixels, consider it a drag operation
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        onMove(milestone.id, dragStartNode.current.x + dx, dragStartNode.current.y + dy, e.shiftKey);
      } else {
        // Otherwise treat as click (reset position to snap back if needed, though usually same)
        setCurrentPos({ x: milestone.x || 0, y: milestone.y || 0 });
        if (!isLinkingMode) onClick();
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, milestone.id, onMove, isLinkingMode, onClick, milestone.x, milestone.y]);

  const handleClick = (e: React.MouseEvent) => {
    if (isLinkingMode) {
      e.stopPropagation();
      if (!isSource) {
        onCompleteLinking(milestone.id);
      }
    }
    // Normal click is handled via mouseUp to distinguish from drag
  };

  const subtasks = milestone.subtasks || [];
  const completedTasksCount = useMemo(() => {
    return subtasks.filter(s => s.status === 'Complete').length;
  }, [subtasks]);
  const isComplete = subtasks.length > 0 && completedTasksCount === subtasks.length;

  // 1. Calculate Hours Worked & Estimated across milestone subtasks
  const effortStats = useMemo(() => {
    let totalWorkedHours = 0;
    let totalEstHours = 0;

    subtasks.forEach(s => {
      // Estimated effort in hours
      const taskEst = s.estimatedTime ?? 0;
      const unit = s.timeUnit || projectTimeUnit || 'days';
      let estHours = 0;
      if (unit === 'hours') {
        estHours = taskEst;
      } else if (unit === 'weeks') {
        estHours = taskEst * 40;
      } else {
        estHours = taskEst * 8; // days
      }
      totalEstHours += estHours;

      // Tracked / worked effort in hours
      let workedHours = 0;
      let recordedActual = (s.actualTime !== undefined && s.actualTime > 0) ? s.actualTime : 0;

      // Rule: if a task is complete and has estimated effort but no actual effort worked recorded (or it is 0),
      // add the estimated effort to the tracked effort complete on the milestone indicator
      if (s.status === 'Complete' && recordedActual === 0 && (!s.todayLoggedHours || s.todayLoggedHours === 0) && taskEst > 0) {
        recordedActual = taskEst;
      }

      if (recordedActual > 0) {
        if (unit === 'hours') {
          workedHours = recordedActual;
        } else if (unit === 'weeks') {
          workedHours = recordedActual * 40;
        } else {
          workedHours = recordedActual * 8; // days
        }
      } else if (s.todayLoggedHours && s.todayLoggedHours > 0) {
        workedHours = s.todayLoggedHours; // todayLoggedHours is already stored in hours
      }

      totalWorkedHours += workedHours;
    });

    const isDays = projectTimeUnit === 'days';
    const isWeeks = projectTimeUnit === 'weeks';

    let workedVal: number;
    let estVal: number;
    let unitLabel: string;

    if (isDays) {
      workedVal = Math.round((totalWorkedHours / 8) * 10) / 10;
      estVal = Math.round((totalEstHours / 8) * 10) / 10;
      unitLabel = 'd';
    } else if (isWeeks) {
      workedVal = Math.round((totalWorkedHours / 40) * 10) / 10;
      estVal = Math.round((totalEstHours / 40) * 10) / 10;
      unitLabel = 'w';
    } else {
      workedVal = Math.round(totalWorkedHours * 10) / 10;
      estVal = Math.round(totalEstHours * 10) / 10;
      unitLabel = 'h';
    }

    const percentComplete = estVal > 0 ? Math.round((workedVal / estVal) * 100) : 0;

    return {
      totalWorkedHours: Math.round(totalWorkedHours * 10) / 10,
      totalEstHours: Math.round(totalEstHours * 10) / 10,
      workedVal,
      estVal,
      unitLabel,
      workedDisplay: `${workedVal}${unitLabel}`,
      estDisplay: `${estVal}${unitLabel}`,
      percentComplete
    };
  }, [subtasks, projectTimeUnit]);

  // 2. Calculate Maximum Due Date of Tasks due in the milestone
  const maxDueDate = useMemo(() => {
    const taskDueDates = subtasks
      .map(s => s.dueDate)
      .filter((d): d is number => typeof d === 'number' && !isNaN(d) && d > 0);
    
    if (taskDueDates.length === 0) return null;
    return Math.max(...taskDueDates);
  }, [subtasks]);

  // 3. Status Badge information for Due Date
  const dueBadgeInfo = useMemo(() => {
    if (isComplete) {
      const compDate = milestone.completedAt || maxDueDate || targetDate;
      return {
        label: `Done ${compDate ? formatDate(compDate) : ''}`,
        shortLabel: `Done ${compDate ? formatDate(compDate) : ''}`,
        isCompleted: true,
        isOverdue: false,
        isDueToday: false,
        hasTaskDueDate: !!maxDueDate,
        tooltip: `Milestone complete! All ${subtasks.length} tasks finished.`
      };
    }

    const effectiveDate = maxDueDate || (targetDate ? targetDate.getTime() : null);
    if (!effectiveDate) return null;

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const isDueToday = effectiveDate >= startOfToday.getTime() && effectiveDate <= endOfToday.getTime();
    const isOverdue = effectiveDate < startOfToday.getTime();

    const formatted = formatDate(effectiveDate);
    const prefix = isOverdue ? 'Overdue' : isDueToday ? 'Due Today' : maxDueDate ? 'Due' : 'Target';

    return {
      label: `${prefix} ${formatted}`,
      shortLabel: `${prefix} ${formatted}`,
      isCompleted: false,
      isOverdue,
      isDueToday,
      hasTaskDueDate: !!maxDueDate,
      tooltip: maxDueDate 
        ? `Milestone completion deadline (latest task due date: ${formatted})`
        : `Timeline projected target: ${formatted}`
    };
  }, [maxDueDate, targetDate, isComplete, milestone.completedAt, subtasks.length, dateFormat]);

  return (
    <div 
      className={`absolute flex flex-col items-center group z-10 transition-opacity ${isLinkingMode && !isSource ? 'opacity-90 hover:opacity-100' : ''}`}
      style={{ left: currentPos.x, top: currentPos.y, transform: 'translate(-50%, -50%)', cursor: isDragging ? 'grabbing' : 'auto' }}
      onMouseEnter={() => onHover(milestone.id)}
      onMouseLeave={() => onHover(null)}
    >
      <div className="mb-2 h-7 flex flex-col items-center justify-center">
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            className="text-sm font-semibold text-slate-900 bg-white border border-indigo-300 rounded px-2 py-0.5 shadow-sm outline-none focus:ring-2 focus:ring-indigo-500 min-w-[120px]"
            value={tempName}
            onChange={(e) => setTempName(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
        ) : (
          <div 
            onClick={(e) => { e.stopPropagation(); setIsEditing(true); }}
            className="flex items-center gap-1.5 cursor-pointer hover:bg-white hover:shadow-sm px-2 py-0.5 rounded-full transition-all group/name"
          >
            <span className="text-sm font-semibold text-slate-700 whitespace-nowrap">
              {milestone.name}
            </span>
            <Edit2 size={10} className="text-slate-400 opacity-0 group-hover/name:opacity-100 transition-opacity" />
          </div>
        )}
      </div>
      
      {/* Wrapper for Circle and Buttons */}
      <div className="relative z-50 group/circle">
        
        {/* The Circle - Draggable Target */}
        <div 
          className={`rounded-full bg-white shadow-xl ring-2 transition-all duration-300 active:scale-95 
            ${isCritical ? 'ring-4 ring-red-500' : ''}
            ${isThinking ? 'ring-indigo-400 animate-pulse' : ''}
            ${isLinkingMode && isSource ? 'ring-4 ring-indigo-500 scale-110' : ''}
            ${isLinkingMode && !isSource ? 'ring-slate-100 hover:ring-indigo-400 hover:scale-110' : 'ring-slate-100 group-hover:ring-indigo-300 group-hover:scale-110'}
            ${isDragging ? 'cursor-grabbing scale-105 shadow-2xl ring-indigo-400' : 'cursor-grab'}
          `}
          onMouseDown={handleMouseDown}
          onClick={handleClick}
        >
          <MilestonePieChart subtasks={subtasks} size={100} />
          
          {/* Drag Handle Indicator on Hover */}
          {!isLinkingMode && !isDragging && !showLinkMenu && (
            <div className="absolute inset-0 rounded-full bg-black/0 group-hover:bg-black/5 flex items-center justify-center transition-colors pointer-events-none">
               <Move size={20} className="text-white opacity-0 group-hover:opacity-50" />
            </div>
          )}

          {/* Visual indicator for valid drop target during linking */}
          {isLinkingMode && !isSource && (
            <div className="absolute inset-0 rounded-full bg-indigo-500/10 animate-pulse pointer-events-none" />
          )}
        </div>

        {/* Floating Tooltip for Timeline */}
        {!isLinkingMode && !isDragging && !showLinkMenu && (
          <div className="absolute -top-14 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] px-2.5 py-1.5 rounded-lg opacity-0 group-hover/circle:opacity-100 transition-opacity whitespace-nowrap z-50 pointer-events-none flex flex-col items-center shadow-xl">
            <div className="flex items-center gap-1.5">
              <Calendar size={11} className="text-indigo-400" />
              <span>{dueBadgeInfo?.label || `Target: ${formatDate(targetDate)}`}</span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-slate-300">
              <Clock size={11} className="text-emerald-400" />
              <span>Effort: {effortStats.workedDisplay} / {effortStats.estDisplay} ({effortStats.percentComplete}%)</span>
            </div>
            {isComplete && milestone.completedAt && (
              <div className="flex items-center gap-1 mt-0.5 text-emerald-400">
                <CalendarCheck size={11} />
                <span>Finished: {formatDate(milestone.completedAt)}</span>
              </div>
            )}
            <div className="absolute top-full left-1/2 -translate-x-1/2 border-8 border-transparent border-t-slate-900" />
          </div>
        )}

        {/* Quick Actions Panel - Hide during linking mode and dragging */}
        {!isLinkingMode && !isDragging && (
          <div className={`absolute left-full top-1/2 -translate-y-1/2 pl-3 flex flex-col gap-1.5 transition-all transform duration-300 z-50 ${showLinkMenu ? 'opacity-100 translate-x-1' : 'opacity-0 group-hover/circle:opacity-100 group-hover/circle:translate-x-1'}`}>
            <button 
              onClick={handleBrainstorm}
              disabled={isThinking}
              className="p-2 bg-gradient-to-tr from-amber-400 to-amber-500 text-white rounded-full shadow-lg hover:from-amber-500 hover:to-amber-600 active:scale-90 transition-all border border-amber-300/50"
              title="AI Brainstorm Subtasks"
            >
              <Wand2 size={14} className={`pointer-events-none ${isThinking ? 'animate-spin' : ''}`} />
            </button>
            <button 
              onClick={(e) => { e.stopPropagation(); onAddPrevious(milestone.id); }}
              className="p-2 bg-blue-600 text-white rounded-full shadow-lg hover:bg-blue-700 active:scale-90 transition-all border border-blue-500"
              title="Previous Step"
            >
              <ChevronLeft size={14} className="pointer-events-none" />
            </button>
            <button 
              onClick={(e) => { e.stopPropagation(); onAddSequence(milestone.id); }}
              className="p-2 bg-blue-600 text-white rounded-full shadow-lg hover:bg-blue-700 active:scale-90 transition-all border border-blue-500"
              title="Next Step"
            >
              <ChevronRight size={14} className="pointer-events-none" />
            </button>
            <button 
              onClick={(e) => { e.stopPropagation(); onAddParallel(milestone.id); }}
              className="p-2 bg-indigo-600 text-white rounded-full shadow-lg hover:bg-indigo-700 active:scale-90 transition-all border border-indigo-500"
              title="Parallel Step"
            >
              <Plus size={14} className="pointer-events-none" />
            </button>
            <div className="relative">
              <button 
                onClick={(e) => { 
                    e.stopPropagation();
                    setShowLinkMenu(!showLinkMenu);
                }}
                className={`p-2 rounded-full shadow-lg active:scale-90 transition-all border ${showLinkMenu ? 'bg-violet-700 text-white border-violet-800' : 'bg-violet-600 text-white hover:bg-violet-700 border-violet-500'}`}
                title="Manage Links"
              >
                {showLinkMenu ? <X size={14} /> : <LinkIcon size={14} />}
              </button>
              
              {/* Link Management Menu */}
              {showLinkMenu && (
                <div 
                  ref={linkMenuRef}
                  className="absolute left-full top-0 ml-3 bg-white rounded-xl shadow-xl border border-slate-200 p-2 min-w-[200px] z-[100] animate-in slide-in-from-left-2 fade-in duration-200"
                  onMouseDown={(e) => e.stopPropagation()} 
                >
                   <button 
                     onClick={(e) => {
                       e.stopPropagation();
                       setShowLinkMenu(false);
                       onStartLinking(milestone.id);
                     }}
                     className="w-full flex items-center gap-2 px-3 py-2 text-xs font-bold text-violet-600 hover:bg-violet-50 rounded-lg transition-colors mb-1"
                   >
                     <Plus size={14} /> Add New Link
                   </button>
                   
                   {(parents.length > 0 || children.length > 0) && <div className="h-px bg-slate-100 my-1" />}
                   
                   {/* Parents (Incoming) */}
                   {parents.length > 0 && (
                     <div className="mb-2">
                       <div className="text-[9px] font-black text-slate-400 uppercase tracking-wider px-2 py-1">Incoming (Parents)</div>
                       {parents.map(p => (
                         <div key={p.id} className="flex items-center justify-between px-2 py-1.5 hover:bg-slate-50 rounded-lg group/item">
                           <div className="flex items-center gap-2 text-xs text-slate-600 truncate max-w-[120px]">
                             <ArrowLeft size={10} className="text-slate-400 shrink-0" />
                             <span className="truncate" title={p.name}>{p.name}</span>
                           </div>
                           <button 
                             onClick={() => onRemoveLink(p.id, 'parent')}
                             className="text-slate-300 hover:text-red-500 transition-colors"
                             title="Remove Link"
                           >
                             <Trash2 size={12} />
                           </button>
                         </div>
                       ))}
                     </div>
                   )}

                   {/* Children (Outgoing) */}
                   {children.length > 0 && (
                     <div>
                       <div className="text-[9px] font-black text-slate-400 uppercase tracking-wider px-2 py-1">Outgoing (Children)</div>
                       {children.map(c => (
                         <div key={c.id} className="flex items-center justify-between px-2 py-1.5 hover:bg-slate-50 rounded-lg group/item">
                           <div className="flex items-center gap-2 text-xs text-slate-600 truncate max-w-[120px]">
                             <ArrowRight size={10} className="text-slate-400 shrink-0" />
                             <span className="truncate" title={c.name}>{c.name}</span>
                           </div>
                           <button 
                             onClick={() => onRemoveLink(c.id, 'child')}
                             className="text-slate-300 hover:text-red-500 transition-colors"
                             title="Remove Link"
                           >
                             <Trash2 size={12} />
                           </button>
                         </div>
                       ))}
                     </div>
                   )}
                </div>
              )}
            </div>

            <button 
              onClick={(e) => { 
                  e.preventDefault();
                  e.stopPropagation(); 
                  onDeleteMilestone(milestone.id); 
              }}
              className="p-2 bg-red-100 text-red-600 rounded-full shadow-lg hover:bg-red-200 active:scale-90 transition-all border border-red-200"
              title="Delete Milestone"
            >
              <Trash2 size={14} className="pointer-events-none" />
            </button>
          </div>
        )}
      </div>

      {/* Prominent Milestone Node Badges (Directly on the milestone node) */}
      {!isLinkingMode && (
        <div className="mt-2 flex flex-col items-center gap-1 max-w-[150px] text-center select-none z-10 pointer-events-auto">
          {/* Max Task Due Date Badge */}
          {dueBadgeInfo && (
            <div 
              className={`flex items-center gap-1 text-[10px] font-black px-2.5 py-0.5 rounded-full border shadow-xs transition-all ${
                dueBadgeInfo.isCompleted
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                  : dueBadgeInfo.isOverdue
                    ? 'bg-rose-50 text-rose-700 border-rose-300 ring-1 ring-rose-200 animate-pulse'
                    : dueBadgeInfo.isDueToday
                      ? 'bg-amber-50 text-amber-800 border-amber-300 ring-1 ring-amber-200'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
              title={dueBadgeInfo.tooltip}
            >
              <Calendar size={11} className={dueBadgeInfo.isCompleted ? 'text-emerald-600' : dueBadgeInfo.isOverdue ? 'text-rose-600' : dueBadgeInfo.isDueToday ? 'text-amber-600' : 'text-indigo-500'} />
              <span>{dueBadgeInfo.label}</span>
            </div>
          )}

          {/* Work Effort Indicator (Hours Worked vs Hours Estimated) */}
          <div 
            className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white/95 backdrop-blur-xs border border-slate-200 shadow-xs text-[10px] font-bold text-slate-700 hover:border-indigo-200 transition-colors"
            title={`Total Effort: ${effortStats.workedDisplay} worked / ${effortStats.estDisplay} estimated (${effortStats.percentComplete}% complete)`}
          >
            <Clock size={10} className="text-slate-400 shrink-0" />
            <span className="text-emerald-700 font-black">{effortStats.workedDisplay}</span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-600">{effortStats.estDisplay}</span>
          </div>
        </div>
      )}

      {showSubtasks && !isLinkingMode && !isDragging && (
        <div 
          className="mt-3 w-56 bg-white rounded-xl shadow-xl border border-slate-100 p-2 z-10 animate-in fade-in slide-in-from-top-2 duration-200"
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="border-b border-slate-100 pb-2 px-1 mb-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1">
                <CheckSquare size={11} className="text-indigo-500" />
                <span>Tasks ({completedTasksCount}/{subtasks.length})</span>
              </div>
              {dueBadgeInfo && (
                <div 
                  className={`text-[9px] font-black px-1.5 py-0.5 rounded-md border flex items-center gap-1 ${
                    dueBadgeInfo.isCompleted
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : dueBadgeInfo.isOverdue
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : dueBadgeInfo.isDueToday
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                  title={dueBadgeInfo.tooltip}
                >
                  <Calendar size={9} />
                  <span>{dueBadgeInfo.shortLabel}</span>
                </div>
              )}
            </div>

            {/* Effort Progress Bar & Values */}
            <div className="bg-slate-50 rounded-lg p-1.5 border border-slate-100">
              <div className="flex items-center justify-between text-[10px] font-bold mb-1">
                <span className="text-slate-500 text-[9px] uppercase tracking-wider">Effort:</span>
                <div className="flex items-center gap-1">
                  <span className="text-emerald-700 font-black">{effortStats.workedDisplay}</span>
                  <span className="text-slate-400">/</span>
                  <span className="text-slate-700">{effortStats.estDisplay}</span>
                  <span className="text-[9px] text-slate-400 font-normal">({effortStats.percentComplete}%)</span>
                </div>
              </div>
              <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden flex">
                <div 
                  className="bg-emerald-500 h-full rounded-full transition-all duration-300" 
                  style={{ width: `${Math.min(100, effortStats.percentComplete)}%` }}
                />
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
            {subtasks.map((task, idx) => (
              <div 
                key={task.id} 
                draggable={true}
                onDragStart={(e) => {
                  e.stopPropagation();
                  e.dataTransfer.setData('text/plain', String(idx));
                  e.dataTransfer.effectAllowed = 'move';
                  setDraggedTaskIdx(idx);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverTaskIdx !== idx) {
                    setDragOverTaskIdx(idx);
                  }
                }}
                onDragLeave={(e) => {
                  e.stopPropagation();
                  if (dragOverTaskIdx === idx) {
                    setDragOverTaskIdx(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (draggedTaskIdx !== null && draggedTaskIdx !== idx) {
                    onReorderSubtasks?.(milestone.id, draggedTaskIdx, idx);
                  }
                  setDraggedTaskIdx(null);
                  setDragOverTaskIdx(null);
                }}
                onDragEnd={(e) => {
                  e.stopPropagation();
                  setDraggedTaskIdx(null);
                  setDragOverTaskIdx(null);
                }}
                onClick={(e) => { e.stopPropagation(); onEditSubtask(milestone.id, idx); }}
                className={`text-xs p-2 rounded-lg hover:bg-indigo-50 hover:shadow-sm cursor-pointer flex items-center justify-between group/task transition-all select-none border border-transparent ${
                  task.isImportant ? 'bg-amber-50/80' : 'bg-slate-50'
                } ${
                  draggedTaskIdx === idx ? 'opacity-40 scale-[0.98] ring-2 ring-indigo-300' : ''
                } ${
                  dragOverTaskIdx === idx && draggedTaskIdx !== idx ? 'ring-2 ring-indigo-500 bg-indigo-50/90 shadow-sm border-indigo-200' : ''
                }`}
              >
                <div className="flex items-center gap-1.5 flex-1 min-w-0 pr-1">
                  <div 
                    className="text-slate-300 hover:text-slate-600 cursor-grab active:cursor-grabbing p-0.5 -ml-1 rounded transition-colors shrink-0 group-hover/task:text-slate-400"
                    title="Drag to rearrange task"
                  >
                    <GripVertical size={12} />
                  </div>
                  <div className="flex flex-col flex-1 min-w-0 pr-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {task.displayId && (
                          <span className="text-[8px] font-black text-indigo-600 bg-indigo-50 px-1 rounded border border-indigo-100 shrink-0">
                            {task.displayId}
                          </span>
                        )}
                        <span className="font-semibold truncate text-slate-800">{task.name}</span>
                      </div>
                      {task.link && (
                        <a 
                          href={task.link.startsWith('http') ? task.link : `https://${task.link}`} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="ml-2 p-1 text-indigo-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-all"
                          title="Open Resource Link"
                        >
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className={`text-[9px] flex items-center gap-1 ${task.role && !task.assignedTo ? 'text-amber-600 font-bold' : 'text-slate-500'}`} title={task.role ? `Role: ${task.role}${task.assignedTo ? ` | Assigned: ${task.assignedTo}` : ''}` : `Assigned: ${task.assignedTo || 'Unassigned'}`}>
                        <User size={9} className={task.role && !task.assignedTo ? 'text-amber-500' : ''} /> {task.role ? `[${task.role}] ` : ''}{task.assignedTo || (task.role ? '' : 'Unassigned')}
                      </span>
                      {task.dueDate && (
                          <span className={`text-[9px] flex items-center gap-0.5 ${task.status !== 'Complete' && task.dueDate < Date.now() ? 'text-rose-600 font-bold' : 'text-slate-500'}`} title={`Due Date: ${formatDate(task.dueDate)}`}>
                             <Calendar size={8} />
                             <span>{formatDate(task.dueDate)}</span>
                          </span>
                      )}
                      {(task.estimatedTime !== undefined || task.actualTime !== undefined) && (
                          <span className="text-[9px] text-slate-500 flex items-center gap-0.5" title={`Effort: ${task.actualTime || (task.status === 'Complete' ? task.estimatedTime : 0) || 0} worked / ${task.estimatedTime || 0} estimated`}>
                             <Clock size={8} className="text-slate-400" />
                             <span>{task.actualTime || (task.status === 'Complete' ? task.estimatedTime : 0) || 0}/{task.estimatedTime || 0}{task.timeUnit ? task.timeUnit[0] : (projectTimeUnit ? projectTimeUnit[0] : 'd')}</span>
                          </span>
                      )}
                      {task.isImportant && (
                          <AlertTriangle size={8} className="text-amber-500 fill-amber-500" />
                      )}
                      {task.checklist && task.checklist.length > 0 && (
                          <span className="text-[9px] text-slate-400 flex items-center gap-0.5" title="Checklist">
                              <CheckSquare size={8} />
                              {task.checklist.filter(c => c.completed).length}/{task.checklist.length}
                          </span>
                      )}
                      {task.commentHistory && task.commentHistory.length > 0 && (
                          <span className="text-[9px] font-bold text-slate-500 bg-slate-100 px-1 py-0.2 rounded flex items-center gap-0.5" title={`${task.commentHistory.length} comment${task.commentHistory.length > 1 ? 's' : ''}`}>
                              <MessageSquare size={8} className="text-indigo-500" />
                              {task.commentHistory.length}
                          </span>
                      )}
                      {/* Email Button - Conditionally rendered if assignee has email */} 
                      <TaskEmailButton 
                        task={task} 
                        settings={settings} 
                        projectName={projectName} 
                        milestoneName={milestone.name} 
                        formatDate={formatDate}
                      />
                    </div>
                    {task.status === 'Complete' && task.completedAt && (
                      <span className="text-[8px] text-emerald-600 font-medium">Done {formatDate(task.completedAt)}</span>
                    )}
                  </div>
                </div>
                <div 
                  className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm border border-white" 
                  style={{ backgroundColor: getStatusBorderColor(task.status) }} 
                />
              </div>
            ))}
            {isAddingTask ? (
              <div 
                className="mt-1 flex items-center gap-2 p-1.5 bg-white border-2 border-indigo-200 rounded-lg shadow-sm relative z-[100]"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <input
                  ref={newTaskInputRef}
                  type="text"
                  value={newTaskName}
                  onChange={(e) => setNewTaskName(e.target.value)}
                  placeholder="Task name... (Enter to add)"
                  className="flex-1 bg-transparent text-[10px] font-bold text-slate-700 outline-none placeholder:text-slate-300"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newTaskName.trim()) {
                      e.preventDefault();
                      onAddSubtask(milestone.id, newTaskName.trim());
                      setNewTaskName('');
                    } else if (e.key === 'Escape') {
                      setIsAddingTask(false);
                      setNewTaskName('');
                    }
                  }}
                  onBlur={() => {
                    if (newTaskName.trim()) {
                      onAddSubtask(milestone.id, newTaskName.trim());
                    }
                    setIsAddingTask(false);
                    setNewTaskName('');
                  }}
                />
              </div>
            ) : (
              <button 
                onClick={(e) => { 
                  e.stopPropagation(); 
                  setIsAddingTask(true);
                }}
                className="mt-1 w-full py-1.5 border border-dashed border-slate-200 rounded-lg text-[10px] text-slate-400 font-bold hover:border-indigo-300 hover:text-indigo-500 transition-colors flex items-center justify-center gap-1"
              >
                <Plus size={10} /> NEW TASK
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
