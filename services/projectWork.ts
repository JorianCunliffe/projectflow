import {storeRows} from './collection';
import {equal} from './mergeSnapshot';
import type { ActivityLog, Milestone, Project, Subtask } from '../types';

export interface Citation {
  source_id: string;
  source_revision: string;
  confirmed_by?: string;
  corroborated?: boolean;
  level?: string;
  issue_id?: string;
  quote: string;
  quoted: boolean;
  date: string;
  pointer: string;
  url: string;
}
export interface Issue {
  id: string;
  title: string;
  owner: string;
  due: string | null;
  condition: string;
  status: 'open' | 'review' | 'resolved';
  opening: Citation;
  related: Citation[];
  resolution: Citation | null;
  candidates: Citation[];
  version: string;
  split_from?: string;
}
export interface WorkBatch {
  project: string;
  organisation: string;
  thread: string;
  version: string;
  issues: Issue[];
  activity: {id:string; title:string; source:Citation}[];
}
interface Binding {
  task: string;
  version: string;
  machineStatus: string;
  imported: boolean;
  importedTitle?: string;
  importedCondition?: string;
  humanStatus?: boolean;
  closedByEvidence?: boolean;
}
export interface Ledger {
  version?: string;
  acknowledged?: boolean;
  receiptSchema?: number;
  bindings?: Record<string,Binding>;
  activity?: string[];
  held?: Record<string,boolean>;
}
export const storageKey = (value: string) => btoa(Array.from(new TextEncoder().encode(value), b => String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
const normal = (s:string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function taskTitle(value:string) {
  return normal(value).replace(/^(?:(?:can|could|would) you |please |also |confirm )+/,'')
    .replace(/who (?:will (?:be the (?:signee|signatory)|sign)|is (?:the )?(?:signee|signatory)) for /,'signer for ')
    .replace(/(?:the )?(?:signee|signatory) for /,'signer for ');
}
const list = <T>(value:T[] | Record<string,T> | undefined):T[] => Object.values(value || {}).filter(Boolean);

export function applyWorkSnapshot(current:any,batch:WorkBatch,expected:string|null,choices:Record<string,string>,now:number) {
  const key=storageKey(batch.project);
  const projects=list<Project>(current.projects);
  const project=projects.find(p=>p.id===batch.project);
  if(!project || project.isArchived) throw Error('The destination project is unavailable.');
  const previous:Ledger=current.correspondence?.[key] || {};
  if(previous.version!==batch.version && (previous.version || null)!==expected) throw Error('Another import committed first. Refresh the preview.');
  const result=applyWork(project,previous,batch,now,choices);
  if (!result.changed) return {snapshot:current, receipts:result.receipts};
  const originals=new Map(list(project.milestones).map(m=>[m.id,m]));
  const milestones=result.project.milestones.map(m=>({...m,subtasks:storeRows(originals.get(m.id)?.subtasks,m.subtasks)}));
  const updated={...result.project,milestones:storeRows(project.milestones,milestones)};
  const snapshot={...current,projects:storeRows(current.projects,projects.map(p=>p.id===project.id?updated:p)),
    correspondence:{...current.correspondence,[key]:result.ledger}};
  if (result.logs.length) {
    snapshot.activityLogs=Array.isArray(current.activityLogs) || !current.activityLogs
      ? [...(current.activityLogs || []),...result.logs]
      : {...current.activityLogs,...Object.fromEntries(result.logs.map(log=>[log.id,log]))};
  }
  return {snapshot,receipts:result.receipts};
}

export function applyWork(project:Project, previous:Ledger, batch:WorkBatch, now:number, choices:Record<string,string> = {}) {
  if (project.id !== batch.project || project.isArchived) throw Error('This project is unavailable.');
  const milestones = list(project.milestones).map(m => ({...m,subtasks:list(m.subtasks).map(s=>({...s}))}));
  const tasks = milestones.flatMap(m=>m.subtasks);
  const bindings = {...previous.bindings};
  const held={...previous.held};
  const logs:ActivityLog[] = [];
  const ambiguous:string[] = [];
  const log = (id:string, name:string, action:ActivityLog['action'], details:string) => {
    logs.push({id:crypto.randomUUID(),projectId:project.id,taskId:id,taskName:name,action,userId:'HyperFlow',timestamp:now,details});
  };
  const claimed = new Map(Object.entries(bindings).map(([issue,b])=>[b.task,issue]));
  for (const issue of batch.issues) {
    const prior = bindings[issue.id];
    if (!prior) {
      if (choices[issue.id]==='@hold') held[issue.id]=true;
      else if (choices[issue.id]) delete held[issue.id];
      if (held[issue.id]) continue;
    }
    let binding = prior ? {...prior} : undefined;
    let task = tasks.find(t => t.id === binding?.task);
    if (binding && !task) {
      if (!choices[issue.id]) { ambiguous.push(issue.id); continue; }
      binding=undefined;
    } // Respect deletion of a task by a person.
    if (!binding) {
      const matches = tasks.filter(t=>taskTitle(t.name)===taskTitle(issue.title) && !claimed.has(t.id)
        && (!issue.owner || !t.assignedTo || normal(t.assignedTo)===normal(issue.owner)));
      const choice = choices[issue.id];
      if (choice && choice !== '@new' && choice !== '@include') {
        task = tasks.find(t=>t.id===choice && !claimed.has(t.id));
        if (!task) throw Error('The selected task has changed. Preview again.');
      } else if (choice !== '@new' && matches.length > 1) { ambiguous.push(issue.id); continue; }
      else if (choice !== '@new') task = matches[0];
      const imported = !task;
      if (!task) {
        const text=' '+normal(issue.title+' '+issue.opening.quote)+' ';
        const matched=milestones.filter(m=>m.id!=='hyperflow-correspondence' && normal(m.name).length>=4 && text.includes(' '+normal(m.name)+' '));
        let milestone = matched.length===1?matched[0]:milestones.find(m=>m.id==='hyperflow-correspondence');
        if (!milestone) {
          milestone = {id:'hyperflow-correspondence',name:'Correspondence',dependsOn:[],estimatedDuration:0,subtasks:[]};
          milestones.push(milestone);
        }
        task = {id:'hf-'+issue.id, name:issue.title, assignedTo:issue.owner || '', description:issue.condition,
          notes:'',status:'Not started'};
        if (issue.due && /^\d{4}-\d{2}-\d{2}$/.test(issue.due) && Number.isFinite(Date.parse(issue.due))) task.dueDate=Date.parse(issue.due);
        milestone.subtasks.push(task);
        tasks.push(task);
        log(task.id,task.name,'created','Created from project correspondence.');
      }
      binding = {task:task.id,version:'',machineStatus:task.status,imported};
      if (imported) {binding.importedTitle=task.name;binding.importedCondition=task.description;}
      else if(task.status==='Complete') binding.humanStatus=true;
      claimed.set(task.id,issue.id);
    }
    if (!task || !binding) continue;
    if (task.status !== binding.machineStatus) binding.humanStatus = true;
    if (binding.version !== issue.version) {
      if (binding.importedTitle && task.name===binding.importedTitle) {task.name=issue.title;binding.importedTitle=issue.title;}
      if (binding.importedCondition && task.description===binding.importedCondition) {task.description=issue.condition;binding.importedCondition=issue.condition;}
      if (!binding.humanStatus && issue.status === 'resolved' && issue.resolution && task.status !== 'Complete') {
        task.status = 'Complete'; task.completedAt = Date.parse(issue.resolution.date); binding.closedByEvidence=true;
        log(task.id,task.name,'updated','Closed using the resolving source in Project correspondence.');
      } else if (!binding.humanStatus && binding.closedByEvidence && issue.status !== 'resolved') {
        task.status = 'In progress'; delete task.completedAt; binding.closedByEvidence=false;
        log(task.id,task.name,'updated','Reopened because the previous evidence no longer resolves the request.');
      } else if (prior) log(task.id,task.name,'updated','Correspondence evidence updated.');
      binding.version = issue.version;
    }
    binding.machineStatus = task.status;
    bindings[issue.id] = binding;
  }
  const current = new Set(batch.issues.map(i=>i.id));
  for (const [id,b] of Object.entries(bindings)) {
    if (current.has(id) || b.version==='withdrawn') continue;
    const task = tasks.find(t=>t.id===b.task);
    if (task) {
      if (b.closedByEvidence && !b.humanStatus && task.status === 'Complete' && b.machineStatus === 'Complete') {
        task.status = 'In progress'; delete task.completedAt;
      }
      log(task.id,task.name,'updated','Source withdrawn or refiled. Review the project task.');
    }
    bindings[id]={...b,version:'withdrawn',machineStatus:task?.status || b.machineStatus};
  }
  const known = new Set(list(previous.activity));
  for (const item of batch.activity) if (!known.has(item.id)) {
    log('',project.name,'comment','Project correspondence activity added.');
  }
  const ledger:Ledger={version:batch.version,acknowledged:previous.version===batch.version && !logs.length && !!previous.acknowledged,bindings,activity:batch.activity.map(a=>a.id)};
  if (previous.receiptSchema) ledger.receiptSchema=previous.receiptSchema;
  if (Object.keys(held).length) ledger.held=held;
  // Firebase orders object keys and omits empty collections on readback.
  const restored={...previous,bindings:previous.bindings || {},activity:list(previous.activity)};
  const changed = logs.length>0 || !equal(ledger,restored);
  return {changed,project:changed?{...project,milestones,updatedAt:now}:project,ledger,logs,ambiguous,
    receipts:Object.fromEntries(Object.entries(bindings).filter(([id,b])=>current.has(id)&&b.version!=='withdrawn'&&tasks.some(t=>t.id===b.task)).map(([id,b])=>[id,b.task]))};
}

