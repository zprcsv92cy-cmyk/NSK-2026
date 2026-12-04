import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const context={window:{}};
runInNewContext(readFileSync(new URL('../rink-route-shaping.js',import.meta.url),'utf8'),context);
const lib=context.window.NskRinkRouteShaping;
const clone=x=>JSON.parse(JSON.stringify(x));
test('a dense curve has up to five handles; moving an interior handle leaves endpoints, IDs and linked shots unchanged',()=>{
 const original={id:'path',type:'curve',x:200,y:90,motion:'backward',routeStyle:'planned',
  shotEnd:{x:240,y:78,goalId:'net'},points:Array.from({length:61},(_,i)=>({x:200,y:90+i*8}))};
 const before=JSON.stringify(original);
 const controls=lib.handles(original),index=controls[2].index;
 assert.equal(controls.length,5);assert.equal(new Set(controls.map(h=>h.index)).size,5);
 const next=lib.to(original,controls,index,{x:40,y:20});
 assert.deepEqual(clone(next.points[index]),{x:240,y:original.points[index].y+20});
 for(const h of controls.filter(h=>h.index!==index))assert.deepEqual(clone(next.points[h.index]),original.points[h.index]);
 assert.ok(next.points[index-4].x>200&&next.points[index-4].x<240);
 for(const key of ['shotEnd','id','motion','routeStyle'])assert.deepEqual(clone(next[key]),original[key]);
 assert.equal(JSON.stringify(original),before);
});
test('a straight route edits one endpoint at a time and stays inside the same rink bounds',()=>{
 const line={type:'skate',x:90,y:100,x2:100,y2:340,id:'straight'};
 const handles=lib.handles(line);
 assert.equal(handles.length,2);
 assert.deepEqual(clone(lib.to(line,handles,1,{x:999,y:-999})),{...line,x2:458,y2:20});
 assert.equal(lib.to(line,handles,17,{x:3,y:9}),null);
 assert.equal(lib.handles({type:'cone'}).length,0);
});
