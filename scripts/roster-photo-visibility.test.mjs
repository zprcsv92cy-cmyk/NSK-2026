import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../roster-view.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf(' function rosterPhotoQueue('),source.indexOf(' function init(){'));
const context={};
vm.runInNewContext(code+';globalThis.queue=rosterPhotoQueue;',context);
const entry=(kind,id,available=()=>true,team='18')=>({key:JSON.stringify([team,kind,id]),team,kind,id,available});

test('roster requests one photo only after its row scrolls on screen',()=>{
 const seen=[],nodes=new Set();
 let callback;
 class Observer{constructor(fn){callback=fn;}observe(node){nodes.add(node);}unobserve(node){nodes.delete(node);}}
 const sync=context.queue((node,...person)=>seen.push([node,...person]),Observer);
 const first={},offscreen={},coach={};
 const players=new Map([[first,entry('player','1')],[offscreen,entry('player','2')]]);
 sync(players);
 assert.equal(nodes.size,2);
 assert.deepEqual(seen,[],'no authenticated photo requests block the names list');
 callback([{target:first,isIntersecting:true},{target:offscreen,isIntersecting:false}]);
 assert.deepEqual(seen,[[first,'18','player','1']]);
 sync(players);
 assert.equal(nodes.has(first),false);
 sync(new Map([[coach,entry('coach','4')]]));
 callback([{target:offscreen,isIntersecting:true},{target:coach,isIntersecting:true}]);
 assert.deepEqual(seen,[[first,'18','player','1'],[coach,'18','coach','4']]);
});

test('filtered, removed, or replaced roster rows do not request stale images',()=>{
 let visible=true,callback;
 const seen=[],image={};
 class Observer{constructor(fn){callback=fn;}observe(){}unobserve(){}}
 const sync=context.queue((_,...person)=>seen.push(person),Observer);
 sync(new Map([[image,entry('player','1',()=>visible)]]));
 visible=false;
 callback([{target:image,isIntersecting:true}]);
 assert.deepEqual(seen,[]);
 sync(new Map([[image,entry('player','1',()=>true,'19')]]));
 callback([{target:image,isIntersecting:true}]);
 assert.deepEqual(seen,[['19','player','1']]);
});

test('without IntersectionObserver the selected list still loads its photos',()=>{
 const seen=[],image={};
 const sync=context.queue((_,...person)=>seen.push(person));
 sync(new Map([[image,entry('coach','1')]]));
 sync(new Map([[image,entry('coach','1')]]));
 assert.deepEqual(seen,[['18','coach','1']]);
});
