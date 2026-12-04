import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const ctx={window:{},document:{addEventListener(){}}};
for(const name of ['rink-exercise-library.js','ice-practice-planner.js'])
 runInNewContext(readFileSync(new URL('../'+name,import.meta.url),'utf8'),ctx);
const api=ctx.window.NSKIcePractice;
const input={age:'U9',players:16,minutes:45,stations:2,focus:'pass'};
test('Swedish quick entry fills the requested values without inventing fields',()=>{
 const parsed=api.parseBrief('45 minuter för 16 U9-spelare, två stationer, fokus på passningar.');
 assert.deepEqual({...parsed},input);
 assert.deepEqual({...api.parseBrief('35 min, 20 spelare och fokus på skott')},{minutes:35,players:20,focus:'shoot'});
 assert.deepEqual({...api.parseBrief('42 minuter U18, 12 spelare')},{minutes:42,players:12});
});
test('45 minutes and 16 youth players are all accounted for, including transitions',()=>{
 const p=api.recommend(input);
 assert.equal(p.warmTime+p.stationTime+p.gameTime,45);
 assert.equal(p.rounds.reduce((sum,n)=>sum+n,0)+p.rotate,28);
 assert.deepEqual([...p.groups],[8,8]);
 assert.match(p.exercises[1].title,/Passa och följ/);
 assert.equal(p.exercises[1].equipment,'Puckar, klubbor och koner');
 assert.equal(p.exercises.at(-1).title,'2 mot 2 på liten yta');
});
test('realistic station timings and balanced groups hold throughout the range',()=>{
 for(const stations of [1,2,3])for(let n=stations===3?25:20;n<=120;n++)for(const focus of ['puck','game','shoot','pass','skate']){
  const p=api.recommend({...input,players:19,stations,minutes:n,focus});
  assert.equal(p.exercises.length,stations+2);
  assert.equal(new Set(p.exercises.map(e=>e.id)).size,p.exercises.length);
  assert.equal(p.groups.reduce((sum,k)=>sum+k,0),19);
  assert.ok(Math.max(...p.groups)-Math.min(...p.groups)<=1);
  assert.equal(p.rounds.reduce((a,b)=>a+b,0)+p.rotate*(stations-1)+p.warmTime+p.gameTime,n);
 }
 assert.throws(()=>api.recommend({...input,players:5,stations:2}),/tre spelare/);
 assert.throws(()=>api.recommend({...input,minutes:20,stations:3}),/25 minuter/);
 assert.ok(api.recommend({...input,age:'TKH'}).exercises.every(e=>!e.min));
});
test('station swaps and substitutions preserve unrelated choices and a fixed timetable',()=>{
 const p=api.recommend(input),moved=api.swapStations(p,1,1);
 assert.equal(moved.exercises[1].id,p.exercises[2].id);
 assert.equal(moved.exercises[0].id,p.exercises[0].id);
 assert.equal(moved.exercises.at(-1).id,p.exercises.at(-1).id);
 const custom={id:'drawing-x',source:'drawing',title:'Test'};
 const result=api.replaceExercise(moved,2,custom);assert.equal(result.exercises[2].source,'drawing');
 assert.notEqual(p.exercises[2].id,custom.id);assert.equal(result.stationTime,p.stationTime);
});
test('the text report distinguishes recognized, ambiguous and unsupported instructions',()=>{
 const exact=api.interpretBrief('45 minuter för 16 U9-spelare, tre stationer, fokus på passningar.');
 assert.deepEqual({...exact.values},{...input,stations:3});
 assert.equal(exact.unparsed,'');assert.equal(exact.warnings.length,0);
 const partial=api.interpretBrief('45 minuter, fyra stationer och fokus på passningar. Extra is vid sargen.');
 assert.deepEqual({...partial.values},{minutes:45,focus:'pass'});
 assert.match(partial.warnings.join(' '),/Stationer: ange 1–3/);
 assert.match(partial.unparsed,/extra is vid sargen/);
 const conflicting=api.interpretBrief('30 eller 45 minuter, U9 eller U10, två stationer, fokus på passningar och skott');
 assert.deepEqual({...conflicting.values},{stations:2});
 assert.equal(conflicting.warnings.length,3);
 const negated=api.interpretBrief('45 minuter för 16 spelare utan skott och inte två stationer.');
 assert.deepEqual({...negated.values},{minutes:45,players:16});
 assert.match(negated.unparsed,/utan skott.*inte två stationer/);
 const range=api.interpretBrief('45 minuter, 16–20 spelare och två eller tre stationer');
 assert.deepEqual({...range.values},{minutes:45});
 assert.match(range.warnings.join(' '),/Spelare: flera.*Stationer: flera/);
});
test('a change in any form field makes the proposal stale without changing the saved settings',()=>{
 const p=api.recommend(input),form={...input,players:20,focus:'shoot'};
 assert.deepEqual([...api.changedFields(p.settings,form)],['players','focus']);
 assert.deepEqual({...p.settings},input);
 assert.equal(api.changedFields(p.settings,input).length,0);
});
