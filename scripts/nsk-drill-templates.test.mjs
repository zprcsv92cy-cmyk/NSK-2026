import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const context={window:{},URLSearchParams};
runInNewContext(readFileSync(new URL('../nsk-drill-templates.js',import.meta.url),'utf8'),context);
const lib=context.window.NSKDrillTemplates;
test('the three original drills fit eight U9 players on quarter ice, but not twelve or another rink area',()=>{
 const example=lib.filters(new URLSearchParams('niva=U9&grupp=8&isyta=quarter'));
 assert.equal(lib.entries.filter(e=>lib.matches(e,example)).length,3);
 assert.equal(lib.entries.filter(e=>lib.matches(e,{...example,players:12})).length,0);
 assert.equal(lib.entries.filter(e=>lib.matches(e,{...example,ice:'half'})).length,0);
 assert.equal(lib.entries.filter(e=>lib.matches(e,{...example,players:4})).length,2);
 assert.equal(lib.query(example).toString(),'niva=U9&grupp=8&isyta=quarter');
});
test('copy is isolated including path points; open play has starting positions but no invented routes',()=>{
 const drill=lib.get('sargbagen'),original=JSON.stringify(drill);
 const copy=lib.snapshot(drill),curve=copy.marks.find(m=>m.type==='curve');curve.x+=22;curve.points[0].x+=8;
 assert.equal(JSON.stringify(drill),original);
 assert.ok(copy.marks.every((m,i)=>m.id===drill.marks[i].id));
 assert.equal(lib.get('tvapass-till-mal').marks.some(m=>['curve','skate','pass','shot'].includes(m.type)),false);
 assert.equal(lib.get('../startsida/'),null);
});
