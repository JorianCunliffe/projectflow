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
let revision:Awaited<ReturnType<typeof readRevision>> | undefined;
let failures=0;
for(const conn of Object.values(directory || {}) as {project:string;token:string;enabled:boolean}[]) {
  if(!conn.enabled) continue;
  try {
    const headers={Authorization:'Bearer '+conn.token};
    const projectPath=hf+'/v1/projectflow/work/'+encodeURIComponent(conn.project);
    // All unchanged project reads can share the same earlier Firebase revision.
    // Discard it before writes and on conflicts so retries always preserve later edits.
    revision ??= await readRevision();
    const {current,etag}=revision;
    const previous=current.correspondence?.[storageKey(conn.project)];
    const source=await fetch(projectPath,{headers});
    if(!source.ok) throw Error('Project evidence unavailable ('+source.status+').');
    const batch:WorkBatch=await source.json();
    if(batch.project!==conn.project || batch.organisation!==org) throw Error('Project binding changed.');
    if(previous?.version===batch.version && previous?.acknowledged && previous.receiptSchema===2) continue;
    revision=undefined;
    const applied=applyWorkSnapshot(current,batch,previous?.version || null,{},Date.now());
    async function commit(data:any,etag:string) {
      const target=dbUrl(folder);
      target.searchParams.set('print','silent');
      const result=await fetch(target,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':etag},
        body:JSON.stringify({...data,lastUpdated:Math.max(Date.now(),(data.lastUpdated || 0)+1),writeRevision:(data.writeRevision || 0)+1})});
      if(!result.ok) throw Error(result.status===412?'Concurrent change. The next run will retry.':'Project write failed ('+result.status+').');
    }
    if(applied.snapshot!==current) await commit(applied.snapshot,etag);
    const held=batch.issues.filter(i=>applied.snapshot.correspondence?.[storageKey(conn.project)]?.held?.[i.id] && !applied.receipts[i.id]).map(i=>i.id);
    const deliver=()=>fetch(projectPath+'/receipt',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({version:batch.version,tasks:applied.receipts,held})});
    let receipt=await deliver();
    if(receipt.status===409) {
      const fresh=await fetch(projectPath,{headers});
      if(fresh.ok && (await fresh.json()).version===batch.version) {
        await new Promise(resolve=>setTimeout(resolve,1500));
        receipt=await deliver();
      }
    }
    if(!receipt.ok) {
      const detail=await receipt.json().catch(()=>({}));
      throw Error('Delivery receipt pending ('+receipt.status+'). '+(typeof detail.detail==='string'?detail.detail.slice(0,160):'Will retry.'));
    }
    const saved=await fetch(dbUrl(folder),{headers:{'X-Firebase-ETag':'true'}});
    if(!saved.ok) throw Error('Could not read back the project.');
    const latest=await saved.json(), id=storageKey(conn.project);
    if(latest.correspondence?.[id]?.version===batch.version && (!latest.correspondence[id].acknowledged || latest.correspondence[id].receiptSchema!==2)) {
      latest.correspondence[id].acknowledged=true;
      latest.correspondence[id].receiptSchema=2;
      await commit(latest,saved.headers.get('etag')!);
    }
    console.log('Applied project work and recorded '+Object.keys(applied.receipts).length+' task receipts.');
  } catch(error) {
    revision=undefined;
    failures++;
    console.error(error instanceof Error?error.message:'Project import failed.');
  }
}
if(failures) process.exitCode=1;

