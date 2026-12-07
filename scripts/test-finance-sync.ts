import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project, AppSettings, RecurringPayment } from '../types';
import { cloudBaseline, deserializeFromCloud, mergeWorkspaceSave, prepareWorkspaceSave, type WorkspaceState } from '../services/cloudSyncEngine';
import { generateRecurringDates, getUnifiedCashFlowTransactions, migrateProjectToNewCashFlow, syncRecurringPaymentsToCashFlow } from '../services/cashFlowExcelService';

const schedule: RecurringPayment = { id: 'lease', type: 'expense', category: 'Rent', descriptor: 'Workshop',
  amount: 120, gstType: 'INC', frequency: 'monthly', startDate: '2028-01-31', endDate: '2028-03-31' };
const project = migrateProjectToNewCashFlow({ id: 'test', name: 'Test site', milestones: [], recurringPayments: [schedule] } as unknown as Project);
const base: WorkspaceState = { projects: [project], settings: {nextTaskId: 31} as AppSettings, scratchTasks: [], activityLogs: [] };

test('schedules roll from the anchor date and both financial reports and saved ledgers retain paid history', () => {
  assert.deepEqual(generateRecurringDates(schedule.startDate, schedule.endDate, 'monthly').dates, ['2028-01-31','2028-02-29','2028-03-31']);
  assert.equal(getUnifiedCashFlowTransactions([project]).length, 3);
  const expenses = project.expenses!.map((item, index) => index ? item : {...item, status: 'paid' as const, link: 'https://example.test/receipt'});
  const changed = syncRecurringPaymentsToCashFlow([{...schedule,amount: 132}], [], expenses);
  assert.equal(changed.expenses[0].amount, 120);
  assert.equal(changed.expenses[1].amount, 132);
  const removed = syncRecurringPaymentsToCashFlow([], [], changed.expenses);
  assert.deepEqual(removed.expenses, [expenses[0]]);
  const restored = syncRecurringPaymentsToCashFlow([schedule], [], removed.expenses);
  assert.equal(restored.expenses.length, 3);
  assert.equal(restored.expenses[0].link, expenses[0].link);
});

test('revision merge preserves worker activity, evidence and simultaneous edits through reloading keyed and legacy rows', () => {
  const raw = {...base, projects: [ {...project, name: 'Updated by teammate'} ], correspondence: {sample: {acknowledged: true}}, activityLogs: [{id:'from-worker', timestamp: 400}], writeRevision: 20};
  const desired = {...base, projects: [ {...project, company: 'Our new company'} ]};
  const saved = mergeWorkspaceSave(raw, prepareWorkspaceSave(base, desired));
  assert.equal(saved.schemaVersion, 2);
  assert.deepEqual(saved.correspondence,raw.correspondence);
  assert.equal(saved.projects.test.expenses[project.expenses![0].id].amount, 120);
  const loaded = deserializeFromCloud(saved);
  assert.equal(loaded.projects[0].company, 'Our new company');
  assert.equal(loaded.projects[0].name, 'Updated by teammate');
  assert.equal(loaded.projects[0].recurringPayments!.length, 1);
  assert.equal(loaded.activityLogs[0].id, 'from-worker');
  assert.throws(() => mergeWorkspaceSave(raw,prepareWorkspaceSave(base,{...base,projects:[{...project,name:'Conflicting name'}]})), /Concurrent edit/);
});

test('legacy milestone amounts convert once and keep distinct dated payments', () => {
  const legacy = { ...project, recurringPayments: [], expenses: [], initialDeposit: 15, initialDepositDate: '2028-01-02' };
  const converted = migrateProjectToNewCashFlow(legacy);
  assert.equal(converted.expenses![0].amount, 15000);
  assert.equal(converted.initialDeposit, undefined);
  assert.deepEqual(migrateProjectToNewCashFlow(converted), converted);
  const prior = { ...converted.expenses![0], id: 'manual', date: '2027-10-02', milestoneKey: undefined };
  assert.equal(migrateProjectToNewCashFlow({...legacy,expenses:[prior]}).expenses!.length, 2);
});

test('deleting a correspondence task with a generated display ID preserves concurrent updates and detects a real edit', () => {
  const subtask = { id: 'hf-imported', name: 'Request an update', status: 'Not started' };
  const other = { id: 'other', name: 'Other task', status: 'Not started' };
  const projectWith = (tasks: object[]) => ({...project, milestones: [{id: 'correspondence', name: 'Correspondence', subtasks: tasks}]}) as unknown as Project;
  const loaded = {...base, projects: [projectWith([subtask, other])]};
  const stored = cloudBaseline(loaded, base.settings);
  const shown = {...base, projects: [projectWith([{...subtask, displayId: 'T-1615'}, other])]};
  const desired = {...shown, projects: [projectWith([other])]};
  const changes = prepareWorkspaceSave(shown, desired, stored);
  const raw = {...loaded, projects: [projectWith([subtask, {...other, status: 'Complete'}])]};
  const saved = mergeWorkspaceSave(raw, changes);
  const tasks = deserializeFromCloud(saved).projects[0].milestones[0].subtasks;
  assert.deepEqual(tasks.map(task => [task.id, task.status]), [['other', 'Complete']]);
  const changed = {...raw, projects: [projectWith([{...subtask, notes:'New information'}, other])]};
  assert.throws(() => mergeWorkspaceSave(changed, changes), /Concurrent edit/);
  assert.deepEqual(mergeWorkspaceSave(saved, changes).projects, saved.projects);
  const only = {...base, projects: [projectWith([subtask])]};
  const shownOnly = {...base, projects: [projectWith([{...subtask, displayId: 'T-1615'}])]};
  const removeLast = prepareWorkspaceSave(shownOnly, {...base, projects: [projectWith([])]}, cloudBaseline(only, base.settings));
  const remaining = deserializeFromCloud(mergeWorkspaceSave(raw, removeLast)).projects[0].milestones[0].subtasks;
  assert.deepEqual(remaining.map(task => task.id), ['other']);
});
