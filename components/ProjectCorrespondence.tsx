import React, {useEffect, useRef, useState} from 'react';
import type {Project, ActivityLog} from '../types';
import {applyWork,type Citation,type Issue} from '../services/projectWork';
import {claimWork, editIssue, readWorkSource, reviewWork, syncWork,type SyncState,type WorkView} from '../services/workSync';

export function useCorrespondence(org:string|null, displayed:string|null, select:(id:string)=>void) {
  const [state,setState]=useState<SyncState>({projects:{},errors:{}});
  const [busy,setBusy]=useState(false);
  const runner=useRef<(pid?:string, choices?:Record<string,string>)=>Promise<void>>(async()=>{});
  useEffect(()=>{
    let active=true;
    let queue=Promise.resolve();
    setState({projects:{},errors:{}});
    setBusy(false);
    if(!org) {runner.current=async()=>{};return;}
    const run=(pid?:string,choices?:Record<string,string>)=>{
      queue=queue.then(async()=>{
        if(!active) return;
        setBusy(true);
        try {
          const claiming=claimWork(org);
          if(claiming) {const project=await claiming; if(active) select(project); if(project!==displayed) return;}
          if(!displayed || !active) return;
          const result=await syncWork(org,displayed,pid,choices,view=>{
            if(active) setState({projects:{[displayed]:view},errors:{}});
          });
          if(active) setState(result);
        } catch(error) {
          if(active) setState({projects:{},errors:{all:error instanceof Error?error.message:'Could not load correspondence.'}});
        } finally {if(active) setBusy(false);}
      });
      return queue;
    };
    runner.current=run;
    void run();
    const timer=setInterval(()=>void run(),60000);
    return ()=>{active=false;clearInterval(timer);};
  },[org,displayed,select]);
  return {state,busy,refresh:(pid?:string,choices?:Record<string,string>)=>runner.current(pid,choices)};
}

const EvidenceContext=React.createContext<{org:string;pid:string}|null>(null);
function Evidence({label,c}:{label:string;c:Citation}) {
  const binding=React.useContext(EvidenceContext);
  const [source,setSource]=useState<any>(null);
  const [error,setError]=useState('');
  useEffect(()=>{setSource(null);setError('');},[c.source_id,c.pointer,c.quote,binding?.pid]);
  const open=async(event:React.MouseEvent)=>{
    if(!binding || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    try {setSource(await readWorkSource(binding.org,binding.pid,c));setError('');}
    catch(e){setSource(null);setError(e instanceof Error?e.message:'Source unavailable.');}
  };
  const url=new URL(c.url);
  if(!['https:','http:'].includes(url.protocol)) return null;
  return <div><a className="text-indigo-700 underline" href={url.href} onClick={open} target="_blank" rel="noreferrer">{label}</a>
    {' · '}{new Date(c.date).toLocaleDateString()}{c.quoted?' · Quoted correspondence':''}
    <blockquote className="border-l-2 pl-3 my-1 text-slate-700">{c.quote}</blockquote>
    {error && <div role="alert">{error}</div>}
    {source && <section role="dialog" aria-label="Source evidence" className="border bg-slate-50 p-3 rounded-lg">
      <h4 className="font-semibold">{source.title}</h4><p>{source.sender?.name || source.sender?.address || source.source_type} · {new Date(source.date).toLocaleString()} · Revision {source.source_revision}</p>
      <pre className="whitespace-pre-wrap">{source.passage.slice(0,source.passage.indexOf(source.quote))}<mark>{source.quote}</mark>{source.passage.slice(source.passage.indexOf(source.quote)+source.quote.length)}</pre>
      <a className="underline" href={source.url} target="_blank" rel="noreferrer">Open archived original</a>
      <button className="ml-3 underline" onClick={()=>setSource(null)}>Close evidence</button></section>}</div>;
}

export function TaskCorrespondence({view,task,error,busy,retry}:{view?:WorkView;task:string;error?:string;busy:boolean;retry:()=>Promise<void>}) {
  if(!view && task.startsWith('hf-')) {
    if(error) return <p role="alert">{error} <button className="underline" onClick={()=>void retry()}>Retry loading evidence</button></p>;
    if(busy) return <p role="status">Loading correspondence evidence�</p>;
  }
  const issue=view?.batch.issues.find(i=>view.ledger.bindings?.[i.id]?.task===task);
  if(!issue) return null;
  return <EvidenceContext.Provider value={{org:view!.batch.organisation,pid:view!.batch.project}}><section className="rounded-lg border p-3 text-sm"><h3>Correspondence evidence</h3>
    <p>{issue.condition}</p><Evidence label="Opening request" c={issue.opening}/>
    {issue.resolution && <Evidence label="Open resolving source" c={issue.resolution}/>}</section></EvidenceContext.Provider>;
}

function IssueReview({issue,org,pid,refresh,confirm}:{issue:Issue;org:string;pid:string;refresh:()=>Promise<void>;confirm:(c:Citation)=>Promise<void>}) {
  const [query,setQuery]=useState('');
  const [hits,setHits]=useState<Citation[]>([]);
  const [parts,setParts]=useState(['','']);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(action:'evidence'|'split') {
    setBusy(true);
    try {
      if(action==='evidence') {
        const result=await editIssue(org,pid,issue.id,action,{q:query});
        setHits(result.results);
        setMessage(result.results.length?'':'No matching passage in later project sources.');
      } else {
        await editIssue(org,pid,issue.id,action,{version:issue.version,parts});
        await refresh(); setMessage('Split into separate work items.');
      }
    } catch(e) {setMessage(e instanceof Error?e.message:'Review could not be saved.');}
    finally {setBusy(false);}
  }
  return <details className="mt-2"><summary className="cursor-pointer text-indigo-700">Review this request</summary>
    <label className="block mt-2">Find a later answer or completion record
      <input className="border rounded p-1 mx-2" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Words from the source"/></label>
    <button disabled={busy || query.trim().length<3} onClick={()=>void submit('evidence')} className="underline">Search later sources</button>
    {hits.map((c,i)=><div key={i} className="my-2"><Evidence label="Inspect possible evidence" c={c}/><button className="underline" onClick={()=>void confirm(c)}>Use this passage to resolve</button></div>)}
    {!issue.split_from && <details className="mt-2"><summary className="cursor-pointer">Split a compound request</summary>
      <p>Select the wording for each distinct task from the opening request.</p>
      {parts.map((part,i)=><label className="block" key={i}>Task {i+1}<input className="ml-2 border rounded p-1" value={part} onChange={e=>setParts(parts.map((p,j)=>i===j?e.target.value:p))}/></label>)}
      {parts.length<6 && <button className="underline mr-3" onClick={()=>setParts([...parts,''])}>Add another task</button>}
      <button className="underline" disabled={busy || parts.some(p=>p.trim().length<5)} onClick={()=>void submit('split')}>Save separate tasks</button></details>}
    {message && <p role="status">{message}</p>}</details>;
}

type Props={project:Project;activityLogs:ActivityLog[];view?:WorkView;error?:string;busy:boolean;refresh:(id?:string,choices?:Record<string,string>)=>Promise<void>;openTask:(id:string)=>void};
export function ProjectCorrespondence({project,activityLogs,view,error,busy,refresh,openTask}:Props) {
  const [choices,setChoices]=useState<Record<string,string>>({});
  const [message,setMessage]=useState('');
  if(!view && !error) return null;
  if(!view) return <p role="alert">{error} <button onClick={()=>void refresh()}>Retry correspondence sync</button></p>;
  const {batch,ledger,enabled}=view;
  const preview=applyWork(project,ledger,batch,0,choices);
  async function review(id:string,version:string,decision:string,c?:Citation) {
    try {await reviewWork(batch.organisation,batch.project,id,version,decision,c);await refresh();setMessage('Decision saved.');}
    catch(err){setMessage(err instanceof Error?err.message:'Could not save review.');}
  }
  return <EvidenceContext.Provider value={{org:batch.organisation,pid:batch.project}}><details className="border-y border-slate-200 bg-white px-4 py-2 max-h-[48vh] overflow-auto" open={!enabled || undefined}>
    <summary className="cursor-pointer font-semibold">Project correspondence · {batch.issues.length} work items</summary>
    <div className="flex flex-wrap gap-3 items-center my-2">
      <button disabled={busy} onClick={()=>void refresh()} className="text-indigo-700 underline">Refresh evidence</button>
      {!enabled && <button className="underline" onClick={()=>setChoices(Object.fromEntries(batch.issues.map(i=>[i.id,'@hold'])))}>Clear task selection</button>}
      {(!enabled || preview.ambiguous.length>0 || Object.keys(choices).some(id=>ledger.held?.[id] && choices[id]!=='@hold')) && <button disabled={busy} onClick={()=>void refresh(project.id,choices)}
        className="bg-indigo-700 text-white rounded px-3 py-1">{enabled?'Apply selected matches':'Apply to project and sync future changes'}</button>}
      <span role="status">{message || (enabled?'Automatic sync enabled':'Preview · Changes have not been applied')}</span>
    </div>
    {error && <p role="alert">Delivery pending · {error} <button className="underline" onClick={()=>void refresh()}>Retry delivery</button></p>}
    {enabled && <p className="text-sm">{Object.keys(ledger.bindings || {}).filter(id=>batch.issues.some(i=>i.id===id)).length} linked tasks · {Object.keys(ledger.held || {}).filter(id=>batch.issues.some(i=>i.id===id)).length} held for review · {batch.issues.filter(i=>i.status==='resolved' && i.resolution).length} evidence-backed resolutions</p>}
    {batch.issues.map(issue=>{
      const binding=ledger.bindings?.[issue.id];
      const task=project.milestones.flatMap(m=>m.subtasks || []).find(t=>t.id===binding?.task);
      const status=task && (binding?.humanStatus || task.status!==binding.machineStatus) ? (task.status==='Complete'?'Closed manually':task.status+' · manually updated')
        : issue.status==='resolved'?'Resolved':issue.status==='review'?'Needs review':'Open';
      const author=task && status==='Closed manually' ? activityLogs.filter(l=>l.projectId===project.id && l.taskId===task.id && l.userId!=='HyperFlow' && /status changed to complete/i.test(l.details || '')).sort((a,b)=>b.timestamp-a.timestamp)[0] : undefined;
      return <article className="border-t py-3 text-sm" key={issue.id}>
        {!binding && (!enabled || ledger.held?.[issue.id]) && <label className="flex gap-2 items-center py-1">
          <input type="checkbox" aria-label={'Add task · '+issue.title}
            checked={choices[issue.id] ? choices[issue.id]!=='@hold' : !ledger.held?.[issue.id]}
            onChange={evt=>setChoices({...choices,[issue.id]:evt.target.checked?'@include':'@hold'})}/>
          {enabled?'Add this held request to project tasks':'Add to project tasks'}</label>}
        <strong>{ledger.held?.[issue.id] && !binding?'Held for review':status}</strong>{author && <span> · {author.userId} · {new Date(author.timestamp).toLocaleDateString()}</span>}<h3 className="text-base font-semibold">{issue.title}</h3><p>{issue.condition}</p>
        {issue.resolution && <p>{issue.resolution.confirmed_by?'Confirmed by a reviewer':issue.resolution.corroborated?'Closed from a quoted answer and corroborating correspondence':'Closed from source evidence'}</p>}
        {issue.status==='review' && <p>Check the proposed evidence against the requested outcome before closing this task.</p>}
        {issue.owner && <p>Responsible · {issue.owner}</p>}{issue.due && <p>Due · {issue.due}</p>}
        {binding && task && <button className="text-indigo-700 underline" onClick={()=>openTask(task.id)}>Open project task</button>}
        {preview.ambiguous.includes(issue.id) && <label>Choose matching task <select value={choices[issue.id] || ''} onChange={e=>setChoices({...choices,[issue.id]:e.target.value})}>
          <option value="">Select a task</option>{project.milestones.flatMap(m=>m.subtasks || []).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}<option value="@new">Create a separate task</option>
        </select></label>}
        <Evidence label="Opening request" c={issue.opening}/>
        {issue.resolution && <Evidence label="Open resolving source" c={issue.resolution}/>}
        {!issue.resolution && issue.candidates.map((c,index)=><div key={index}><Evidence label="Review possible answer" c={c}/>
          {c.level!=='conflict' && <button className="text-indigo-700 underline" onClick={()=>void review(issue.id,issue.version,'resolved',c)}>Confirm this resolution</button>}</div>)}
        <IssueReview issue={issue} org={batch.organisation} pid={batch.project} refresh={()=>refresh()} confirm={c=>review(issue.id,issue.version,'resolved',c)}/>
        {(issue.resolution || issue.candidates.length>0) && <button className="ml-2 text-slate-700 underline" onClick={()=>void review(issue.id,issue.version,'open')}>{issue.resolution?'Reopen issue':'Keep open'}</button>}
      </article>;
    })}
    {batch.activity.length>0 && <section><h3>Project activity</h3>{batch.activity.map(a=><div key={a.id}>{a.title}<Evidence label="Open source" c={a.source}/></div>)}</section>}
  </details></EvidenceContext.Provider>;
}

