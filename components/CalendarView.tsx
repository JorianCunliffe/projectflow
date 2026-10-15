import React, { useState, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Calendar as CalendarIcon,
  Filter,
  CheckCircle2,
  Clock,
  AlertCircle,
  ExternalLink,
  User,
  Layers,
  Search,
  X,
  Sparkles,
  CalendarDays
} from 'lucide-react';
import { Project, ScratchTask, AppSettings, Subtask } from '../types';
import {
  CalendarEvent,
  extractCalendarEvents,
  toDateStr,
  fromDateStr,
  isSameDay,
  downloadIcsFile,
  getGoogleCalendarUrl
} from '../lib/calendarUtils';
import { getStatusBorderColor } from '../constants';

interface CalendarViewProps {
  projects: Project[];
  scratchTasks?: ScratchTask[];
  settings: AppSettings;
  currentUser?: any;
  onUpdateSubtask: (
    projectId: string,
    milestoneId: string,
    subtaskIndex: number,
    updates: Partial<Subtask>
  ) => void;
  onLogActivity: (
    projectId: string,
    taskId: string,
    taskName: string,
    action: 'created' | 'updated' | 'deleted' | 'comment',
    details?: string,
    raci?: { responsible?: string; accountable?: string; consulted?: string[]; informed?: string[] }
  ) => void;
  onTaskClick?: (projectId: string, milestoneId: string, subtaskIndex: number) => void;
  formatDate: (date: Date | number | undefined) => string;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  projects,
  scratchTasks = [],
  settings,
  currentUser: _currentUser,
  onUpdateSubtask,
  onLogActivity,
  onTaskClick,
  formatDate
}) => {
  // Navigation & View Mode
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>('month');

  // Filtering State
  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [memberFilter, setMemberFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'open' | 'overdue' | 'complete'>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'tasks' | 'milestones'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected Day Popover (for month view "+X more")
  const [dayPopoverDate, setDayPopoverDate] = useState<string | null>(null);

  // Google Calendar Export modal
  const [showExportModal, setShowExportModal] = useState<boolean>(false);

  // 1. Extract all events from projects and scratch tasks
  const allEvents = useMemo(() => {
    return extractCalendarEvents(projects, scratchTasks, settings);
  }, [projects, scratchTasks, settings]);

  // 2. Filter events
  const filteredEvents = useMemo(() => {
    return allEvents.filter(ev => {
      // Project filter
      if (projectFilter !== 'ALL' && ev.projectId !== projectFilter) {
        return false;
      }

      // Member filter
      if (memberFilter !== 'ALL') {
        if (memberFilter === 'Unassigned' && ev.assignedTo) return false;
        if (memberFilter !== 'Unassigned' && ev.assignedTo !== memberFilter) return false;
      }

      // Status filter
      if (statusFilter === 'open' && ev.isComplete) return false;
      if (statusFilter === 'complete' && !ev.isComplete) return false;
      if (statusFilter === 'overdue' && !ev.isOverdue) return false;

      // Type filter
      if (typeFilter === 'tasks' && ev.type === 'milestone') return false;
      if (typeFilter === 'milestones' && ev.type !== 'milestone') return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = ev.title.toLowerCase().includes(q);
        const matchesProject = ev.projectName.toLowerCase().includes(q);
        const matchesAssignee = (ev.assignedTo || '').toLowerCase().includes(q);
        const matchesMilestone = (ev.milestoneName || '').toLowerCase().includes(q);
        if (!matchesTitle && !matchesProject && !matchesAssignee && !matchesMilestone) {
          return false;
        }
      }

      return true;
    });
  }, [allEvents, projectFilter, memberFilter, statusFilter, typeFilter, searchQuery]);

  // Map events by date string (YYYY-MM-DD) for high-speed cell rendering
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    filteredEvents.forEach(ev => {
      const list = map.get(ev.dateStr) || [];
      list.push(ev);
      map.set(ev.dateStr, list);
    });
    return map;
  }, [filteredEvents]);

  // Date navigation handlers
  const handlePrev = () => {
    const next = new Date(currentDate);
    if (viewMode === 'month') {
      next.setMonth(next.getMonth() - 1);
    } else if (viewMode === 'week') {
      next.setDate(next.getDate() - 7);
    } else {
      next.setDate(next.getDate() - 1);
    }
    setCurrentDate(next);
  };

  const handleNext = () => {
    const next = new Date(currentDate);
    if (viewMode === 'month') {
      next.setMonth(next.getMonth() + 1);
    } else if (viewMode === 'week') {
      next.setDate(next.getDate() + 7);
    } else {
      next.setDate(next.getDate() + 1);
    }
    setCurrentDate(next);
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  // Header Title computation
  const headerTitle = useMemo(() => {
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const year = currentDate.getFullYear();
    const month = monthNames[currentDate.getMonth()];

    if (viewMode === 'month') {
      return `${month} ${year}`;
    }

    if (viewMode === 'week') {
      // Find start of week (Monday)
      const day = currentDate.getDay();
      const diff = currentDate.getDate() - day + (day === 0 ? -6 : 1);
      const startOfWeek = new Date(currentDate);
      startOfWeek.setDate(diff);

      const endOfWeek = new Date(startOfWeek);
      endOfWeek.setDate(startOfWeek.getDate() + 6);

      const startMonth = monthNames[startOfWeek.getMonth()].slice(0, 3);
      const endMonth = monthNames[endOfWeek.getMonth()].slice(0, 3);

      if (startOfWeek.getMonth() === endOfWeek.getMonth()) {
        return `${startMonth} ${startOfWeek.getDate()} – ${endOfWeek.getDate()}, ${year}`;
      }
      return `${startMonth} ${startOfWeek.getDate()} – ${endMonth} ${endOfWeek.getDate()}, ${year}`;
    }

    // Day View
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return `${dayNames[currentDate.getDay()]}, ${month} ${currentDate.getDate()}, ${year}`;
  }, [currentDate, viewMode]);

  // Handle Event Status Toggling directly from Calendar
  const handleEventStatusToggle = (ev: CalendarEvent, e: React.MouseEvent) => {
    e.stopPropagation();
    if (ev.type === 'task' && ev.projectId && ev.milestoneId && ev.subtaskIndex !== undefined) {
      const newStatus = ev.isComplete ? 'Not started' : 'Complete';
      const completedAt = newStatus === 'Complete' ? Date.now() : undefined;
      onUpdateSubtask(ev.projectId, ev.milestoneId, ev.subtaskIndex, {
        status: newStatus,
        completedAt
      });
      onLogActivity(
        ev.projectId,
        ev.id,
        ev.title,
        'updated',
        `Status updated to "${newStatus}" from Calendar`,
        { responsible: ev.assignedTo }
      );
    }
  };

  // Handle Event Click to open canonical EditTaskModal
  const handleEventClick = (ev: CalendarEvent) => {
    if (ev.type === 'task' && ev.projectId && ev.milestoneId && ev.subtaskIndex !== undefined) {
      onTaskClick?.(ev.projectId, ev.milestoneId, ev.subtaskIndex);
    }
  };

  // Export current filtered events as RFC 5545 iCal file
  const handleExportIcs = () => {
    const projName = projectFilter !== 'ALL'
      ? projects.find(p => p.id === projectFilter)?.name?.replace(/[^a-zA-Z0-9]/g, '_')
      : 'all-projects';
    const filename = `projectflow_${projName}_schedule.ics`;
    downloadIcsFile(filteredEvents, filename);
  };

  // -------------------------------------------------------------
  // MONTH VIEW CALCULATION
  // -------------------------------------------------------------
  const monthCalendarGrid = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    // Days from previous month to align to Monday (1 = Mon, ... 0 = Sun)
    let startDayOfWeek = firstDayOfMonth.getDay();
    // Normalize so Monday is index 0
    startDayOfWeek = startDayOfWeek === 0 ? 6 : startDayOfWeek - 1;

    const cells: { date: Date; dateStr: string; isCurrentMonth: boolean; isToday: boolean }[] = [];

    // Previous month padding
    const prevMonthLastDate = new Date(year, month, 0).getDate();
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthLastDate - i);
      cells.push({
        date: d,
        dateStr: toDateStr(d),
        isCurrentMonth: false,
        isToday: isSameDay(d, new Date())
      });
    }

    // Current month days
    for (let d = 1; d <= lastDayOfMonth.getDate(); d++) {
      const cellDate = new Date(year, month, d);
      cells.push({
        date: cellDate,
        dateStr: toDateStr(cellDate),
        isCurrentMonth: true,
        isToday: isSameDay(cellDate, new Date())
      });
    }

    // Next month padding to fill remaining row cells (multiple of 7)
    const remaining = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      const cellDate = new Date(year, month + 1, d);
      cells.push({
        date: cellDate,
        dateStr: toDateStr(cellDate),
        isCurrentMonth: false,
        isToday: isSameDay(cellDate, new Date())
      });
    }

    return cells;
  }, [currentDate]);

  // -------------------------------------------------------------
  // WEEK VIEW CALCULATION
  // -------------------------------------------------------------
  const weekDays = useMemo(() => {
    const day = currentDate.getDay();
    const diff = currentDate.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(currentDate);
    monday.setDate(diff);

    const days: { date: Date; dateStr: string; dayName: string; isToday: boolean }[] = [];
    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      days.push({
        date: d,
        dateStr: toDateStr(d),
        dayName: dayLabels[i],
        isToday: isSameDay(d, new Date())
      });
    }

    return days;
  }, [currentDate]);

  // -------------------------------------------------------------
  // DAY VIEW EVENTS
  // -------------------------------------------------------------
  const currentDayEvents = useMemo(() => {
    const dateStr = toDateStr(currentDate);
    return eventsByDate.get(dateStr) || [];
  }, [eventsByDate, currentDate]);

  // Overdue events that were due before this day and are still incomplete
  const priorOverdueEvents = useMemo(() => {
    const dayTimestamp = new Date(currentDate).setHours(0, 0, 0, 0);
    return filteredEvents.filter(ev => {
      return !ev.isComplete && ev.date.getTime() < dayTimestamp;
    });
  }, [filteredEvents, currentDate]);

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-hidden">
      
      {/* TOP CALENDAR CONTROL BAR */}
      <div className="bg-white border-b border-slate-200 px-4 md:px-6 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0 shadow-xs z-10">
        
        {/* Left: Range Navigation & Title */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={handlePrev}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-all cursor-pointer"
              title="Previous Range"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="px-3 py-1 text-xs font-bold text-slate-700 hover:text-indigo-600 hover:bg-white rounded-lg transition-all cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-all cursor-pointer"
              title="Next Range"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <h2 className="text-lg md:text-xl font-black text-slate-900 tracking-tight">
            {headerTitle}
          </h2>

          <span className="text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full hidden sm:inline-block">
            {filteredEvents.length} {filteredEvents.length === 1 ? 'event' : 'events'}
          </span>
        </div>

        {/* Center: View Mode Segmented Controls */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/80 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('month')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'month'
                ? 'bg-white text-indigo-700 shadow-xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarDays size={13} />
            <span>Month</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('week')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'week'
                ? 'bg-white text-indigo-700 shadow-xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers size={13} />
            <span>Week</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('day')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'day'
                ? 'bg-white text-indigo-700 shadow-xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock size={13} />
            <span>Day</span>
          </button>
        </div>

        {/* Right: Export & Integration Actions */}
        <div className="flex items-center gap-2 self-start lg:self-auto flex-wrap">
          <button
            type="button"
            onClick={handleExportIcs}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-xl border border-slate-200/80 shadow-xs transition-all cursor-pointer"
            title="Download iCal (.ics) file importable to Outlook, Apple Calendar, Google Calendar"
          >
            <Download size={13} className="text-slate-500" />
            <span>Export iCal (.ics)</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <CalendarIcon size={13} />
            <span>Google Calendar Sync</span>
          </button>
        </div>

      </div>

      {/* FILTER TOOLBAR */}
      <div className="bg-white/80 backdrop-blur-xs border-b border-slate-200 px-4 md:px-6 py-2.5 flex items-center gap-2.5 overflow-x-auto shrink-0 text-xs">
        
        <div className="flex items-center gap-1.5 text-slate-400 font-bold uppercase text-[10px] shrink-0">
          <Filter size={12} />
          <span>Filters:</span>
        </div>

        {/* Project Selector */}
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none cursor-pointer focus:ring-1 focus:ring-indigo-500 shrink-0"
        >
          <option value="ALL">All Projects</option>
          {projects.filter(p => !p.isArchived).map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>

        {/* Member Selector */}
        <select
          value={memberFilter}
          onChange={(e) => setMemberFilter(e.target.value)}
          className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none cursor-pointer focus:ring-1 focus:ring-indigo-500 shrink-0"
        >
          <option value="ALL">All Team Members</option>
          <option value="Unassigned">Unassigned</option>
          {(settings.people || []).map(person => (
            <option key={person} value={person}>{person}</option>
          ))}
        </select>

        {/* Status Filter */}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none cursor-pointer focus:ring-1 focus:ring-indigo-500 shrink-0"
        >
          <option value="ALL">All Statuses</option>
          <option value="open">Open Tasks Only</option>
          <option value="overdue">Overdue Deadlines</option>
          <option value="complete">Completed Only</option>
        </select>

        {/* Type Filter */}
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as any)}
          className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 outline-none cursor-pointer focus:ring-1 focus:ring-indigo-500 shrink-0"
        >
          <option value="ALL">All Item Types</option>
          <option value="tasks">Tasks Only</option>
          <option value="milestones">Milestones Only</option>
        </select>

        {/* Search Input */}
        <div className="relative ml-auto shrink-0 min-w-[140px] max-w-[200px]">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search calendar..."
            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-7 pr-7 py-1 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:bg-white focus:border-indigo-400"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Reset Filter Button if active */}
        {(projectFilter !== 'ALL' || memberFilter !== 'ALL' || statusFilter !== 'ALL' || typeFilter !== 'ALL' || searchQuery) && (
          <button
            onClick={() => {
              setProjectFilter('ALL');
              setMemberFilter('ALL');
              setStatusFilter('ALL');
              setTypeFilter('ALL');
              setSearchQuery('');
            }}
            className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline shrink-0 cursor-pointer"
          >
            Reset
          </button>
        )}

      </div>

      {/* MAIN VIEW CONTENT AREA */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        
        {/* ============================================================ */}
        {/* 1. MONTH VIEW */}
        {/* ============================================================ */}
        {viewMode === 'month' && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col h-full min-h-[640px]">
            
            {/* Weekday Column Headers */}
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70 text-center font-bold text-slate-500 text-xs py-2.5">
              <div>Mon</div>
              <div>Tue</div>
              <div>Wed</div>
              <div>Thu</div>
              <div>Fri</div>
              <div className="text-slate-400">Sat</div>
              <div className="text-slate-400">Sun</div>
            </div>

            {/* 7-column Grid of Days */}
            <div className="grid grid-cols-7 flex-1 auto-rows-fr divide-x divide-y divide-slate-100">
              {monthCalendarGrid.map((cell) => {
                const dayEvents = eventsByDate.get(cell.dateStr) || [];
                const maxVisible = 3;
                const visibleEvents = dayEvents.slice(0, maxVisible);
                const overflowCount = dayEvents.length - maxVisible;

                return (
                  <div
                    key={cell.dateStr}
                    onClick={() => {
                      setCurrentDate(cell.date);
                      setViewMode('day');
                    }}
                    className={`min-h-[105px] p-1.5 md:p-2 flex flex-col transition-colors cursor-pointer group hover:bg-indigo-50/30 ${
                      !cell.isCurrentMonth
                        ? 'bg-slate-50/40 text-slate-400'
                        : cell.isToday
                          ? 'bg-indigo-50/20'
                          : 'bg-white'
                    }`}
                  >
                    {/* Day Number Header */}
                    <div className="flex items-center justify-between mb-1.5">
                      <span
                        className={`text-xs font-black w-6 h-6 flex items-center justify-center rounded-full transition-all ${
                          cell.isToday
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : cell.isCurrentMonth
                              ? 'text-slate-700 group-hover:text-indigo-600'
                              : 'text-slate-400'
                        }`}
                      >
                        {cell.date.getDate()}
                      </span>

                      {dayEvents.length > 0 && (
                        <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    {/* Events List in Day Cell */}
                    <div className="space-y-1 flex-1 overflow-hidden">
                      {visibleEvents.map((ev) => (
                        <div
                          key={ev.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEventClick(ev);
                          }}
                          className={`px-1.5 py-0.5 rounded text-[11px] font-bold truncate flex items-center gap-1 border transition-all hover:scale-[1.01] ${
                            ev.type === 'milestone'
                              ? 'bg-purple-50 text-purple-800 border-purple-200'
                              : ev.isComplete
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 line-through opacity-75'
                                : ev.isOverdue
                                  ? 'bg-rose-50 text-rose-800 border-rose-300'
                                  : ev.isDueToday
                                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                                    : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                          title={`${ev.title} (${ev.projectName}${ev.assignedTo ? ` · ${ev.assignedTo}` : ''})`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: getStatusBorderColor(ev.status) }}
                          />
                          <span className="truncate flex-1">{ev.title}</span>
                          {ev.assignedTo && (
                            <span className="text-[9px] font-normal text-slate-400 truncate max-w-[45px] shrink-0">
                              {ev.assignedTo}
                            </span>
                          )}
                        </div>
                      ))}

                      {overflowCount > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDayPopoverDate(cell.dateStr);
                          }}
                          className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline px-1 py-0.5 block w-full text-left"
                        >
                          +{overflowCount} more...
                        </button>
                      )}
                    </div>

                  </div>
                );
              })}
            </div>

          </div>
        )}

        {/* ============================================================ */}
        {/* 2. WEEK VIEW */}
        {/* ============================================================ */}
        {viewMode === 'week' && (
          <div className="grid grid-cols-1 md:grid-cols-7 gap-3 min-h-[580px]">
            {weekDays.map((col) => {
              const dayEvents = eventsByDate.get(col.dateStr) || [];
              const isToday = col.isToday;

              return (
                <div
                  key={col.dateStr}
                  className={`bg-white rounded-2xl border p-3 flex flex-col shadow-xs transition-all ${
                    isToday
                      ? 'border-indigo-400 ring-2 ring-indigo-100 bg-indigo-50/10'
                      : 'border-slate-200/90'
                  }`}
                >
                  {/* Column Header */}
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                    <div>
                      <div className="text-[11px] font-bold uppercase text-slate-400">
                        {col.dayName}
                      </div>
                      <div className={`text-base font-black ${isToday ? 'text-indigo-600' : 'text-slate-800'}`}>
                        {col.date.getDate()} {col.date.toLocaleString('default', { month: 'short' })}
                      </div>
                    </div>
                    {dayEvents.length > 0 && (
                      <span className="text-xs font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 tabular-nums">
                        {dayEvents.length}
                      </span>
                    )}
                  </div>

                  {/* Tasks List */}
                  <div className="space-y-2 flex-1 overflow-y-auto pr-0.5">
                    {dayEvents.length === 0 ? (
                      <div className="h-28 flex items-center justify-center text-slate-300 text-xs italic">
                        No events
                      </div>
                    ) : (
                      dayEvents.map((ev) => (
                        <div
                          key={ev.id}
                          onClick={() => handleEventClick(ev)}
                          className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-all hover:shadow-xs group ${
                            ev.type === 'milestone'
                              ? 'bg-purple-50/70 border-purple-200 hover:border-purple-300'
                              : ev.isComplete
                                ? 'bg-emerald-50/50 border-emerald-200 opacity-80'
                                : ev.isOverdue
                                  ? 'bg-rose-50/60 border-rose-300 hover:border-rose-400'
                                  : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1 mb-1">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">
                              {ev.projectName}
                            </span>
                            {ev.type === 'task' && (
                              <button
                                type="button"
                                onClick={(e) => handleEventStatusToggle(ev, e)}
                                className={`text-[10px] font-black px-1.5 py-0.5 rounded transition-colors ${
                                  ev.isComplete
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                              >
                                {ev.isComplete ? 'Done' : 'Mark'}
                              </button>
                            )}
                          </div>

                          <h4 className={`font-bold text-slate-900 leading-snug mb-1.5 ${ev.isComplete ? 'line-through text-slate-400' : ''}`}>
                            {ev.title}
                          </h4>

                          {ev.milestoneName && ev.type !== 'milestone' && (
                            <div className="text-[10px] text-slate-400 mb-1 truncate">
                              / {ev.milestoneName}
                            </div>
                          )}

                          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100/80">
                            {ev.assignedTo ? (
                              <span className="flex items-center gap-1 font-semibold text-slate-600 truncate max-w-[90px]">
                                <User size={10} className="text-slate-400" />
                                {ev.assignedTo}
                              </span>
                            ) : (
                              <span className="text-slate-300 italic">Unassigned</span>
                            )}

                            {ev.estimatedTime !== undefined && (
                              <span className="font-bold tabular-nums text-slate-600">
                                {ev.estimatedTime}{ev.timeUnit ? ev.timeUnit[0] : 'h'}
                              </span>
                            )}
                          </div>

                        </div>
                      ))
                    )}
                  </div>

                </div>
              );
            })}
          </div>
        )}

        {/* ============================================================ */}
        {/* 3. DAY VIEW */}
        {/* ============================================================ */}
        {viewMode === 'day' && (
          <div className="max-w-4xl mx-auto space-y-5">
            
            {/* Day Header Banner */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600">
                  {currentDate.toLocaleDateString(undefined, { weekday: 'long' })}
                </span>
                <h3 className="text-2xl font-black text-slate-900 tracking-tight">
                  {currentDate.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}
                </h3>
                <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
                  <span>{currentDayEvents.length} scheduled</span>
                  <span>·</span>
                  <span>{currentDayEvents.filter(e => e.isComplete).length} completed</span>
                  {priorOverdueEvents.length > 0 && (
                    <>
                      <span>·</span>
                      <span className="text-rose-600 font-bold">{priorOverdueEvents.length} overdue rollovers</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode('month')}
                  className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  Back to Month
                </button>
              </div>
            </div>

            {/* Overdue Rollovers Section (if any past deadlines remain incomplete) */}
            {priorOverdueEvents.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 px-1">
                  <AlertCircle size={15} className="text-rose-600" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-rose-700">
                    Overdue Deadlines Requiring Attention ({priorOverdueEvents.length})
                  </h4>
                </div>

                <div className="space-y-2">
                  {priorOverdueEvents.map((ev) => (
                    <div
                      key={`overdue_${ev.id}`}
                      onClick={() => handleEventClick(ev)}
                      className="bg-rose-50/50 border border-rose-200 rounded-2xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs hover:border-rose-300 transition-all cursor-pointer"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-rose-200 text-rose-800">
                            Overdue
                          </span>
                          <span className="text-xs font-bold text-slate-500">
                            Due {formatDate(ev.date)}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-xs font-bold text-slate-700 truncate max-w-[150px]">
                            {ev.projectName}
                          </span>
                        </div>
                        <h4 className="font-bold text-slate-900 text-sm">{ev.title}</h4>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {ev.assignedTo && (
                          <span className="text-xs font-semibold text-slate-600 flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                            <User size={12} className="text-slate-400" />
                            {ev.assignedTo}
                          </span>
                        )}
                        <a
                          href={getGoogleCalendarUrl(ev)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-white rounded-lg transition-colors border border-transparent hover:border-slate-200"
                          title="Schedule in Google Calendar"
                        >
                          <CalendarIcon size={14} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Current Day Events List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                  Scheduled for {currentDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ({currentDayEvents.length})
                </h4>
              </div>

              {currentDayEvents.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-400">
                  <CheckCircle2 size={32} className="mx-auto text-emerald-500 mb-2 opacity-80" />
                  <p className="text-sm font-bold text-slate-700">No deadlines scheduled for this day.</p>
                  <p className="text-xs text-slate-400 mt-1">Enjoy the breathing room or switch view to explore other dates.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {currentDayEvents.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={() => handleEventClick(ev)}
                      className={`bg-white rounded-2xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs hover:border-slate-300 transition-all cursor-pointer ${
                        ev.isComplete ? 'bg-emerald-50/20 border-emerald-200' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        {ev.type === 'task' && (
                          <button
                            type="button"
                            onClick={(e) => handleEventStatusToggle(ev, e)}
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                              ev.isComplete
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 hover:border-indigo-500 bg-white'
                            }`}
                            title="Toggle Complete"
                          >
                            {ev.isComplete && <CheckCircle2 size={14} />}
                          </button>
                        )}

                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                              {ev.projectName}
                            </span>
                            {ev.milestoneName && (
                              <span className="text-[10px] font-bold text-slate-400 truncate max-w-[150px]">
                                / {ev.milestoneName}
                              </span>
                            )}
                            {ev.type === 'milestone' && (
                              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 border border-purple-200 flex items-center gap-1">
                                <Sparkles size={10} />
                                Milestone Target
                              </span>
                            )}
                            {ev.isDueToday && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                Due Today
                              </span>
                            )}
                          </div>

                          <h4 className={`text-sm font-bold text-slate-900 ${ev.isComplete ? 'line-through text-slate-400' : ''}`}>
                            {ev.title}
                          </h4>

                          {ev.description && (
                            <p className="text-xs text-slate-500 line-clamp-2 mt-1">
                              {ev.description}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Right side details & actions */}
                      <div className="flex items-center gap-3 shrink-0 self-end md:self-center">
                        {ev.assignedTo && (
                          <div className="flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                            <User size={12} className="text-slate-400" />
                            <span>{ev.assignedTo}</span>
                          </div>
                        )}

                        {ev.estimatedTime !== undefined && (
                          <div className="text-xs font-bold text-slate-600 tabular-nums">
                            {ev.estimatedTime} {ev.timeUnit || 'hours'}
                          </div>
                        )}

                        <a
                          href={getGoogleCalendarUrl(ev)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg transition-colors"
                          title="Add this event to Google Calendar"
                        >
                          <ExternalLink size={12} />
                          <span className="hidden sm:inline">Add to GCal</span>
                        </a>
                      </div>

                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>
        )}

      </div>

      {/* ============================================================ */}
      {/* DAY OVERFLOW POPOVER / MODAL */}
      {/* ============================================================ */}
      {dayPopoverDate && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150"
          onClick={() => setDayPopoverDate(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <div className="text-[11px] font-black uppercase text-indigo-600 tracking-wider">
                  Events on
                </div>
                <h3 className="text-lg font-black text-slate-900">
                  {fromDateStr(dayPopoverDate).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDayPopoverDate(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2 py-4 overflow-y-auto flex-1">
              {(eventsByDate.get(dayPopoverDate) || []).map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => {
                    setDayPopoverDate(null);
                    handleEventClick(ev);
                  }}
                  className="p-3 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/20 cursor-pointer transition-all flex items-center justify-between gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-0.5">
                      <span className="font-bold text-slate-600">{ev.projectName}</span>
                      {ev.milestoneName && <span>/ {ev.milestoneName}</span>}
                    </div>
                    <h5 className="font-bold text-slate-900 text-xs truncate">{ev.title}</h5>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {ev.assignedTo && (
                      <span className="text-[10px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                        {ev.assignedTo}
                      </span>
                    )}
                    <a
                      href={getGoogleCalendarUrl(ev)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded"
                      title="Google Calendar"
                    >
                      <ExternalLink size={13} />
                    </a>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setCurrentDate(fromDateStr(dayPopoverDate));
                  setViewMode('day');
                  setDayPopoverDate(null);
                }}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Open Full Day View
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* GOOGLE CALENDAR SYNC MODAL */}
      {/* ============================================================ */}
      {showExportModal && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150"
          onClick={() => setShowExportModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
                  <CalendarIcon size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Calendar Integrations</h3>
                  <p className="text-xs text-slate-400">Sync with Google Calendar, Outlook, or Apple Calendar</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 py-4 text-xs">
              
              {/* Option 1: iCal Export */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="flex items-center justify-between mb-1">
                  <h4 className="font-bold text-slate-900 text-xs">1. Universal iCal (.ics) Download</h4>
                  <span className="text-[10px] font-black uppercase text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">
                    Universal
                  </span>
                </div>
                <p className="text-slate-500 mb-3 text-[11px] leading-relaxed">
                  Download an RFC 5545 `.ics` file containing all {filteredEvents.length} filtered tasks and milestone deadlines. You can open and import this directly into Apple Calendar, Google Calendar, or Microsoft Outlook.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    handleExportIcs();
                    setShowExportModal(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 rounded-xl transition-colors cursor-pointer"
                >
                  <Download size={14} />
                  <span>Download .ics File</span>
                </button>
              </div>

              {/* Option 2: Add to Google Calendar direct link */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                <h4 className="font-bold text-slate-900 text-xs mb-1">2. Direct Google Calendar Links</h4>
                <p className="text-slate-500 text-[11px] leading-relaxed mb-3">
                  Each task and milestone has an <strong>Add to GCal</strong> button that generates a pre-filled event in Google Calendar with title, project metadata, and dates.
                </p>
                {filteredEvents.length > 0 && (
                  <div className="flex items-center gap-2">
                    <a
                      href={getGoogleCalendarUrl(filteredEvents[0])}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 flex items-center justify-center gap-1.5 bg-white hover:bg-slate-100 text-slate-700 font-bold py-2 rounded-xl border border-slate-200 transition-colors text-center"
                    >
                      <ExternalLink size={13} />
                      <span>Next Event: {filteredEvents[0].title.slice(0, 18)}...</span>
                    </a>
                  </div>
                )}
              </div>

            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
