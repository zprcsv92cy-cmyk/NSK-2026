import test from 'node:test';import assert from 'node:assert/strict';
import {ShiftLock} from '../worker/production-api-v42-reference.js';
function fixture(t,{batchSize,bulk=false,shiftCount=15,playerPages=1,shiftPages=1}={}){
 const records=[],before=globalThis.fetch;let writes=0,failAt=0,reads=0,loseBatchReply=false,corruptBatch=false;const bulkCalls=[];
 const mapping={lag:90001,spelare:90002,tranare:90003,poolspel:90004,matcher:90005,laguppstallningar:90006,bytesschema:90007,malvaktsstatistik:90008,spelaretranare:90009,matchkonfiguration:90010};
 const tables={pool:mapping.poolspel,team:mapping.lag,players:mapping.spelare,shifts:mapping.bytesschema};
 globalThis.fetch=async(input,options={})=>{const url=new URL(input);assert.equal(url.origin,'https://api.baserow.io');const parts=url.pathname.split('/'),table=Number(parts[5]),id=Number(parts[6]);const page=Number(url.searchParams.get('page')||1);if(!options.method||options.method==='GET')reads++;
  if(table===tables.pool)return Response.json({id:10,Lag:[18],'Antal lag':1,'Antal matcher':3,Perioder:1});
  if(table===tables.team)return Response.json({id:18,Namn:'NSK Team 18'});
  if(table===tables.players)return Response.json({results:page===1?[2,3,4].map(id=>({id,Lag:[18]})):[],next:page<playerPages?'next':null});
  if(table===tables.shifts){if(!options.method||options.method==='GET')return id?Response.json(records.find(r=>r.id===id)):Response.json({results:page===1?records:[],next:page<shiftPages?'next':null});if(parts[6]==='batch'){
   const {items}=JSON.parse(options.body);bulkCalls.push([options.method,items.length]);
   const saved=items.map(payload=>{
    writes++;
    if(options.method==='POST'){const row={id:100+records.length,...payload};records.push(row);return row;}
    const row=records.find(r=>r.id===payload.id);assert(row);Object.assign(row,payload);return row;
   });
   if(corruptBatch){corruptBatch=false;records[0]['Tid kvar']='00:00';}
   if(loseBatchReply){loseBatchReply=false;return Response.json({error:'Synthetic lost acknowledgment'},{status:502});}
   return Response.json({items:saved});
  }if(writes+1===failAt){failAt=0;return Response.json({error:'Synthetic interruption'},{status:502});}writes++;const payload=JSON.parse(options.body);if(options.method==='POST'){const row={id:100+records.length,...payload};records.push(row);return Response.json(row);}const row=records.find(r=>r.id===id);Object.assign(row,payload);return Response.json(row);}
  throw Error('Unexpected synthetic request');
 };
 t.after(()=>{globalThis.fetch=before;});const lock=new ShiftLock({storage:{get:async()=>undefined}},{BASEROW_TOKEN:'synthetic',BASEROW_DATABASE_ID:'999999',BASEROW_TABLE_IDS:JSON.stringify(mapping),NSK_ISOLATED_MODE:'true',NSK_SHIFT_SAVE_BATCH_SIZE:batchSize,NSK_SHIFT_BULK_WRITES:bulk?'true':undefined});
 const shifts=Array.from({length:shiftCount},(_,i)=>({period_no:1,time_left:String(shiftCount-i).padStart(2,'0')+':00',players:[2,3,4]}));
 const save=(schedule=shifts)=>lock.fetch(new Request('https://internal.invalid/',{method:'POST',body:JSON.stringify({action:'save',pool_id:10,lag_no:1,match_no:3,shifts:schedule})}));
 return {save,records,shifts,writes:()=>writes,reads:()=>reads,fail(n){failAt=n;},bulkCalls,loseReply(){loseBatchReply=true;},corrupt(){corruptBatch=true;}};
}
test('fifteen new shifts complete in bounded request batches',async t=>{
 const f=fixture(t);let calls=0,result;do{const response=await f.save();calls++;assert.equal(response.status,200);result=await response.json();assert(calls<=20);}while(result.cleanup_pending);
 assert.equal(calls,3);assert.equal(result.count,15);assert.equal(f.writes(),15);assert.equal(f.records.length,15);assert.equal(f.reads(),16);
});

test('a failed batch resumes from its saved rows without duplicates or lost checks',async t=>{
 const f=fixture(t);f.fail(7);let r=await f.save();assert.equal(r.status,200);assert.equal((await r.json()).cleanup_pending,true);r=await f.save();assert.equal(r.status,502);assert.equal(f.records.length,6);
 let result;do{r=await f.save();assert.equal(r.status,200);result=await r.json();}while(result.cleanup_pending);
 assert.equal(result.count,15);assert.equal(new Set(f.records.map(r=>r.Bytenummer)).size,15);assert.equal(f.writes(),15);
 f.records[0].Genomfört=true;const before=f.writes();r=await f.save();assert.equal(r.status,200);assert.equal(f.writes(),before);assert.equal(f.records[0].Genomfört,true);
});

test('completed marks still prevent a partially created schedule from being replaced',async t=>{
 const f=fixture(t);await f.save();assert.equal(f.records.length,5);f.records[0].Genomfört=true;
 const r=await f.save();assert.equal(r.status,409);assert.equal(f.writes(),5);assert.equal(f.records[0].Genomfört,true);
});


test('opt-in batch saves fifteen shifts in one request and a lost reply needs no duplicate writes',async t=>{
 const f=fixture(t,{batchSize:'15'});
 const first=await f.save();assert.equal(first.status,200);
 assert.deepEqual(await first.json(),{ok:true,count:15,verified:true});
 assert.equal(f.writes(),15);assert.equal(f.reads(),6);
 // Reissue the exact payload as if the client lost the first acknowledgment.
 const again=await f.save();assert.equal(again.status,200);
 assert.deepEqual(await again.json(),{ok:true,count:15,verified:true});
 assert.equal(f.writes(),15);assert.equal(new Set(f.records.map(r=>r.Bytenummer)).size,15);
});

test('opt-in batch can resume after a partial database failure, preserving saved row IDs',async t=>{
 const f=fixture(t,{batchSize:'15',shiftCount:20});f.fail(11);
 const failed=await f.save();assert.equal(failed.status,502);assert.equal(f.records.length,10);
 const ids=f.records.map(r=>r.id);
 const resumed=await f.save();assert.equal(resumed.status,200);
 assert.deepEqual(await resumed.json(),{ok:true,count:20,verified:true});
 assert.equal(f.writes(),20);assert.equal(new Set(f.records.map(r=>r.Bytenummer)).size,20);
 assert.deepEqual(f.records.slice(0,10).map(r=>r.id),ids);
});

test('opt-in batch still stops an unfinished save after a shift has been completed',async t=>{
 const f=fixture(t,{batchSize:'15',shiftCount:20});
 const partial=await f.save();assert.equal(partial.status,200);
 assert.deepEqual(await partial.json(),{ok:true,cleanup_pending:true,progress:15,expected:20});
 f.records[0].Genomfört=true;
 const before=structuredClone(f.records);
 const blocked=await f.save();assert.equal(blocked.status,409);
 assert.equal(f.writes(),15);assert.deepEqual(f.records,before);
});

test('opt-in batch cannot alter completed shifts even after the whole schedule was saved',async t=>{
 const f=fixture(t,{batchSize:'15'});assert.equal((await f.save()).status,200);
 f.records[0].Genomfört=true;const original=structuredClone(f.records);
 const changed=structuredClone(f.shifts);changed[0].time_left='14:59';
 assert.equal((await f.save(changed)).status,409);
 assert.equal((await f.save()).status,200);
 assert.equal(f.writes(),15);assert.deepEqual(f.records,original);
});

test('a large existing shift table retains the five-write fallback even when opted in',async t=>{
 const f=fixture(t,{batchSize:'15',shiftPages:9});
 const response=await f.save();assert.equal(response.status,200);
 assert.equal((await response.json()).progress,5);assert.equal(f.writes(),5);
});

test('a large player table retains the five-write fallback even when opted in',async t=>{
 const f=fixture(t,{batchSize:'15',playerPages:5});
 const response=await f.save();assert.equal(response.status,200);
 assert.equal((await response.json()).progress,5);assert.equal(f.writes(),5);
});

test('the lock serializes two opt-in saves of the same schedule without duplicate writes',async t=>{
 const f=fixture(t,{batchSize:'15'});
 const responses=await Promise.all([f.save(),f.save()]);
 for(const r of responses){assert.equal(r.status,200);assert.equal((await r.json()).verified,true);}
 assert.equal(f.writes(),15);assert.equal(new Set(f.records.map(r=>r.Bytenummer)).size,15);
});


test('bulk creates one request for fifteen shifts, verifies all rows and skips unchanged rows',async t=>{
 const f=fixture(t,{bulk:true});
 assert.deepEqual(await (await f.save()).json(),{ok:true,count:15,verified:true});
 assert.deepEqual(f.bulkCalls,[['POST',15]]);
 assert.equal(f.writes(),15);
 assert.equal(f.reads(),6);
 assert.deepEqual(await (await f.save()).json(),{ok:true,count:15,verified:true});
 assert.deepEqual(f.bulkCalls,[['POST',15]]);
});

test('bulk saves mixed changes and missing shifts without replacing row IDs',async t=>{
 const f=fixture(t,{bulk:true,shiftCount:30});
 f.records.push({id:42,Poolspel:[10],Lagnummer:1,Matchnummer:3,Bytenummer:1,Periodnummer:1,'Tid kvar':'29:58','Spelare på plan':[2,3],Genomfört:false});
 assert.deepEqual(await (await f.save()).json(),{ok:true,count:30,verified:true});
 assert.deepEqual(f.bulkCalls,[['PATCH',1],['POST',25],['POST',4]]);
 assert.equal(f.records[0].id,42);
 assert.equal(f.records[0]['Tid kvar'],'30:00');
 assert.equal(new Set(f.records.map(row=>row.Bytenummer)).size,30);
 f.records[0].Genomfört=true;
 const changed=structuredClone(f.shifts);changed[0].time_left='29:59';
 assert.equal((await f.save(changed)).status,409);
 assert.equal(f.bulkCalls.length,3);
 assert.equal(f.records[0].Genomfört,true);
});

test('bulk recovery after a committed write with lost acknowledgment creates no duplicate rows',async t=>{
 const f=fixture(t,{bulk:true,shiftCount:30});f.loseReply();
 const interrupted=await f.save();
 assert.equal(interrupted.status,502);assert.equal(f.records.length,25);
 const ids=f.records.map(row=>row.id);
 const responses=await Promise.all([f.save(),f.save()]);
 for(const response of responses)assert.deepEqual(await response.json(),{ok:true,count:30,verified:true});
 assert.deepEqual(f.bulkCalls,[['POST',25],['POST',5]]);
 assert.deepEqual(f.records.slice(0,25).map(row=>row.id),ids);
 assert.equal(new Set(f.records.map(row=>row.Bytenummer)).size,30);
});

test('bulk does not report success when the reread has correct count but wrong contents',async t=>{
 const f=fixture(t,{bulk:true});f.corrupt();
 assert.equal((await f.save()).status,502);
 assert.deepEqual(await (await f.save()).json(),{ok:true,count:15,verified:true});
 assert.deepEqual(f.bulkCalls,[['POST',15],['PATCH',1]]);
});
