import assert from 'node:assert/strict';
import test from 'node:test';
import {applyWorkSnapshot, storageKey} from '../services/projectWork';
import {mergeSnapshot} from '../services/mergeSnapshot';

const issue:any={id:'ask',title:'Confirm signatory',condition:'Identify signer',owner:'',opening:{quote:'Who will sign?'},status:'open',version:'v1',related:[],candidates:[]};
const batch:any={project:'lake',organisation:'org',thread:'t',version:'v1',issues:[issue],activity:[]};
const original:any={projects:{proj_lake:{id:'lake',name:'Lake',milestones:{contract:{id:'c',name:'Contract',subtasks:{human:{id:'human',name:'Execute contract',status:'Not started'}}}}},proj_other:{id:'other',name:'Other'}},activityLogs:{history:{id:'history',details:'Keep me'}},settings:{colour:'blue'}};

test('imports preserve existing object keys, human edits, and unrelated projects',()=>{
  const created=applyWorkSnapshot(original,batch,null,{},100);
  assert.equal(created.snapshot.projects.proj_other,original.projects.proj_other);
  assert.ok(created.snapshot.projects.proj_lake.milestones.contract.subtasks.human);
  assert.deepEqual(created.snapshot.activityLogs.history,original.activityLogs.history);
  const key=storageKey('lake');
  const id=created.snapshot.correspondence[key].bindings.ask.task;
  const replay=applyWorkSnapshot(created.snapshot,batch,'v1',{},200);
  assert.deepEqual(replay.snapshot,created.snapshot);
  const closed={...batch,version:'v2',issues:[{...issue,status:'resolved',version:'v2',resolution:{date:'2026-04-10'}}]};
  const saved=applyWorkSnapshot(created.snapshot,closed,'v1',{},300).snapshot;
  const task=Object.values<any>(saved.projects.proj_lake.milestones).flatMap(m=>Object.values<any>(m.subtasks)).find(t=>t.id===id);
  assert.equal(task.status,'Complete');
  task.status='In progress'; task.name='Human title';
  const newer={...closed,version:'v3',issues:closed.issues.map(i=>({...i,version:'v3'}))};
  const later=applyWorkSnapshot(saved,newer,'v2',{},400).snapshot;
  assert.equal(later.correspondence[key].bindings.ask.humanStatus,true);
  assert.equal(later.projects.proj_lake.milestones['hyperflow-correspondence'].subtasks[0].name,'Human title');
  assert.equal(later.projects.proj_lake.milestones['hyperflow-correspondence'].subtasks[0].status,'In progress');
});

test('a delayed browser save preserves a concurrent import and rejects a simultaneous edit to the same field',()=>{
  const before=[{id:'one',name:'Original',notes:'Before'}];
  const later={stored_one:{...before[0],notes:'External change'},imported:{id:'two',name:'New task'}};
  const merged=mergeSnapshot(before,[{...before[0],name:'My edit'}],later);
  assert.equal(merged.stored_one.name,'My edit');
  assert.equal(merged.stored_one.notes,'External change');
  assert.deepEqual(merged.imported,later.imported);
  assert.throws(()=>mergeSnapshot(before,[{...before[0],notes:'My notes'}],later),/Concurrent edit/);
});

test('holds selected historical requests across retries while automatically importing new requests',()=>{
  const held=applyWorkSnapshot(original,batch,null,{ask:'@hold'},100);
  assert.deepEqual(held.receipts,{});
  const next={...batch,version:'v2',issues:[issue,{...issue,id:'next',title:'Send signed deed'}]};
  const newer=applyWorkSnapshot(held.snapshot,next,'v1',{},200);
  assert.deepEqual(Object.keys(newer.receipts),['next']);
  assert.ok(newer.snapshot.correspondence[storageKey('lake')].held.ask);
  const released=applyWorkSnapshot(newer.snapshot,next,'v2',{ask:'@include'},300);
  assert.deepEqual(Object.keys(released.receipts).sort(),['ask','next']);
  assert.equal(released.snapshot.correspondence[storageKey('lake')].held,undefined);
});

test('a Firebase ledger readback awaiting delivery needs no second project save',()=>{
  const created=applyWorkSnapshot(original,{...batch,activity:[]},null,{},100).snapshot;
  const id=storageKey('lake'), stored=created.correspondence[id];
  const bindings=Object.fromEntries(Object.entries(stored.bindings).map(([key,b])=>
    [key,Object.fromEntries(Object.entries(b as object).reverse())]));
  created.correspondence[id]={bindings,version:stored.version,acknowledged:false};
  assert.equal(applyWorkSnapshot(created,{...batch,activity:[]},'v1',{},200).snapshot,created);
  const empty={...batch,issues:[],activity:[]};
  const saved=applyWorkSnapshot(original,empty,null,{},300).snapshot;
  delete saved.correspondence[id].activity;
  delete saved.correspondence[id].bindings;
  assert.equal(applyWorkSnapshot(saved,empty,'v1',{},400).snapshot,saved);
});
