import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const context={window:{},URLSearchParams};
runInNewContext(readFileSync(new URL('../nsk-drill-templates.js',import.meta.url),'utf8'),context);
const lib=context.window.NSKDrillTemplates;
test('twelve distinct templates cover TKH–U16 and filter by station size and all three rink areas',()=>{
 assert.equal(lib.entries.length,12);
 assert.equal(new Set(lib.entries.map(e=>e.id)).size,12);
 const example=lib.filters(new URLSearchParams('niva=U9&grupp=8&isyta=quarter'));
 assert.equal(lib.entries.filter(e=>lib.matches(e,example)).length,5);
 assert.equal(lib.entries.filter(e=>lib.matches(e,{...example,players:12})).length,0);
 assert.equal(lib.entries.filter(e=>lib.matches(e,{...example,ice:'half'})).length,1);
 assert.equal(lib.entries.filter(e=>lib.matches(e,{...example,ice:'full'})).length,0);
 assert.equal(lib.entries.filter(e=>lib.matches(e,{...example,players:4})).length,4);
 assert.equal(lib.entries.filter(e=>lib.matches(e,{...example,age:'TKH'})).length,2);
 const older=lib.filters(new URLSearchParams('niva=U13&grupp=10&isyta=full'));
 assert.equal(lib.entries.filter(e=>lib.matches(e,older)).length,2);
 assert.equal(lib.query(example).toString(),'niva=U9&grupp=8&isyta=quarter');
});
test('all diagrams have allowed categories, tags and editable marks inside the illustrated rink area',()=>{
 const html=readFileSync(new URL('../ritverktyg/index.html',import.meta.url),'utf8');
 for(const entry of lib.entries){
  assert.match(entry.id,/^[a-z0-9-]+$/);
  assert.ok(html.includes('<option>'+entry.editorCategory+'</option>'));
  assert.ok(['pass','skate','puck','shoot','game'].includes(entry.tag));
  assert.ok(entry.min<=entry.max&&entry.max<=16);
  const xMax=entry.ice==='quarter'?228:458,yMax=entry.ice==='quarter'?304:entry.ice==='half'?423:840;
  const snapshot=lib.snapshot(entry);
  assert.ok(snapshot.marks.length>5);
  for(const [x,y] of snapshot.marks.flatMap(m=>[[m.x,m.y],...(m.points??[]).map(p=>[p.x,p.y]),...(m.x2!==undefined?[[m.x2,m.y2]]:[])])){
   assert.ok(x>=24&&x<=xMax&&y>=55&&y<=yMax,entry.id+' '+[x,y]);
  }
  assert.equal(lib.practiceEntry(entry).ice,entry.ice);
 }
});
test('copy is isolated including path points; open play has starting positions but no invented routes',()=>{
 const drill=lib.get('sargbagen'),original=JSON.stringify(drill);
 const copy=lib.snapshot(drill),curve=copy.marks.find(m=>m.type==='curve');curve.x+=22;curve.points[0].x+=8;
 assert.equal(JSON.stringify(drill),original);
 assert.ok(copy.marks.every((m,i)=>m.id===drill.marks[i].id));
 for(const id of ['tvapass-till-mal','spegelduellen','portval-helis','tre-mot-tre-omstallning'])
  assert.equal(lib.get(id).marks.some(m=>['curve','skate','pass','shot'].includes(m.type)),false);
 assert.equal(lib.get('../startsida/'),null);
});
