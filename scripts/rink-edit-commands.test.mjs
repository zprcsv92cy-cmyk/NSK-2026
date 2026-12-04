import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const ctx={window:{}};
runInNewContext(readFileSync(new URL('../rink-edit-commands.js',import.meta.url),'utf8'),ctx);
const {parse}=ctx.window.NskRinkEditCommands;
const led=(id,x,y)=>[0,1,2].map(n=>({id:id+n,type:'player',patternType:'players',patternId:id,x,y:y+n*28,patternIndex:n}));
const unrelated=[{id:'p',type:'pass',x:200,y:300,x2:280,y2:280},{id:'s',type:'shot',x:350,y:180,x2:240,y2:78},{id:'loose',type:'player',x:50,y:480}];
test('Swedish left-side command moves only the left-hand group, not loose players or paths',()=>{
 const scene=[...led('l',125,380),...led('r',355,380),...unrelated],before=structuredClone(scene);
 const p=parse('Kan du flytta vänstra ledet närmare sargen?',scene);
 assert.equal(p.ok,true);assert.deepEqual([...p.ids],['l0','l1','l2']);assert.ok(p.dx<0);assert.equal(p.dy,0);
 assert.deepEqual(scene,before);
});
test('absolute and relative directions support selected led and Swedish decimal distance',()=>{
 const scene=[...led('l',125,405),...led('r',355,170)];
 for(const command of ['Flytta markerade ledet 2,5 meter uppåt','Flytta markerade spelarledet lite uppåt','Flytta det markerade ledet 2,5 m upp']){
  const p=parse(command,scene,'r1');assert.equal(p.ok,true);assert.deepEqual([...p.ids],['r0','r1','r2']);assert.equal(p.dx,0);assert.ok(Math.abs(p.dy+820/60*2.5)<.001);
 }
 assert.equal(parse('Flytta högra ledet till höger sarg',scene).dx,85);
 assert.equal(parse('Flytta översta ledet 2 meter ner',scene).dy,820/60*2);
});
test('ambiguous and compound instructions do not yield a partial move',()=>{
 const scene=[...led('a',110,400),...led('b',122,165)];
 assert.match(parse('Flytta vänstra ledet närmare sargen',scene).message,/Flera led/);
 assert.match(parse('Flytta ledet åt vänster',scene).message,/Vilket led/);
 assert.match(parse('Flytta markerade ledet åt vänster',scene,'p').message,/Markera först/);
 assert.match(parse('Flytta ledet nära sarg',[...led('c',240,380)]).message,/förstår inte/);
 assert.match(parse('Flytta ledet närmare sargen',[...led('c',240,380)]).message,/Vilken sarg/);
 assert.equal(parse('Flytta markerade ledet åt vänster och ta bort skottet',scene,'a0').ok,false);
 assert.equal(parse('Flytta vänstra ledet 99 meter uppåt',[...led('c',125,380)]).ok,false);
 assert.equal(parse('Flytta ledet närmare sargen',unrelated).ok,false);
});
