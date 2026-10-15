# Comprehensive Calendar View & Integration

A multi-mode Calendar View providing interactive Month, Week, and Day planning for all project tasks and milestones, complete with RFC 5545 iCalendar (.ics) exports and Google Calendar sync links.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> The following user preferences were confirmed during clarification:
> - **View Layout Modes**: Month grid, Week timeline columns, and Day agenda view with quick view switcher.
> - **Event Scope**: Task due dates, milestone completion deadlines, and scheduled "Today's Focus" items.
> - **Export & Integration**: Direct RFC 5545 `.ics` file download (importable into Apple Calendar, Outlook, Google Calendar) and 1-click Google Calendar web export links.

---

### 1. Overview & Core Concept

* **What It Does**: Introduces a first-class **Calendar** view to ProjectFlow alongside Dashboard, Project Map, Today, Kanban, Feed, and Reporting. Users can view, navigate, and reschedule work across Month, Week, and Day perspectives with real-time status indication, late alerts, and team assignee filters.
* **Target Audience / Persona**: Project managers, team leads, and contributors who need an overview of temporal commitments, milestone deadlines, and daily workloads.
* **Key Value**: Bridges the gap between static milestone node maps and day-to-day calendar schedules, eliminating deadline surprises and enabling calendar subscriptions.

---

### 2. User Experience & Visual Design

#### A. Navigation & View Switcher
* Added **Calendar** tab with calendar icon in the top header view bar (`Dashboard | Today | Calendar | Kanban | Scratch | Feed | Approvals | Reports`).
* Active view indicator with smooth transition and keyboard accessibility.

#### B. Calendar Toolbar & Controls
* **Date Navigation**: Previous (`<`), Next (`>`), and **Today** shortcut jump, with dynamic header (e.g., `October 2026`, `Oct 12 – Oct 18, 2026`, `Wednesday, Oct 14, 2026`).
* **View Modes Segmented Toggle**: `Month` · `Week` · `Day`.
* **Filters Bar**:
  * Project dropdown selector (`All Projects` or specific project).
  * Assignee / Team member filter.
  * Status filter with checkbox to show/hide completed items.
  * Event type toggle (Tasks, Milestone Targets, Scheduled Work).
* **Export Actions**:
  * **Download iCal (.ics)** button: Generates a standard RFC 5545 `.ics` file with all current or filtered events, including title, description, project, assignee, and alarms.
  * **Add to Google Calendar** link / modal: Creates one-click Google Calendar web event URLs (`calendar.google.com/calendar/render?action=TEMPLATE...`) for any selected task or the entire upcoming schedule.

#### C. Calendar View Modes

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│  October 2026       [ < ] [ Today ] [ > ]          [ Month | Week | Day ]   [ Export ▾]│
├────────────────────────────────────────────────────────────────────────────────────────┤
│  Mon 12          Tue 13          Wed 14          Thu 15          Fri 16          ...   │
│ ┌──────────────┐┌──────────────┐┌──────────────┐┌──────────────┐┌──────────────┐       │
│ │• Design Specs││• DB Schema   ││★ Client Demo ││• QA Testing  ││✓ Release v1.0 │       │
│ │  Overdue 2d  ││  Assigned: J ││  Due Today   ││  Assigned: A ││  Milestone   │       │
│ └──────────────┘└──────────────┘└──────────────┘└──────────────┘└──────────────┘       │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

1. **Month View**:
   * Clean 7-day grid showing day cells with dates, current day indicator, and event chips.
   * Event chips are color-coded by status (emerald for Complete, rose for Overdue, amber for Due Today, indigo for In Progress, violet for Milestones).
   * "+N more" popover when a day has more tasks than the cell height threshold.
   * Clicking any task or milestone chip opens the full task edit modal.
2. **Week View**:
   * 7 columnar day cards showing rich task details (display ID, project name, assignee avatar, effort estimate, priority star).
   * Visual indication of day density and weekend shading.
3. **Day View**:
   * Focused view of the selected day with detailed schedule list:
     * Overdue roll-overs requiring attention today.
     * Tasks due today.
     * Milestones due today.
     * Planned today focus tasks.
   * Direct status change select menu and start timer trigger.

---

### 3. Key Product Decisions & Trade-Offs

* **Client-Side RFC 5545 Generator vs. Server Sync**:
  * *Chosen Approach*: Pure client-side standard `.ics` file generation and download via Blob URL, paired with Google Calendar template links.
  * *Why*: Works seamlessly offline or in air-gapped environments without requiring Google OAuth calendar write permissions or complex external calendar webhooks.
* **Unified Event Abstraction**:
  * Tasks with `dueDate`, milestones with `maxDueDate` or target date, and tasks with `todayDate` are normalized into a unified `CalendarEvent` interface with unambiguous source pointers.
* **Non-Destructive Rescheduling**:
  * Clicking an event opens the canonical `EditTaskModal` or updates `dueDate` via `onUpdateSubtask` while immediately emitting `logActivity` so all reports remain in sync.

---

### 4. Technical Architecture & Data Strategy

#### Component Architecture & Flow Diagram

```
┌───────────────────────────────────────────────────────────────────────────────┐
│                                   App.tsx                                     │
│  State: projects, settings, scratchTasks, isCalendarMode, currentUser         │
└──────────────────────────────────────┬────────────────────────────────────────┘
                                       │
            ┌──────────────────────────┴──────────────────────────┐
            ▼                                                     ▼
┌──────────────────────────────────────┐        ┌───────────────────────────────┐
│           Header View Bar            │        │       CalendarView.tsx        │
│  [Map] [Today] [Calendar] [Kanban]   │        │  - View switcher (M/W/D)      │
└──────────────────────────────────────┘        │  - Range navigation (< Today >│
                                                │  - Filter toolbar             │
                                                │  - Export menu (.ics / GCal)  │
                                                └───────────────┬───────────────┘
                                                                │
             ┌──────────────────────────────────┬───────────────┴───────────────┐
             ▼                                  ▼                               ▼
┌─────────────────────────┐        ┌─────────────────────────┐     ┌────────────────────────┐
│     MonthGrid.tsx       │        │      WeekView.tsx       │     │      DayView.tsx       │
│ 7x5 Day Cells + Events  │        │ 7 Columns + Task Cards  │     │ Hourly / Priority List │
└────────────┬────────────┘        └────────────┬────────────┘     └───────────┬────────────┘
             │                                  │                              │
             └──────────────────────────────────┼──────────────────────────────┘
                                                ▼
                               ┌────────────────────────────────┐
                               │       calendarUtils.ts         │
                               │  - generateIcsFile(events)     │
                               │  - getGoogleCalendarUrl(event) │
                               │  - normalizeCalendarEvents()   │
                               └────────────────────────────────┘
```

#### Key Files & Roles
1. `src/components/CalendarView.tsx`: Main calendar container managing current date cursor, view mode (`month` | `week` | `day`), filters, and rendering views.
2. `src/lib/calendarUtils.ts`: Pure RFC 5545 iCalendar (`.ics`) generator and Google Calendar URL builder.
3. `src/App.tsx`: Wires `isCalendarMode` into top navigation, handles subtask updates, and passes down project state.

---

### 5. Verification Plan

1. **Compilation & Linting**: Run `compile_applet` and `lint_applet` to verify clean build without TypeScript errors.
2. **Calendar Views Testing**:
   * Switch between Month, Week, and Day views across different months.
   * Verify tasks with due dates, milestones, and overdue items appear on correct dates.
   * Test filtering by project, member, and event status.
3. **Export Verification**:
   * Generate and download `.ics` file; verify valid RFC 5545 headers (`BEGIN:VCALENDAR`, `BEGIN:VEVENT`, `SUMMARY`, `DTSTART`).
   * Test Google Calendar template link opens with proper title and dates.
