// Run only against the local Firebase emulators, using disposable users and organisations.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
const root='http://127.0.0.1:9900';
const ns='demo-projectflow-default-rtdb';
async function db(path:string, method:string, token:string, body?:unknown) {
  return fetch(root+'/'+path+'.json?ns='+ns+(token==='owner'?'':'&auth='+encodeURIComponent(token)),{method,headers:{...(token==='owner'?{Authorization:'Bearer owner'}:{}),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
}
assert.ok((await db('.settings/rules','PUT','owner',JSON.parse(readFileSync('database.rules.json','utf8')))).ok);
async function user() {
  const email=randomBytes(10).toString('hex')+'@example.test';
  const r=await fetch('http://127.0.0.1:9901/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'emulator-only-example',returnSecureToken:true})});
  assert.ok(r.ok);
  return {...await r.json(),email};
}
const [a,b]=await Promise.all([user(),user()]);
const org='org_'+randomBytes(8).toString('hex');
const profile=(u:any,body:object)=>db('users/'+u.localId,'PUT',u.idToken,body);
assert.ok((await profile(a,{orgId:org})).ok);
assert.ok((await db('organizations/'+org,'PUT',a.idToken,{name:'Local test'})).ok);
const destination='projects/'+org;
assert.ok((await db(destination,'PUT',a.idToken,{lastUpdated:1})).ok);
assert.ok(!(await db(destination,'GET',b.idToken)).ok);
assert.ok(!(await profile(b,{orgId:org})).ok);
const token=randomBytes(15).toString('hex');
assert.ok((await db('invites/'+token,'PUT',a.idToken,{orgId:org,invitedBy:a.localId,email:b.email})).ok);
assert.ok((await profile(b,{orgId:org,inviteToken:token})).ok);
assert.ok((await db('invites/'+token,'DELETE',b.idToken)).ok);
assert.ok((await db(destination,'GET',b.idToken)).ok);
assert.ok((await db(destination,'PUT',a.idToken,{lastUpdated:2,writeRevision:1})).ok);
assert.ok(!(await db(destination,'PUT',b.idToken,{lastUpdated:3})).ok);
assert.ok((await db(destination,'PUT',b.idToken,{lastUpdated:3,writeRevision:2})).ok);
const anonymous=await (await fetch('http://127.0.0.1:9901/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({returnSecureToken:true})})).json();
assert.ok((await db('users/'+anonymous.localId,'PUT','owner',{orgId:org})).ok);
assert.ok((await db(destination,'GET',anonymous.idToken)).ok);
assert.ok(!(await db('projectWorkConnections/'+org,'GET',anonymous.idToken)).ok);
console.log('PASS: member access, separate organisations, invitation redemption, current revision and stale snapshot rejection.');
