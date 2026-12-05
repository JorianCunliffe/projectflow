import {firebaseService} from './firebaseService';
import type {WorkBatch, Ledger, Citation} from './projectWork';

const origin=import.meta.env.DEV && import.meta.env.VITE_HYPERFLOW_ORIGIN || 'https://hyperflow6.vercel.app';
type Connection={project:string;token:string;enabled:boolean};
export type WorkView={batch:WorkBatch; ledger:Ledger; enabled:boolean};
export interface SyncState {projects:Record<string,WorkView>; errors:Record<string,string>}
const claimCode=()=>/^#hyperflow-work=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1];

async function request(path:string,token?:string,body?:unknown) {
  const headers:Record<string,string>={};
  if(token) headers.Authorization='Bearer '+token;
  if(body!==undefined) headers['Content-Type']='application/json';
  const result=await fetch(origin+'/v1/projectflow/work/'+path,{cache:'no-store',credentials:'omit',headers,
    method:body===undefined?'GET':'POST',body:body===undefined?undefined:JSON.stringify(body)});
  if(!result.ok) throw Error((await result.json().catch(()=>({}))).detail || 'Could not sync project correspondence.');
  return result.json();
}

let claiming:Promise<string> | null=null;
export function claimWork(org:string):Promise<string>|null {
  const code=claimCode();
  if(!code) return null;
  if(!claiming) claiming=(async()=>{
    const link=await request('claim',undefined,{code,organisation:org});
    await firebaseService.connectWork(org,link.project,link.token);
    history.replaceState({},'',location.pathname+'?projectId='+encodeURIComponent(link.project));
    return link.project as string;
  })().finally(()=>{claiming=null;});
  return claiming;
}

export async function readWorkSource(org:string, pid:string, citation:Citation) {
  const connections:Connection[]=Object.values(await firebaseService.workConnections(org));
  const conn=connections.find(x=>x.project===pid);
  if(!conn) throw Error('Connect this project first.');
  const params=new URL(citation.url).searchParams;
  params.set('sid',citation.source_id);
  if(citation.issue_id) params.set('issue_id',citation.issue_id);
  return request(encodeURIComponent(pid)+'/source?'+params,conn.token);
}

export async function editIssue(org:string,pid:string,id:string,operation:'split'|'evidence',input:{q:string}|{version:string;parts:string[]}) {
  const connections:Connection[]=Object.values(await firebaseService.workConnections(org));
  const conn=connections.find(x=>x.project===pid);
  if(!conn) throw Error('Connect this project first.');
  const path=encodeURIComponent(pid)+'/issues/'+encodeURIComponent(id)+'/'+operation;
  return 'q' in input ? request(path+'?'+new URLSearchParams({q:input.q}),conn.token) : request(path,conn.token,input);
}

export async function reviewWork(org:string,pid:string,id:string,version:string,decision:string,c?:Citation) {
  const connections:Connection[]=Object.values(await firebaseService.workConnections(org));
  const conn=connections.find(x=>x.project===pid);
  if(!conn) throw Error('Connect this project first.');
  return request(encodeURIComponent(pid)+'/issues/'+encodeURIComponent(id)+'/review',conn.token,
    {version,decision,source_id:c?.source_id,pointer:c?.pointer,quote:c?.quote});
}

export async function syncWork(org:string,displayed:string,applyProject?:string,choices:Record<string,string>={},onPreview?:(view:WorkView)=>void):Promise<SyncState> {
  const connections:Connection[]=Object.values(await firebaseService.workConnections(org));
  const result:SyncState={projects:{},errors:{}};
  for(const conn of connections.filter(c=>c.project===displayed)) {
    const pid=conn.project, path=encodeURIComponent(pid);
    try {
      let ledger=await firebaseService.ledger(org,pid);
      const batch:WorkBatch=await request(path,conn.token);
      if(batch.organisation!==org || batch.project!==pid) throw Error('Project connection mismatch.');
      result.projects[pid]={batch,ledger,enabled:conn.enabled};
      onPreview?.(result.projects[pid]);
      const applying=pid===applyProject;
      if(conn.enabled || applying) {
        if(applying || ledger.version!==batch.version || !ledger.acknowledged || ledger.receiptSchema!==2) {
          const receipts=await firebaseService.commitWork(batch,ledger.version || null,applying?choices:{});
          ledger=await firebaseService.ledger(org,pid);
          const held=batch.issues.filter(i=>ledger.held?.[i.id] && !receipts[i.id]).map(i=>i.id);
          await request(path+'/receipt',conn.token,{version:batch.version,tasks:receipts,held});
          await firebaseService.acknowledgeWork(org,pid,batch.version);
          if(applying && !conn.enabled) await firebaseService.enableWork(org,pid);
          ledger=await firebaseService.ledger(org,pid);
        }
      }
      result.projects[pid]={batch,ledger,enabled:conn.enabled || applying};
    } catch(e) {
      result.errors[pid]=e instanceof Error?e.message:'Could not sync project correspondence.';
    }
  }
  return result;
}

