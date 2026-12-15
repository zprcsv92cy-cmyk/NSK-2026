import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectSwap,planSwap,swapRevision} from '../worker/pool-shift-swap.mjs';
import {poolSwapData} from './pool-swap-fixture.mjs';

test('match 1 is immutable; only selected future slots change with compensation',async()=>{
 const x=poolSwapData(), inspected=inspectSwap(x);
 const a=planSwap(inspected,[1,4],[2]);
 assert.equal(a.equal,false); assert.deepEqual(a.compensation,[3]);
 const b=planSwap(inspected,[1,4],[2,3]);
 assert.equal(b.equal,true); assert.deepEqual(b.seconds,[[1,120],[2,120],[3,120],[4,120]]);
 assert.deepEqual(b.patches.map(r=>r.id),[200,201,202,300,301,302]);
 assert.deepEqual(b.patches[0]['Spelare på plan'],[3,1]);
 assert.throws(()=>planSwap(inspected,[1,4],[1]),/minst en match/);
 assert.throws(()=>planSwap(inspected,[1,9],[2]),/utespelare/);
 assert.throws(()=>planSwap(inspected,[1,5],[2]),/utespelare/);
 assert.throws(()=>planSwap(inspectSwap({...x,started:[2]}),[1,4],[2]),/låst/);
 assert.notEqual(await swapRevision(inspected),await swapRevision(inspectSwap({...x,started:[2]})));
});
test('in progress, completed, and at scheduled Stockholm faceoff fail closed',()=>{
 const x=poolSwapData();
 x.shifts.find(r=>r.id===200).Genomfört=true;
 for(const r of x.shifts.filter(r=>r.Lagnummer===1&&r.Matchnummer===3))r.Genomfört=true;
 assert.deepEqual(inspectSwap(x).state.map(m=>m.lock),['Utgångspunkt','Startad','Avslutad','']);
 assert.equal(inspectSwap({...x,now:new Date('2099-12-19T10:59:59Z')}).state[3].lock,'');
 assert.equal(inspectSwap({...x,now:new Date('2099-12-19T11:00:00Z')}).state[3].lock,'Starttiden har passerat');
 x.configs.find(c=>c.id===24).Starttid=null;
 assert.equal(inspectSwap({...x,now:new Date('2099-12-19T10:30:00Z')}).state[3].lock,'Starttid saknas');
});
test('real seconds account for short last shift, and incomplete or changed roster blocks',()=>{
 const x=poolSwapData();
 x.pool.Bytestid=23;
 for(const r of x.shifts.filter(r=>r.Lagnummer===1))r['Tid kvar']=['01:00','00:37','00:14'][r.Bytenummer-1];
 const b=planSwap(inspectSwap(x),[1,4],[2,3]);
 assert.equal(b.equal,true);assert.deepEqual(b.seconds.map(x=>x[1]),[120,120,120,120]);
 x.configs[3]['Spelare på plan']=[9,1,2,3,6];
 assert.throws(()=>inspectSwap(x),/samma utespelare/);
 x.configs[3]['Spelare på plan']=[9,1,2,3,4];
 x.shifts=x.shifts.filter(r=>r.id!==401);
 assert.throws(()=>inspectSwap(x),/fullständigt bytesschema/);
});
