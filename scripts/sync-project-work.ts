import {applyWorkSnapshot,storageKey,type WorkBatch} from '../services/projectWork';

// A dedicated ProjectFlow member can run the same import while every browser is closed.
const emulator=process.env.PROJECTFLOW_WORK_EMULATOR==='1';
const account=JSON.parse(process.env.PROJECTFLOW_WORK_ACCOUNT || '{}');
if(!account.email || !account.password || !account.organisation || !account.apiKey) throw Error('Configure the ProjectFlow work account and organisation.');
const auth=emulator?'http://127.0.0.1:9901/identitytoolkit.googleapis.com/v1':'https://identitytoolkit.googleapis.com/v1';
const database=emulator?'http://127.0.0.1:9900':'https://projectflow-storage-default-rtdb.asia-southeast1.firebasedatabase.app';
const hf=emulator?'http://127.0.0.1:8769':'https://hyperflow6.vercel.app';
const login=await fetch(auth+'/accounts:signInWithPassword?key='+encodeURIComponent(account.apiKey),{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:account.email,password:account.password,returnSecureToken:true})});
if(!login.ok) throw Error('ProjectFlow worker sign-in failed ('+login.status+').');
const user=await login.json();
function dbUrl(path:string) {
  const url=new URL(database+'/'+path+'.json');
  url.searchParams.set('auth',user.idToken);
  if(emulator) url.searchParams.set('ns','demo-projectflow-default-rtdb');
  return url;
}
async function read(path:string) {
  const r=await fetch(dbUrl(path));
  if(!r.ok) throw Error('Could not read the connected organisation ('+r.status+').');
  return r.json();
}
const org=await read('users/'+encodeURIComponent(user.localId)+'/orgId');
if(org!==account.organisation) throw Error('Worker membership does not match the configured organisation.');
const folder='projects/'+encodeURIComponent(org);
const directory=await read('projectWorkConnections/'+encodeURIComponent(org));
async function readRevision() {
  const response=await fetch(dbUrl(folder),{headers:{'X-Firebase-ETag':'true'}});
  const etag=response.headers.get('etag');
  if(!response.ok || !etag) throw Error('Could not load the project revision.');
  return {current:await response.json(),etag};
}
type Connection={project:string;token:string;enabled:boolean};
type Delivery={project:string;token:string;version:string;tasks:Record<string,string>;held:string[]};

async function commit(data:any,etag:string) {
  const result=await fetch(dbUrl(folder),{method:'PUT',headers:{'Content-Type':'application/json','If-Match':etag},
    body:JSON.stringify({...data,lastUpdated:Math.max(Date.now(),(data.lastUpdated || 0)+1),writeRevision:(data.writeRevision || 0)+1})});
  if(!result.ok) throw Error(result.status===412?'Concurrent ProjectFlow save.':'Project write failed ('+result.status+').');
  await result.body?.cancel();
}

async function acknowledge(deliveries:Delivery[]) {
  const accepted=await fetch(hf+'/v1/projectflow/work/receipts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(deliveries)});
  if(!accepted.ok) throw Error('Portfolio receipt pending ('+accepted.status+').');
  const confirmed=await accepted.json();
  for(const entry of deliveries) {
    if(confirmed[entry.project]?.applied!==Object.keys(entry.tasks).length || confirmed[entry.project]?.held!==entry.held.length)
      throw Error('Receipt totals changed for a project.');
  }
  const {current,etag}=await readRevision();
  let changed=false;
  for(const entry of deliveries) {
    const ledger=current.correspondence?.[storageKey(entry.project)];
    if(ledger?.version!==entry.version || Object.entries(entry.tasks).some(([id,task])=>ledger.bindings?.[id]?.task!==task)
        || entry.held.some(id=>!ledger.held?.[id] || ledger.bindings?.[id])) throw Error('Concurrent ProjectFlow save.');
    if(!ledger.acknowledged || ledger.receiptSchema!==2) {
      ledger.acknowledged=true;
      ledger.receiptSchema=2;
      changed=true;
    }
  }
  if(changed) await commit(current,etag);
}

async function syncPortfolio() {
  const connections=(Object.values(directory || {}) as Connection[]).filter(c=>c.enabled);
  if(!connections.length) return;
  const {current,etag}=await readRevision();
  let updated=current;
  const deliveries:Delivery[]=[];
  let failures=0;
  for(const conn of connections) {
    try {
      const id=storageKey(conn.project);
      const previous=updated.correspondence?.[id];
      const source=await fetch(hf+'/v1/projectflow/work/'+encodeURIComponent(conn.project),{headers:{Authorization:'Bearer '+conn.token}});
      if(!source.ok) throw Error('Project evidence unavailable ('+source.status+').');
      const batch:WorkBatch=await source.json();
      if(batch.project!==conn.project || batch.organisation!==org) throw Error('Project binding changed.');
      if(previous?.version===batch.version && previous.acknowledged && previous.receiptSchema===2) continue;
      const applied=applyWorkSnapshot(updated,batch,previous?.version || null,{},Date.now());
      updated=applied.snapshot;
      const held=batch.issues.filter(i=>updated.correspondence?.[id]?.held?.[i.id] && !applied.receipts[i.id]).map(i=>i.id);
      deliveries.push({project:conn.project,token:conn.token,version:batch.version,tasks:applied.receipts,held});
    } catch(error) {
      failures++;
      console.error(error instanceof Error?error.message:'Project import failed.');
    }
  }
  if(updated!==current) await commit(updated,etag);
  for(let offset=0;offset<deliveries.length;offset+=50) await acknowledge(deliveries.slice(offset,offset+50));
  console.log('Checked '+connections.length+' projects and acknowledged '+deliveries.length+' updated projects.');
  if(failures) throw Error(failures+' projects need another sync.');
}
for(let attempt=1;;attempt++) {
  try {await syncPortfolio();break;}
  catch(error) {
    if(attempt>=3) throw error;
    console.error(error instanceof Error?error.message:'Portfolio sync will retry.');
    await new Promise(resolve=>setTimeout(resolve,attempt*2500));
  }
}
