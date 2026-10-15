import { Project, ScratchTask, AppSettings, Subtask } from '../types';

export interface CalendarEvent {
  id: string; // unique event key e.g. `task_${projectId}_${milestoneId}_${subtaskIndex}`
  type: 'task' | 'milestone' | 'scratch';
  title: string;
  projectName: string;
  projectId?: string;
  milestoneId?: string;
  milestoneName?: string;
  subtaskIndex?: number;
  date: Date;
  dateStr: string; // YYYY-MM-DD
  status: string;
  isComplete: boolean;
  isOverdue: boolean;
  isDueToday: boolean;
  assignedTo?: string;
  role?: string;
  description?: string;
  notes?: string;
  displayId?: string;
  estimatedTime?: number;
  actualTime?: number;
  timeUnit?: string;
  isImportant?: boolean;
}

/**
 * Format a Date object to YYYY-MM-DD
 */
export function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parse YYYY-MM-DD to Date at start of day in local time
 */
export function fromDateStr(str: string): Date {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/**
 * Check if two dates represent the exact same calendar day
 */
export function isSameDay(d1: Date, d2: Date): boolean {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

/**
 * Normalizes all project tasks, milestones, and scratchpad items into CalendarEvents
 */
export function extractCalendarEvents(
  projects: Project[],
  scratchTasks: ScratchTask[] = [],
  _settings?: AppSettings
): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStr = toDateStr(today);

  // 1. Process active Projects
  projects
    .filter(p => !p.isArchived)
    .forEach(project => {
      project.milestones.forEach(milestone => {
        const subtasks = milestone.subtasks || [];

        // Track max task due date for Milestone deadline
        let maxDueDate: number | null = null;

        // Process individual Subtasks
        subtasks.forEach((subtask, sIdx) => {
          const isComplete = subtask.status === 'Complete';

          // A. If task has explicit dueDate
          if (subtask.dueDate) {
            const taskDate = new Date(subtask.dueDate);
            const dateStr = toDateStr(taskDate);
            const isDueToday = dateStr === todayStr;
            const isOverdue = !isComplete && taskDate.getTime() < today.getTime();

            if (!maxDueDate || subtask.dueDate > maxDueDate) {
              maxDueDate = subtask.dueDate;
            }

            events.push({
              id: `task_${project.id}_${milestone.id}_${sIdx}`,
              type: 'task',
              title: subtask.name,
              projectName: project.name,
              projectId: project.id,
              milestoneId: milestone.id,
              milestoneName: milestone.name,
              subtaskIndex: sIdx,
              date: taskDate,
              dateStr,
              status: subtask.status || 'Not started',
              isComplete,
              isOverdue,
              isDueToday,
              assignedTo: subtask.assignedTo,
              role: subtask.role,
              description: subtask.description,
              notes: subtask.notes,
              displayId: subtask.displayId,
              estimatedTime: subtask.estimatedTime,
              actualTime: subtask.actualTime,
              timeUnit: subtask.timeUnit || project.timeUnit || 'days',
              isImportant: subtask.isImportant
            });
          }

          // B. If task is scheduled for Today's Focus on a specific date (and doesn't have identical dueDate)
          if (subtask.isToday && subtask.todayDate) {
            const todayDateObj = fromDateStr(subtask.todayDate);
            const taskDueDateStr = subtask.dueDate ? toDateStr(new Date(subtask.dueDate)) : null;

            // Only add separate scheduled item if not already added on same day
            if (taskDueDateStr !== subtask.todayDate) {
              const isDueToday = subtask.todayDate === todayStr;
              const isOverdue = !isComplete && todayDateObj.getTime() < today.getTime();

              events.push({
                id: `scheduled_${project.id}_${milestone.id}_${sIdx}`,
                type: 'task',
                title: `[Focus] ${subtask.name}`,
                projectName: project.name,
                projectId: project.id,
                milestoneId: milestone.id,
                milestoneName: milestone.name,
                subtaskIndex: sIdx,
                date: todayDateObj,
                dateStr: subtask.todayDate,
                status: subtask.status || 'Not started',
                isComplete,
                isOverdue,
                isDueToday,
                assignedTo: subtask.assignedTo,
                role: subtask.role,
                description: subtask.description,
                notes: subtask.notes,
                displayId: subtask.displayId,
                estimatedTime: subtask.todayEstimatedHours || subtask.estimatedTime,
                actualTime: subtask.todayLoggedHours || subtask.actualTime,
                timeUnit: 'hours',
                isImportant: subtask.isImportant
              });
            }
          }
        });

        // C. Milestone completion event (using maxDueDate or milestone.completedAt)
        const milestoneEffectiveDate = milestone.completedAt || maxDueDate;
        if (milestoneEffectiveDate) {
          const mDate = new Date(milestoneEffectiveDate);
          const mDateStr = toDateStr(mDate);
          const allTasksComplete = subtasks.length > 0 && subtasks.every(s => s.status === 'Complete');
          const isMilestoneOverdue = !allTasksComplete && mDate.getTime() < today.getTime();

          events.push({
            id: `milestone_${project.id}_${milestone.id}`,
            type: 'milestone',
            title: `★ Milestone: ${milestone.name}`,
            projectName: project.name,
            projectId: project.id,
            milestoneId: milestone.id,
            milestoneName: milestone.name,
            date: mDate,
            dateStr: mDateStr,
            status: allTasksComplete ? 'Complete' : 'Started',
            isComplete: allTasksComplete,
            isOverdue: isMilestoneOverdue,
            isDueToday: mDateStr === todayStr,
            description: `Milestone containing ${subtasks.length} tasks in project "${project.name}"`
          });
        }
      });
    });

  // 2. Process Scratchpad Tasks
  scratchTasks.forEach(scratch => {
    if (scratch.todayDate || scratch.isToday) {
      const dateStr = scratch.todayDate || todayStr;
      const scratchDate = fromDateStr(dateStr);
      const isComplete = scratch.todayStatus === 'Complete';
      const isDueToday = dateStr === todayStr;
      const isOverdue = !isComplete && scratchDate.getTime() < today.getTime();

      events.push({
        id: `scratch_${scratch.id}`,
        type: 'scratch',
        title: scratch.name,
        projectName: 'Ad Hoc / Scratchpad',
        date: scratchDate,
        dateStr,
        status: scratch.todayStatus || 'Not started',
        isComplete,
        isOverdue,
        isDueToday,
        estimatedTime: scratch.todayEstimatedHours,
        actualTime: scratch.todayLoggedHours,
        timeUnit: 'hours'
      });
    }
  });

  // Sort events by date ascending, then by importance/overdue
  return events.sort((a, b) => {
    const diff = a.date.getTime() - b.date.getTime();
    if (diff !== 0) return diff;
    if (a.isOverdue && !b.isOverdue) return -1;
    if (!a.isOverdue && b.isOverdue) return 1;
    return a.title.localeCompare(b.title);
  });
}

/**
 * RFC 5545 iCalendar string generator
 */
function escapeIcsText(str: string): string {
  if (!str) return '';
  return str
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

function formatIcsDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

function formatIcsDateOnly(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getFullYear() +
    pad(date.getMonth() + 1) +
    pad(date.getDate())
  );
}

/**
 * Builds RFC 5545 valid .ics content for an array of CalendarEvents
 */
export function generateIcsContent(events: CalendarEvent[], calName = 'ProjectFlow Schedule'): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ProjectFlow//Project Management Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    'X-WR-TIMEZONE:UTC'
  ];

  const nowStamp = formatIcsDateTime(new Date());

  events.forEach(ev => {
    const nextDay = new Date(ev.date);
    nextDay.setDate(nextDay.getDate() + 1);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}_${ev.dateStr}@projectflow.local`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${formatIcsDateOnly(ev.date)}`);
    lines.push(`DTEND;VALUE=DATE:${formatIcsDateOnly(nextDay)}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);

    const descParts: string[] = [];
    descParts.push(`Project: ${ev.projectName}`);
    if (ev.milestoneName) descParts.push(`Milestone: ${ev.milestoneName}`);
    if (ev.status) descParts.push(`Status: ${ev.status}`);
    if (ev.assignedTo) descParts.push(`Assigned: ${ev.assignedTo}`);
    if (ev.role) descParts.push(`Role: ${ev.role}`);
    if (ev.estimatedTime) descParts.push(`Effort: ${ev.estimatedTime} ${ev.timeUnit || 'hours'}`);
    if (ev.description) descParts.push(`\nDescription:\n${ev.description}`);
    if (ev.notes) descParts.push(`\nNotes:\n${ev.notes}`);

    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    lines.push(`STATUS:${ev.isComplete ? 'COMPLETED' : 'CONFIRMED'}`);
    if (ev.isImportant) {
      lines.push('PRIORITY:1');
    }
    lines.push('END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Triggers a download of the generated .ics file in browser
 */
export function downloadIcsFile(events: CalendarEvent[], filename = 'projectflow-schedule.ics'): void {
  const icsData = generateIcsContent(events);
  const blob = new Blob([icsData], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generates direct Google Calendar web event creation URL
 */
export function getGoogleCalendarUrl(ev: CalendarEvent): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const d = ev.date;
  const startStr = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

  const nextDay = new Date(d);
  nextDay.setDate(nextDay.getDate() + 1);
  const endStr = `${nextDay.getFullYear()}${pad(nextDay.getMonth() + 1)}${pad(nextDay.getDate())}`;

  const detailsParts: string[] = [
    `Project: ${ev.projectName}`,
    ev.milestoneName ? `Milestone: ${ev.milestoneName}` : '',
    `Status: ${ev.status}`,
    ev.assignedTo ? `Assigned to: ${ev.assignedTo}` : '',
    ev.description ? `\n${ev.description}` : ''
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: `${startStr}/${endStr}`,
    details: detailsParts.join('\n')
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
