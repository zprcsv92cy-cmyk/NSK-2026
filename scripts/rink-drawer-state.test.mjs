import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const plannerCode=fs.readFileSync(new URL('../rink-route-planner.js',import.meta.url),'utf8');
const shapeCode=fs.readFileSync(new URL('../rink-route-shaping.js',import.meta.url),'utf8');
const code=fs.readFileSync(new URL('../rink-drawer.js',import.meta.url),'utf8');
const DRAFT='nsk_rink_draft_v2',SAVED='nsk_rink_drawing_v1';
function editor(stored={},movableGoals=false){
 const nodes=new Map(),storage=new Map(Object.entries(stored)),timers=new Map(),documentEvents={},windowEvents={};let nextId=0,quota=false;
 class Node{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.attrs={};this.events={};this.value='';this.dataset={};this.hidden=false;this.open=false;this.options=[];this.textContent='';}
  setAttribute(k,v){this.attrs[k]=v;}
  getAttribute(k){return this.attrs[k]??null;}
  append(n){this.children.push(n);}
  replaceChildren(){this.children=[];}
  addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
  emit(type,event={}){for(const fn of this.events[type]||[])fn(event);}
  focus(){this.focused=true;}
  setPointerCapture(){}
  getScreenCTM(){return {a:1,b:0,inverse:()=>({})};}
  createSVGPoint(){return {x:0,y:0,matrixTransform(){return {x:this.x,y:this.y};}};}
 }
 const node=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
 const tools=['move','goal','player','goalie','puck','cone','skate','pass','shot','divider','divider-yellow','divider-blue','tire','erase','curve','pan'].map(tool=>{const n=new Node('button');n.dataset.tool=tool;return n;});
 if(movableGoals)node('rinkSvg').dataset.goalTemplate='movable';
 node('rinkColor').value='#b11226';node('rinkCategory').value='Passningar';node('rinkCategory').options=[{value:'Passningar'},{value:'Skott'}];
 const bodyClasses=new Set(),rootStyles=new Map();
 const document={documentElement:{style:{setProperty:(k,v)=>rootStyles.set(k,v),getPropertyValue:k=>rootStyles.get(k)||''}},activeElement:null,hidden:false,getElementById:node,createElementNS:(_ns,tag)=>new Node(tag),querySelectorAll:selector=>selector==='[data-tool]'?tools:[],addEventListener:(type,fn)=>{documentEvents[type]=fn;},body:{classList:{toggle:(name,on)=>{const enabled=on===undefined?!bodyClasses.has(name):on;if(enabled)bodyClasses.add(name);else bodyClasses.delete(name);return enabled;},contains:name=>bodyClasses.has(name)}}};
 const context={URLSearchParams,location:{search:''},confirm:()=>true,document,window:{innerWidth:1200,innerHeight:700,requestAnimationFrame:fn=>fn(),addEventListener:(type,fn)=>windowEvents[type]=fn},crypto:{randomUUID:()=>String(++nextId)},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>{if(quota)throw Error('Quota exceeded');storage.set(key,value);}},setTimeout:fn=>{const id=++nextId;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),Blob};
 vm.runInNewContext(plannerCode,context);vm.runInNewContext(shapeCode,context);vm.runInNewContext(code,context);documentEvents.DOMContentLoaded();
 const flush=()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn();}};
 const pointer=(type,x,y,extra={})=>node('rinkSvg').emit(type,{clientX:x,clientY:y,pointerId:1,isPrimary:true,pointerType:'touch',button:0,...extra});
 const choose=tool=>tools.find(t=>t.dataset.tool===tool).onclick();
 return {node,choose,pointer,flush,storage,context,windowEvent:(name,event={})=>windowEvents[name]?.(event),draft:()=>JSON.parse(storage.get(DRAFT)),quota:()=>{quota=true;},leave:()=>windowEvents.pagehide()};
}
function viewTransform(f,rotated=false){
 const svg=f.node('rinkSvg');
 svg.getScreenCTM=()=>{const [x,y,width]=svg.attrs.viewBox.split(' ').map(Number),scale=480/width;return {a:rotated?0:scale,b:rotated?scale:0,inverse:()=>({x,y,scale,rotated})};};
 svg.createSVGPoint=()=>({x:0,y:0,matrixTransform(m){return m.rotated?{x:m.x+this.y/m.scale,y:m.y+(860-this.x)/m.scale}:{x:m.x+this.x/m.scale,y:m.y+this.y/m.scale};}});
 return ()=>svg.attrs.viewBox.split(' ').map(Number);
}
test('building blocks create coherent groups with undo and persistent grouping',()=>{
 for(const [button,type,count] of [['rinkSlalom','tire',4],['rinkTriangle','cone',3],['rinkPlayers','player',5]]){
  const f=editor();f.node(button).onclick();f.flush();const group=f.draft().marks;assert.equal(group.length,count);assert.ok(group.every(m=>m.type===type&&m.patternId===group[0].patternId&&m.patternCount===count));assert.equal(new Set(group.map(m=>m.id)).size,count);
  if(type==='player'){assert.deepEqual(group.map(m=>m.number),['1','2','3','4','5']);assert.ok(Math.abs(group[1].y-group[0].y)>30);}
  if(type==='cone'){const distances=group.map((p,i)=>{const q=group[(i+1)%3];return Math.hypot((p.x-q.x)/(436/30),(p.y-q.y)/(820/60));});assert.ok(distances.every(d=>Math.abs(d-5)<1e-6));assert.equal(f.node('rinkPatternCount').disabled,true);}
  f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks.length,0);f.node('rinkRedo').onclick();f.flush();assert.deepEqual(f.draft().marks,group);
  const restored=editor(Object.fromEntries(f.storage));restored.node('rinkTitle').emit('input');restored.flush();assert.deepEqual(restored.draft().marks,group);
 }
});
test('slalom count, step and width change together and invalid dimensions leave the group intact',()=>{
 const f=editor();f.node('rinkSlalom').onclick();f.flush();const original=f.draft().marks;f.node('rinkPatternCount').value='6';f.node('rinkPatternSpacing').value='3';f.node('rinkPatternWidth').value='5';f.node('rinkPatternCount').onchange();f.flush();const updated=f.draft().marks;assert.equal(updated.length,6);assert.deepEqual(updated.slice(0,4).map(m=>m.id),original.map(m=>m.id));assert.ok(updated.every(m=>m.patternId===original[0].patternId));
 for(let i=1;i<6;i++){assert.ok(Math.abs((updated[i].y-updated[i-1].y)/(820/60)-3)<1e-6);assert.ok(Math.abs(Math.abs(updated[i].x-updated[i-1].x)/(436/30)-5)<1e-6);}
 f.node('rinkPatternCount').value='8';f.node('rinkPatternSpacing').value='12';f.node('rinkPatternCount').onchange();f.flush();assert.deepEqual(f.draft().marks,updated);f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,original);
});
test('moving, copying and deleting a building block operates on the whole group',()=>{
 const f=editor();f.node('rinkSlalom').onclick();f.flush();const before=f.draft().marks,p=before[0];f.pointer('pointerdown',p.x,p.y);f.pointer('pointermove',p.x+20,p.y+30);f.pointer('pointerup',p.x+20,p.y+30);f.flush();const moved=f.draft().marks;for(let i=0;i<4;i++){assert.equal(moved[i].x,before[i].x+20);assert.equal(moved[i].y,before[i].y+30);}
 f.node('rinkDuplicate').onclick();f.flush();const copies=f.draft().marks;assert.equal(copies.length,8);assert.notEqual(copies[4].patternId,copies[0].patternId);assert.equal(new Set(copies.map(m=>m.id)).size,8);assert.deepEqual(copies.slice(0,4),moved);
 f.node('rinkDelete').onclick();f.flush();assert.deepEqual(f.draft().marks,moved);f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,copies);
});
test('groups stop at rink boundaries without distorting their spacing',()=>{
 const f=editor();f.node('rinkTriangle').onclick();f.flush();const original=f.draft().marks,p=original[0];f.pointer('pointerdown',p.x,p.y);f.pointer('pointermove',900,900);f.pointer('pointerup',900,900);f.flush();const moved=f.draft().marks;assert.ok(moved.every(m=>m.x>=22&&m.x<=458&&m.y>=20&&m.y<=840));const dx=moved[0].x-original[0].x,dy=moved[0].y-original[0].y;assert.ok(moved.every((m,i)=>Math.abs(m.x-original[i].x-dx)<1e-6&&Math.abs(m.y-original[i].y-dy)<1e-6));
});
test('player group colors apply together and ungrouping enables individual edits',()=>{
 const f=editor();f.node('rinkPlayers').onclick();f.node('rinkSelectedColor').value='#2563eb';f.node('rinkSelectedColor').onchange();f.flush();assert.ok(f.draft().marks.every(m=>m.color==='#2563eb'));assert.equal(f.node('rinkNumberField').hidden,true);
 f.node('rinkUngroup').onclick();f.flush();assert.ok(f.draft().marks.every(m=>!m.patternId));assert.equal(f.node('rinkNumberField').hidden,false);f.node('rinkNumber').value='99';f.node('rinkNumber').oninput();f.flush();assert.deepEqual(f.draft().marks.map(m=>m.number),['99','2','3','4','5']);
});
test('partial or inconsistent stored groups degrade to editable individual symbols',()=>{
 const f=editor();f.node('rinkSlalom').onclick();f.flush();const original=f.draft().marks;
 for(const marks of [original.slice(0,3),original.map((m,i)=>i===2?{...m,patternIndex:0}:m),original.map(m=>({...m,patternCount:100000}))]){
  const restored=editor({[DRAFT]:JSON.stringify({marks})});restored.node('rinkTitle').emit('input');restored.flush();assert.equal(restored.draft().marks.length,marks.length);assert.ok(restored.draft().marks.every(m=>!m.patternId));
 }
});
test('tidying and pinching preserve explicit group settings and history',()=>{
 const f=editor();f.node('rinkSlalom').onclick();f.flush();const original=f.draft().marks;f.node('rinkTidy').onclick();f.node('rinkTidyApply').onclick();f.flush();assert.deepEqual(f.draft().marks,original);const p=original[0];f.pointer('pointerdown',p.x,p.y);f.pointer('pointermove',p.x+20,p.y+30);f.pointer('pointerdown',300,300,{pointerId:2,isPrimary:false});f.pointer('pointerup',300,300,{pointerId:2,isPrimary:false});f.pointer('pointerup',p.x+20,p.y+30);f.flush();assert.deepEqual(f.draft().marks,original);f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks.length,0);
});
test('pinch zoom keeps the point between both fingers anchored and never edits marks',()=>{
 const mark={id:'a',type:'player',x:120,y:200,color:'#b11226'},f=editor({[DRAFT]:JSON.stringify({marks:[mark]})}),view=viewTransform(f);f.node('rinkTitle').emit('input');f.flush();
 f.pointer('pointerdown',100,300);f.pointer('pointerdown',300,300,{pointerId:2,isPrimary:false});f.pointer('pointermove',400,300,{pointerId:2,isPrimary:false});
 const [x,y,width]=view(),scale=480/width;assert.equal(scale,1.5);assert.ok(Math.abs(x+250/scale-200)<1e-6);assert.ok(Math.abs(y+300/scale-300)<1e-6);
 f.pointer('pointerup',400,300,{pointerId:2,isPrimary:false});f.pointer('pointerup',100,300);f.node('rinkTitle').emit('input');f.flush();assert.deepEqual(f.draft().marks,[mark]);assert.equal(f.node('rinkUndo').disabled,true);
});
test('two fingers pan a zoomed rink without moving objects or changing scale',()=>{
 const mark={id:'a',type:'tire',x:220,y:365,color:'#111827'},f=editor({[DRAFT]:JSON.stringify({marks:[mark]})}),view=viewTransform(f);f.node('rinkZoomIn').onclick();f.node('rinkZoomIn').onclick();const [oldX,oldY,width]=view();
 f.pointer('pointerdown',100,300);f.pointer('pointerdown',300,300,{pointerId:2,isPrimary:false});f.pointer('pointermove',120,320);f.pointer('pointermove',320,320,{pointerId:2,isPrimary:false});
 assert.ok(Math.abs(view()[0]-(oldX-10))<1e-6);assert.ok(Math.abs(view()[1]-(oldY-10))<1e-6);assert.equal(view()[2],width);f.pointer('pointerup',320,320,{pointerId:2,isPrimary:false});f.pointer('pointerup',120,320);f.node('rinkTitle').emit('input');f.flush();assert.deepEqual(f.draft().marks,[mark]);
});
test('pinching rolls back provisional drawing, placement, erasure and object movement',()=>{
 for(const tool of ['curve','skate','pass','shot','player','cone','tire','erase','move']){
  const mark={id:'a',type:'player',x:100,y:200,color:'#b11226'},f=editor({[DRAFT]:JSON.stringify({marks:[mark]})});viewTransform(f);f.choose(tool);f.pointer('pointerdown',100,200);f.pointer('pointermove',130,230);f.pointer('pointerdown',300,300,{pointerId:2,isPrimary:false});f.flush();
  f.pointer('pointerup',300,300,{pointerId:2,isPrimary:false});f.pointer('pointermove',160,260);f.pointer('pointerup',160,260);f.node('rinkTitle').emit('input');f.flush();assert.deepEqual(f.draft().marks,[mark],tool);assert.equal(f.node('rinkUndo').disabled,true,tool);assert.equal(f.context.document.body.classList.contains('rink-gesturing'),false);
  f.choose('cone');f.pointer('pointerdown',250,400);f.pointer('pointerup',250,400);f.flush();assert.equal(f.draft().marks.length,2,tool);
 }
});
test('a pinch preserves redo history when it cancels a newly started stroke',()=>{
 const f=editor();viewTransform(f);f.choose('player');f.pointer('pointerdown',100,200);f.pointer('pointerup',100,200);f.node('rinkUndo').onclick();f.choose('curve');f.pointer('pointerdown',100,300);f.pointer('pointermove',150,350);f.pointer('pointerdown',300,300,{pointerId:2,isPrimary:false});f.pointer('pointerup',300,300,{pointerId:2,isPrimary:false});f.pointer('pointerup',150,350);assert.equal(f.node('rinkRedo').disabled,false);f.node('rinkRedo').onclick();f.flush();assert.equal(f.draft().marks.length,1);assert.equal(f.draft().marks[0].type,'player');
});
test('pinch cancellation and zoom limits keep all viewport edges within the rink',()=>{
 const f=editor();const view=viewTransform(f);f.choose('curve');f.pointer('pointerdown',100,300);f.pointer('pointerdown',200,300,{pointerId:2,isPrimary:false});f.pointer('pointermove',1000,300,{pointerId:2,isPrimary:false});assert.equal(view()[2],160);
 f.pointer('pointercancel',1000,300,{pointerId:2,isPrimary:false});f.pointer('lostpointercapture',100,300);f.node('rinkTitle').emit('input');f.flush();assert.deepEqual(f.draft().marks,[]);assert.equal(f.context.document.body.classList.contains('rink-gesturing'),false);
 f.pointer('pointerdown',100,300);f.pointer('pointerdown',300,300,{pointerId:2,isPrimary:false});f.pointer('pointermove',101,300,{pointerId:2,isPrimary:false});assert.deepEqual(view(),[0,0,480,860]);f.pointer('pointerup',101,300,{pointerId:2,isPrimary:false});f.pointer('pointerup',100,300);
});
test('pinch anchoring follows the rotated rink coordinate transform',()=>{
 const f=editor(),view=viewTransform(f,true);f.pointer('pointerdown',300,200);f.pointer('pointerdown',500,200,{pointerId:2,isPrimary:false});f.pointer('pointermove',700,200,{pointerId:2,isPrimary:false});const [x,y,width]=view(),scale=480/width;assert.equal(scale,2);assert.ok(Math.abs(x+200/scale-200)<1e-6);assert.ok(Math.abs(y+(860-500)/scale-460)<1e-6);f.pointer('pointerup',700,200,{pointerId:2,isPrimary:false});f.pointer('pointerup',300,200);
});
test('leaving during a pinch clears held fingers so drawing works on return',()=>{
 const f=editor();viewTransform(f);f.choose('curve');f.pointer('pointerdown',100,300);f.pointer('pointermove',150,350);f.pointer('pointerdown',300,300,{pointerId:2,isPrimary:false});f.leave();assert.deepEqual(f.draft().marks,[]);assert.equal(f.context.document.body.classList.contains('rink-gesturing'),false);
 f.choose('cone');f.pointer('pointerdown',200,400);f.pointer('pointerup',200,400);f.flush();assert.equal(f.draft().marks.length,1);assert.equal(f.draft().marks[0].type,'cone');
});
test('pinching cancels a provisional pass target and lets target editing continue afterward',()=>{
 const pass={id:'p',type:'pass',x:100,y:200,x2:250,y2:200,color:'#2563eb'},f=editor({[DRAFT]:JSON.stringify({marks:[pass]})});viewTransform(f);f.pointer('pointerdown',170,200);f.pointer('pointerup',170,200);f.node('rinkChooseTarget').onclick();f.pointer('pointerdown',100,300);f.pointer('pointerdown',300,300,{pointerId:2,isPrimary:false});f.pointer('pointerup',300,300,{pointerId:2,isPrimary:false});f.pointer('pointerup',100,300);f.node('rinkTitle').emit('input');f.flush();assert.deepEqual(f.draft().marks,[pass]);
 f.pointer('pointerdown',300,400);f.pointer('pointerup',300,400);f.flush();assert.equal(f.draft().marks[0].x2,300);assert.equal(f.draft().marks[0].y2,400);f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,[pass]);
});
test('rink drafts preserve symbol changes, numbers, duplication and undo/redo without replacing manual saves',()=>{
 const f=editor({[SAVED]:JSON.stringify({title:'Arkiv',category:'Passningar',description:'',marks:[]})});
 f.choose('player');f.pointer('pointerdown',100,100);f.pointer('pointerup',100,100);f.flush();assert.equal(f.draft().marks.length,1);
 f.node('rinkNumber').value='18';f.node('rinkNumber').oninput();f.node('rinkNumber').onblur();f.node('rinkDuplicate').onclick();f.flush();assert.deepEqual(f.draft().marks.map(m=>m.number),['18','18']);
 f.node('rinkSelectedColor').value='#2563eb';f.node('rinkSelectedColor').onchange();f.flush();assert.equal(f.draft().marks[1].color,'#2563eb');
 f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks[1].color,'#b11226');f.node('rinkRedo').onclick();f.flush();assert.equal(f.draft().marks[1].color,'#2563eb');
 f.node('rinkTitle').value='Ny övning';f.node('rinkTitle').emit('input');f.leave();assert.equal(f.draft().title,'Ny övning');assert.equal(JSON.parse(f.storage.get(SAVED)).title,'Arkiv');
 const restored=editor(Object.fromEntries(f.storage));assert.equal(restored.node('rinkTitle').value,'Ny övning');restored.choose('move');restored.pointer('pointerdown',125,125);assert.equal(restored.node('rinkNumber').value,'18');
});
test('cancelled movement restores the diagram and history, and leaving mid-drag saves the latest geometry',()=>{
 const f=editor();f.choose('player');f.pointer('pointerdown',100,100);f.pointer('pointerup',100,100);f.flush();f.choose('move');f.pointer('pointerdown',100,100);f.pointer('pointermove',170,170);f.pointer('pointercancel',170,170);f.flush();assert.equal(f.draft().marks[0].x,100);
 f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks.length,0);f.node('rinkRedo').onclick();f.flush();assert.equal(f.draft().marks[0].x,100);
 f.pointer('pointerdown',100,100);f.pointer('pointermove',180,190);f.leave();assert.equal(f.draft().marks[0].x,180);assert.equal(f.draft().marks[0].y,190);
});
test('zoomed touch drawing and moving use the release point even without a final move event',()=>{
 const f=editor();viewTransform(f);
 f.choose('cone');f.pointer('pointerdown',240,430);f.pointer('pointerup',240,430);
 f.node('rinkZoomIn').onclick();f.node('rinkZoomIn').onclick();
 f.choose('move');f.pointer('pointerdown',240,430);f.pointer('pointermove',260,450);f.pointer('pointerup',280,490);f.flush();
 const cone=f.draft().marks[0];assert.deepEqual([cone.x,cone.y],[260,460]);
 for(const tool of ['skate','pass','shot']){
  f.choose(tool);f.pointer('pointerdown',280,490);f.pointer('pointermove',300,510);f.pointer('pointerup',320,550);f.flush();
  const line=f.draft().marks.at(-1);assert.deepEqual([line.type,line.x,line.y,line.x2,line.y2],[tool,260,460,280,490]);
  f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,[cone]);
 }
});
test('short line taps leave the drawing and redo history intact',()=>{
 const f=editor();
 f.choose('cone');f.pointer('pointerdown',200,300);f.pointer('pointerup',200,300);
 f.node('rinkUndo').onclick();
 for(const tool of ['curve','skate','pass','shot']){
  f.choose(tool);f.pointer('pointerdown',100,200);f.pointer('pointerup',101,201);f.flush();
  assert.deepEqual(f.draft().marks,[],tool);
  assert.equal(f.node('rinkUndo').disabled,true,tool);
  assert.equal(f.node('rinkRedo').disabled,false,tool);
 }
 f.node('rinkRedo').onclick();f.flush();assert.equal(f.draft().marks[0].type,'cone');
});
test('empty drafts override old manual drawings; malformed geometry is filtered and quota failures remain visible',()=>{
 const one={id:'old',type:'player',x:100,y:100,color:'#b11226'};
 const f=editor({[SAVED]:JSON.stringify({marks:[one]}),[DRAFT]:JSON.stringify({marks:[],title:'Tomt utkast'})});f.node('rinkTitle').emit('input');f.flush();assert.equal(f.draft().marks.length,0);
 const invalid=editor({[DRAFT]:JSON.stringify({marks:[one,{...one,id:'line',type:'pass',x2:'bad',y2:2}]})});invalid.node('rinkTitle').emit('input');invalid.flush();assert.equal(invalid.draft().marks.length,1);invalid.quota();invalid.node('rinkTitle').emit('input');invalid.flush();assert.match(invalid.node('rinkDraftStatus').textContent,/kunde inte sparas/);
});
test('line gestures persist endpoints, preserve line length at rink edges and cancel incomplete strokes',()=>{
 const f=editor();f.choose('pass');f.pointer('pointerdown',100,200);f.pointer('pointermove',250,300);f.pointer('pointerup',250,300);f.flush();assert.equal(f.draft().marks[0].x2,250);assert.equal(f.draft().marks[0].y2,300);
 f.choose('move');f.pointer('pointerdown',175,250);f.pointer('pointermove',900,700);f.pointer('pointerup',900,700);f.flush();let line=f.draft().marks[0];assert.equal(line.x2-line.x,150);assert.equal(line.y2-line.y,100);assert.equal(line.x2,458);
 f.choose('shot');f.pointer('pointerdown',200,400);f.pointer('pointermove',300,500);f.pointer('pointercancel',300,500);f.flush();assert.equal(f.draft().marks.length,1);
 f.pointer('pointerdown',200,400);f.pointer('pointermove',300,500);f.pointer('pointerup',300,500);f.flush();assert.equal(f.draft().marks[1].type,'shot');
 const restored=editor(Object.fromEntries(f.storage));restored.node('rinkTitle').emit('input');restored.flush();assert.equal(restored.draft().marks[1].x2,300);
});

test('curved paths survive copy, translation, undo and recovery; malformed points are rejected',()=>{
 const f=editor();f.choose('curve');f.pointer('pointerdown',100,200);f.pointer('pointermove',140,230);f.pointer('pointermove',160,300);f.pointer('pointerup',210,340);f.flush();
 const original=f.draft().marks[0];assert.equal(original.points.length,4);assert.equal(original.points[3].x,210);
 f.node('rinkDuplicate').onclick();f.flush();assert.equal(f.draft().marks[0].points[0].x,100);assert.equal(f.draft().marks[1].points[0].x,125);
 f.choose('move');f.pointer('pointerdown',210,340);f.pointer('pointermove',230,360);f.pointer('pointerup',230,360);f.flush();assert.equal(f.draft().marks[0].points[0].x,120);
 f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks[0].points[0].x,100);
 const restored=editor(Object.fromEntries(f.storage));restored.node('rinkTitle').emit('input');restored.flush();assert.deepEqual(restored.draft().marks[0].points,original.points);
 const bad=editor({[DRAFT]:JSON.stringify({marks:[{...original,points:[{x:'bad',y:1}]}]})});bad.node('rinkTitle').emit('input');bad.flush();assert.equal(bad.draft().marks.length,0);
});
test('tapping or moving an existing curved route never appends the release point',()=>{
 const route={id:'r',type:'curve',routeStyle:'planned',motion:'forward',color:'#111827',x:100,y:300,points:[{x:100,y:300},{x:200,y:300},{x:300,y:300}]};
 const f=editor({[DRAFT]:JSON.stringify({marks:[route]})});f.choose('move');
 f.pointer('pointerdown',200,300);f.pointer('pointerup',200,300);f.node('rinkTitle').emit('input');f.flush();assert.deepEqual(f.draft().marks[0].points,route.points);
 f.node('rinkSelectedDirection').value='backward';f.node('rinkSelectedDirection').onchange();f.flush();const split=f.draft().marks;assert.equal(split.length,2);assert.deepEqual(split[0].points.at(-1),{x:200,y:300});assert.deepEqual(split[1].points[0],{x:200,y:300});assert.deepEqual(split[1].points.at(-1),{x:300,y:300});
 const moved=editor({[DRAFT]:JSON.stringify({marks:[route]})});moved.choose('move');moved.pointer('pointerdown',200,300);moved.pointer('pointermove',210,320);moved.pointer('pointerup',210,320);moved.flush();assert.deepEqual(moved.draft().marks[0].points,route.points.map(p=>({x:p.x+10,y:p.y+20})));
});
test('equipment pattern cleanup is one undoable action and survives draft recovery',()=>{
 const marks=[[210,559],[110,635],[195,710],[100,770]].map(([x,y],i)=>({id:'t'+i,type:'tire',x,y,color:'#111827'})).concat([{id:'a',type:'cone',x:353,y:650,color:'#b11226'},{id:'b',type:'cone',x:302,y:725,color:'#b11226'},{id:'c',type:'cone',x:410,y:733,color:'#b11226'}]);
 const f=editor({[DRAFT]:JSON.stringify({marks})});f.node('rinkTidy').onclick();f.node('rinkTidyMode').value='equipment';f.node('rinkTidyMode').onchange();f.node('rinkTidyApply').onclick();f.flush();const cleaned=f.draft().marks;assert.ok(cleaned[0].y>=589);assert.equal(cleaned[0].x,cleaned[2].x);assert.equal(cleaned[1].x,cleaned[3].x);assert.match(f.node('rinkTidyReport').textContent,/koner\/däck/);
 f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,marks);f.node('rinkRedo').onclick();f.flush();assert.deepEqual(f.draft().marks,cleaned);
 const restored=editor(Object.fromEntries(f.storage));restored.node('rinkTitle').emit('input');restored.flush();assert.deepEqual(restored.draft().marks,cleaned);
});
test('selection tools start compact, expand on demand and clear when choosing a drawing tool',()=>{
 const marks=[{id:'a',type:'player',x:100,y:200,color:'#b11226'},{id:'b',type:'player',x:300,y:300,color:'#2563eb'}],f=editor({[DRAFT]:JSON.stringify({marks})});
 f.pointer('pointerdown',100,200);f.pointer('pointerup',100,200);assert.equal(f.node('rinkSelectionPanel').getAttribute('data-expanded'),'false');f.node('rinkSelectionMore').onclick();assert.equal(f.node('rinkSelectionMore').getAttribute('aria-expanded'),'true');
 f.choose('curve');assert.equal(f.node('rinkSelectionPanel').hidden,true);assert.equal(f.node('rinkLineSummary').textContent,'Åkväg');assert.equal(f.node('rinkSvg').children.some(n=>n.attrs['data-editor-ui']==='selection'),false);
 f.choose('move');f.pointer('pointerdown',300,300);f.pointer('pointerup',300,300);assert.equal(f.node('rinkSelectionPanel').hidden,false);assert.equal(f.node('rinkSelectionPanel').getAttribute('data-expanded'),'false');assert.equal(f.node('rinkSelectionMore').textContent,'Fler val');
});
test('small finger jitter selects without moving equipment or adding an undo step',()=>{
 const mark={id:'a',type:'tire',x:120,y:300,color:'#111827'},f=editor({[DRAFT]:JSON.stringify({marks:[mark]})});f.pointer('pointerdown',120,300);f.pointer('pointermove',125,303);f.pointer('pointerup',125,303);f.node('rinkTitle').emit('input');f.flush();assert.deepEqual(f.draft().marks,[mark]);assert.equal(f.node('rinkUndo').disabled,true);
 f.pointer('pointerdown',120,300);f.pointer('pointermove',140,320);assert.equal(f.node('rinkSelectionPanel').hidden,true);f.pointer('pointerup',140,320);f.flush();assert.equal(f.draft().marks[0].x,140);assert.equal(f.node('rinkSelectionPanel').hidden,false);f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,[mark]);
});
test('zoom and pan change only the view, not saved drawing coordinates or undo history',()=>{
 const f=editor();f.choose('player');f.pointer('pointerdown',100,200);f.pointer('pointerup',100,200);f.flush();const before=f.storage.get(DRAFT);
 f.node('rinkZoomIn').onclick();assert.equal(f.node('rinkZoomLabel').textContent,'150%');f.choose('pan');f.pointer('pointerdown',200,300);f.pointer('pointermove',160,250);f.pointer('pointerup',160,250);assert.equal(f.node('rinkSvg').attrs.viewBox.split(' ')[0],'120');assert.equal(f.storage.get(DRAFT),before);
 f.node('rinkZoomReset').onclick();assert.equal(f.node('rinkSvg').attrs.viewBox,'0 0 480 860');f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks.length,0);
});

test('the NSK template is embedded below editable marks without changing their coordinates',()=>{
 const f=editor();const svg=f.node('rinkSvg'),background=svg.children[0];
 assert.equal(background.tagName,'image');assert.match(background.attrs.href,/^data:image\/png;base64,/);
 assert.equal(background.attrs['pointer-events'],'none');assert.equal(background.attrs.width,464);assert.equal(background.attrs.height,848);
 f.choose('player');f.pointer('pointerdown',240,430);f.pointer('pointerup',240,430);f.flush();
 assert.equal(f.draft().marks[0].x,240);assert.equal(f.draft().marks[0].y,430);
 assert.equal(f.node('rinkSvg').children[0].attrs['data-rink-background'],'nsk');
});

test('yellow and blue rink dividers retain their endpoints and color type through copy, undo and reload',()=>{
 for(const tool of ['divider-yellow','divider-blue']){
  const f=editor();f.choose(tool);f.pointer('pointerdown',80,180);f.pointer('pointermove',320,180);f.pointer('pointerup',320,180);f.flush();
  assert.equal(f.draft().marks[0].type,tool);assert.ok(Math.abs(f.draft().marks[0].x2-(80+436/30*2.5))<1e-9);
  const shape=f.node('rinkSvg').children.find(n=>n.attrs['data-mark']===f.draft().marks[0].id).children[0];assert.equal(shape.attrs.stroke,tool==='divider-yellow'?'#facc15':'#2563eb');assert.equal(shape.attrs['marker-end'],undefined);
  f.node('rinkDuplicate').onclick();f.flush();assert.equal(f.draft().marks.length,2);
  f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks.length,1);
  const restored=editor(Object.fromEntries(f.storage));restored.choose('move');restored.pointer('pointerdown',100,180);assert.equal(restored.node('rinkSelectedLabel').textContent,tool==='divider-yellow'?'Gul rinkavdelare markerad':'Blå rinkavdelare markerad');
  restored.pointer('pointermove',110,200);restored.pointer('pointerup',110,200);restored.flush();assert.ok(Math.abs(restored.draft().marks[0].x2-(90+436/30*2.5))<1e-9);
 }
});
test('small tires stay hollow, editable and recoverable like other symbols',()=>{
 const f=editor();f.choose('tire');f.pointer('pointerdown',140,240);f.pointer('pointerup',140,240);f.flush();
 assert.equal(f.draft().marks[0].type,'tire');
 const group=f.node('rinkSvg').children.find(n=>n.attrs['data-mark']===f.draft().marks[0].id);
 assert(group.children.some(n=>n.tagName==='circle'&&n.attrs.fill==='none'&&n.attrs.r===10));
 f.node('rinkDuplicate').onclick();f.flush();assert.equal(f.draft().marks.length,2);
 const restored=editor(Object.fromEntries(f.storage));restored.choose('move');restored.pointer('pointerdown',140,240);assert.equal(restored.node('rinkSelectedLabel').textContent,'Däck markerad');
 restored.node('rinkDelete').onclick();restored.flush();assert.equal(restored.draft().marks.length,1);
});

test('saving a drawn exercise requires an explicit name and category before writing to the archive',async()=>{
 const f=editor();f.choose('player');f.pointer('pointerdown',120,180);f.pointer('pointerup',120,180);
 await f.node('rinkSave').onclick();assert.match(f.node('rinkStatus').textContent,/namn/);assert.equal(f.node('rinkSettings').open,true);assert.equal(f.node('rinkTitle').focused,true);
 f.node('rinkTitle').value='Min övning';f.node('rinkCategory').value='';await f.node('rinkSave').onclick();assert.match(f.node('rinkStatus').textContent,/kategori/);assert.equal(f.node('rinkCategory').focused,true);assert.equal(f.storage.has(SAVED),false);
});
test('multiple exercise categories survive draft save and restore',()=>{
 const f=editor(),picker=f.node('rinkCategory');picker.options=[{value:'Skridskoåkning'},{value:'Skott och avslut'},{value:'Uppvärmning'}];Object.defineProperty(picker,'selectedOptions',{get(){return this.options.filter(o=>o.selected);}});
 picker.options[0].selected=true;picker.options[1].selected=true;picker.emit('change');f.flush();
 assert.deepEqual(f.draft().categories,['Skridskoåkning','Skott och avslut']);
 assert.equal(f.draft().category,'Skridskoåkning, Skott och avslut');
});

test('template goals can move, rotate, copy and reload; clearing does not recreate them',()=>{
 const f=editor({},true);f.choose('move');f.pointer('pointerdown',240,78);f.pointer('pointermove',310,200);f.pointer('pointerup',310,200);f.flush();
 assert.equal(f.draft().marks.length,2);assert.equal(f.draft().marks[0].x,310);
 f.node('rinkGoalRotation').value='90';f.node('rinkGoalRotation').onchange();f.node('rinkDuplicate').onclick();f.flush();
 assert.equal(f.draft().marks.length,3);assert.equal(f.draft().marks[2].angle,90);
 f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks.length,2);assert.equal(f.draft().marks[0].angle,90);
 const g=editor(Object.fromEntries(f.storage),true);g.leave();assert.equal(g.draft().marks.length,2);assert.equal(g.draft().marks[0].angle,90);
 g.node('rinkClear').onclick();g.flush();const cleared=editor(Object.fromEntries(g.storage),true);cleared.leave();assert.equal(cleared.draft().marks.length,0);
});
test('backwards skating and movement labels survive loading, copying and draft recovery',()=>{
 const f=editor({[DRAFT]:JSON.stringify({title:'Bakåt',marks:[{id:'b',type:'skate',x:240,y:430,x2:240,y2:550,color:'#b11226',motion:'backward',movementLabel:'Stopp'}]})});
 f.choose('move');f.pointer('pointerdown',240,490);f.pointer('pointerup',240,490);f.node('rinkDuplicate').onclick();f.flush();
 assert.equal(f.draft().marks[1].motion,'backward');assert.equal(f.draft().marks[1].movementLabel,'Stopp');
});

test('tidying is a single undoable action and persists as a draft',()=>{
 const original=[{id:'j',type:'curve',x:100,y:100,color:'#7c3aed',points:[{x:100,y:100},{x:120,y:102},{x:140,y:99},{x:160,y:101},{x:180,y:100}],motion:'backward'}];
 const f=editor({[DRAFT]:JSON.stringify({title:'Städa',marks:original})});f.node('rinkTidy').onclick();f.node('rinkTidyApply').onclick();f.flush();
 assert.equal(f.draft().marks[0].points.length,2);assert.equal(f.draft().marks[0].motion,'backward');
 f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,original);
 f.node('rinkRedo').onclick();f.flush();assert.equal(f.draft().marks[0].points.length,2);
 const restored=editor(Object.fromEntries(f.storage));restored.leave();assert.equal(restored.draft().marks[0].points.length,2);
});

test('2.5 metre divider length holds for every orientation and near the rink edges',()=>{
 const length=m=>Math.hypot((m.x2-m.x)/(436/30),(m.y2-m.y)/(820/60));
 for(const [start,end] of [[[240,430],[420,430]],[[240,430],[240,720]],[[240,430],[400,650]],[[450,830],[458,838]],[[30,30],[22,20]]]){
  const f=editor();f.choose('divider-yellow');f.pointer('pointerdown',...start);f.pointer('pointermove',...end);f.pointer('pointerup',...end);f.flush();const m=f.draft().marks[0];assert.ok(Math.abs(length(m)-2.5)<1e-9);assert.ok([m.x,m.x2].every(x=>x>=22&&x<=458));assert.ok([m.y,m.y2].every(y=>y>=20&&y<=840));
  f.node('rinkDuplicate').onclick();f.flush();assert.ok(Math.abs(length(f.draft().marks[1])-2.5)<1e-9);
 }
});
test('old divider lengths normalize around their midpoint on reload',()=>{
 const f=editor({[DRAFT]:JSON.stringify({marks:[{id:'d',type:'divider-blue',x:80,y:200,x2:400,y2:200,color:'#2563eb'}]})});f.node('rinkTitle').emit('input');f.flush();const m=f.draft().marks[0];assert.ok(Math.abs((m.x+m.x2)/2-240)<1e-9);assert.ok(Math.abs((m.x2-m.x)/(436/30)-2.5)<1e-9);
});
test('skating direction controls green forward and purple backward with undo and recovery',()=>{
 const f=editor();f.choose('skate');f.pointer('pointerdown',200,300);f.pointer('pointermove',200,500);f.pointer('pointerup',200,500);f.flush();assert.equal(f.draft().marks[0].color,'#111827');assert.equal(f.draft().marks[0].motion,'forward');
 f.node('rinkSelectedDirection').value='backward';f.node('rinkSelectedDirection').onchange();f.flush();assert.equal(f.draft().marks[0].color,'#7c3aed');assert.equal(f.draft().marks[0].motion,'backward');
 f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks[0].motion,'forward');f.node('rinkRedo').onclick();f.flush();
 const restored=editor(Object.fromEntries(f.storage));restored.leave();assert.equal(restored.draft().marks[0].color,'#7c3aed');
 f.node('rinkSkatingDirection').value='backward';f.choose('curve');f.pointer('pointerdown',100,100);f.pointer('pointermove',120,120);f.pointer('pointerup',150,160);f.flush();assert.equal(f.draft().marks[1].motion,'backward');assert.equal(f.draft().marks[1].color,'#7c3aed');
});

test('divider endpoint handles stretch and rotate, with undo and persistent custom length',()=>{
 const f=editor();f.choose('divider-yellow');f.pointer('pointerdown',100,200);f.pointer('pointerup',100,200);f.flush();const initial=f.draft().marks[0];
 f.choose('move');f.pointer('pointerdown',initial.x2,initial.y2);f.pointer('pointermove',220,340);f.pointer('pointerup',220,340);f.flush();const extended=f.draft().marks[0];assert.equal(extended.x,100);assert.equal(extended.y,200);assert.ok(Math.abs(extended.x2-220)<1e-8);assert.ok(Math.abs(extended.y2-340)<1e-8);assert.ok(extended.lengthMetres>2.5);
 f.node('rinkUndo').onclick();f.flush();assert.ok(Math.abs(f.draft().marks[0].lengthMetres-2.5)<1e-9);f.node('rinkRedo').onclick();f.flush();
 const restored=editor(Object.fromEntries(f.storage));restored.node('rinkTitle').emit('input');restored.flush();assert.ok(Math.abs(restored.draft().marks[0].lengthMetres-extended.lengthMetres)<1e-9);
 f.pointer('pointerdown',(extended.x+extended.x2)/2,(extended.y+extended.y2)/2);f.pointer('pointerup',(extended.x+extended.x2)/2,(extended.y+extended.y2)/2);f.node('rinkDuplicate').onclick();f.flush();assert.equal(f.draft().marks[1].lengthMetres,extended.lengthMetres);
});
test('either divider end can be dragged while the other end remains anchored',()=>{
 const f=editor();f.choose('divider-blue');f.pointer('pointerdown',100,200);f.pointer('pointerup',100,200);f.flush();const initial=f.draft().marks[0];f.choose('move');
 f.pointer('pointerdown',initial.x,initial.y);f.pointer('pointermove',70,320);f.pointer('pointerup',70,320);f.flush();const m=f.draft().marks[0];assert.ok(Math.abs(m.x-70)<1e-8);assert.ok(Math.abs(m.y-320)<1e-8);assert.ok(Math.abs(m.x2-initial.x2)<1e-8);assert.equal(m.y2,initial.y2);
});
test('numeric divider length and angle work, and cancelled handle drags restore geometry',()=>{
 const f=editor();f.choose('divider-yellow');f.pointer('pointerdown',200,300);f.pointer('pointerup',200,300);f.flush();f.node('rinkDividerLength').value='5';f.node('rinkDividerAngle').value='90';f.node('rinkDividerLength').onchange();f.flush();const before=f.draft().marks[0];assert.ok(Math.abs(before.x2-before.x)<1e-8);assert.ok(Math.abs((before.y2-before.y)/(820/60)-5)<1e-8);
 f.choose('move');f.pointer('pointerdown',before.x2,before.y2);f.pointer('pointermove',300,500);f.pointer('pointercancel',300,500);f.flush();assert.deepEqual(f.draft().marks[0],before);
});
test('tidy gives a visible result count for equipment and a clear explanation when unchanged',()=>{
 const marks=[{id:'c1',type:'cone',x:100,y:300,color:'#b11226'},{id:'t',type:'tire',x:130,y:315,color:'#b11226'},{id:'c2',type:'cone',x:220,y:300,color:'#b11226'}],f=editor({[DRAFT]:JSON.stringify({marks})});f.node('rinkTidy').onclick();f.node('rinkTidyMode').value='equipment';f.node('rinkTidyMode').onchange();f.node('rinkTidyApply').onclick();f.flush();assert.equal(f.draft().marks[1].x,160);assert.equal(f.node('rinkTidyReport').hidden,false);assert.match(f.node('rinkTidyReport').textContent,/koner\/däck jämnt fördelade/);
 f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,marks);assert.equal(f.node('rinkTidyReport').hidden,true);
 const empty=editor();empty.node('rinkTidy').onclick();empty.node('rinkTidyApply').onclick();assert.match(empty.node('rinkTidyReport').textContent,/Ingen förändring/);assert.equal(empty.node('rinkTidyReport').hidden,false);
});

test('twelve standard dividers exactly span the thirty metre rink width',()=>{
 const marks=Array.from({length:12},(_,i)=>({id:'d'+i,type:'divider-yellow',x:22+i*436/12,y:430,x2:22+(i+1)*436/12,y2:430,color:'#b11226',lengthMetres:2.5}));
 const f=editor({[DRAFT]:JSON.stringify({marks})});f.node('rinkTitle').emit('input');f.flush();const ds=f.draft().marks;
 assert.ok(Math.abs(ds[0].x-22)<1e-8);assert.ok(Math.abs(ds.at(-1).x2-458)<1e-8);
 for(let i=1;i<ds.length;i++)assert.ok(Math.abs(ds[i-1].x2-ds[i].x)<1e-8);
 assert.ok(Math.abs(ds.reduce((n,m)=>n+Math.hypot((m.x2-m.x)/(436/30),(m.y2-m.y)/(820/60)),0)-30)<1e-8);
});

test('fullscreen fits the screen, hides controls initially, and restores zoom without editing marks',()=>{
 const f=editor();f.choose('player');f.pointer('pointerdown',100,200);f.pointer('pointerup',100,200);f.flush();const before=f.storage.get(DRAFT),hostCalls=[];f.context.window.NSKShellHost={fullscreen:(_source,on)=>hostCalls.push(on)};
 f.node('rinkZoomIn').onclick();assert.equal(f.node('rinkZoomLabel').textContent,'150%');f.node('rinkFullscreen').onclick();assert.equal(f.context.document.body.classList.contains('rink-fullscreen'),true);assert.equal(f.node('rinkZoomLabel').textContent,'100%');assert.equal(f.node('rinkFullControls').hidden,false);assert.equal(f.node('rinkFullTools').getAttribute('aria-expanded'),'false');
 assert.equal(f.context.document.documentElement.style.getPropertyValue('--rink-full-width'),'1200px');assert.equal(f.context.document.documentElement.style.getPropertyValue('--rink-full-height'),'700px');
 f.node('rinkFullTools').onclick();assert.equal(f.context.document.body.classList.contains('rink-fullscreen-tools'),true);f.node('rinkFullTools').onclick();assert.equal(f.context.document.body.classList.contains('rink-fullscreen-tools'),false);
 f.context.window.innerWidth=390;f.context.window.innerHeight=844;f.windowEvent('resize');assert.equal(f.context.document.documentElement.style.getPropertyValue('--rink-full-width'),'390px');assert.equal(f.context.document.documentElement.style.getPropertyValue('--rink-full-height'),'844px');
 f.windowEvent('keydown',{key:'Escape'});assert.equal(f.context.document.body.classList.contains('rink-fullscreen'),false);assert.equal(f.node('rinkZoomLabel').textContent,'150%');assert.equal(f.node('rinkFullControls').hidden,true);assert.deepEqual(hostCalls,[true,false]);assert.equal(f.storage.get(DRAFT),before);
});

test('exercise metadata is opened explicitly and remains reachable from fullscreen',()=>{
 const f=editor();f.node('rinkFullscreen').onclick();f.node('rinkShowSettings').onclick();assert.equal(f.context.document.body.classList.contains('rink-fullscreen'),false);assert.equal(f.node('rinkSettings').hidden,false);assert.equal(f.node('rinkSettings').open,true);f.node('rinkCloseSettings').onclick();assert.equal(f.node('rinkSettings').hidden,true);
});
test('backward routes retain their color and line pattern without repeated direction captions',()=>{
 const f=editor({[DRAFT]:JSON.stringify({marks:[{id:'b',type:'skate',x:100,y:200,x2:200,y2:300,color:'#7c3aed',motion:'backward'}]})});
 const group=f.node('rinkSvg').children.find(n=>n.attrs['data-mark']==='b');assert.equal(group.children[0].attrs.stroke,'#7c3aed');assert.equal(group.children[0].attrs['stroke-dasharray'],undefined);assert.match(group.children[0].attrs.d,/ Q /);assert.equal(group.children.filter(n=>n.tagName==='text').length,0);
});

test('interpreted pass-and-round route keeps exact geometry through undo and recovery',()=>{
 const tire={id:'t',type:'tire',x:240,y:300,color:'#111827'},arc=Array.from({length:21},(_,i)=>{const a=Math.PI+i/20*Math.PI,r=50+Math.sin(i*1.7)*4;return {x:240+r*Math.cos(a),y:300+r*Math.sin(a)};}),points=[{x:80,y:600},{x:90,y:540},{x:100,y:480},{x:160,y:380},...arc,{x:320,y:380},{x:350,y:450},{x:380,y:500}],marks=[{id:'r',type:'curve',x:80,y:600,points,color:'#15803d',motion:'forward'},tire,{id:'pass',type:'pass',x:100,y:480,x2:40,y2:480,color:'#2563eb'}],f=editor({[DRAFT]:JSON.stringify({marks})});
 f.node('rinkTitle').emit('input');f.flush();const before=f.draft().marks;f.node('rinkTidy').onclick();f.node('rinkTidyApply').onclick();f.flush();const route=f.draft().marks[0];assert.equal(route.routeStyle,'planned');assert.ok(route.points.some(p=>p.x===100&&p.y===480));
 const path=f.node('rinkSvg').children.find(n=>n.attrs['data-mark']==='r').children[0];assert.doesNotMatch(path.attrs.d,/ Q /);f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,before);f.node('rinkRedo').onclick();f.flush();
 const restored=editor(Object.fromEntries(f.storage));restored.node('rinkTitle').emit('input');restored.flush();assert.equal(restored.draft().marks[0].routeStyle,'planned');assert.deepEqual(restored.draft().marks[0].points,route.points);
});

test('shot ending belongs to route, aims at goal and survives reload without a separate arrow',()=>{
 const marks=[{id:'r',type:'skate',x:100,y:200,x2:300,y2:200,color:'#111827'},{id:'g',type:'goal',x:350,y:90,angle:90,color:'#b11226'}],f=editor({[DRAFT]:JSON.stringify({marks})});
 f.pointer('pointerdown',180,210);f.pointer('pointerup',180,210);f.node('rinkAddShot').onclick();f.flush();let route=f.draft().marks[0];assert.equal(f.draft().marks.length,2);assert.equal(route.x2,300);assert.equal(route.shotEnd.goalId,'g');assert.equal(route.shotEnd.x,350);
 const group=f.node('rinkSvg').children.find(n=>n.attrs['data-mark']==='r');assert.equal(group.children[0].attrs['marker-end'],'');assert.equal(group.children.filter(n=>n.attrs['data-shot-ending']==='true').length,2);
 f.node('rinkChooseTarget').onclick();f.pointer('pointerdown',400,300);f.pointer('pointerup',400,300);f.flush();route=f.draft().marks[0];assert.equal(route.x2,300);assert.equal(route.shotEnd.x,400);assert.equal(route.shotEnd.y,300);
 const restored=editor(Object.fromEntries(f.storage));restored.leave();assert.deepEqual(restored.draft().marks[0].shotEnd,route.shotEnd);
 f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks[0].shotEnd.goalId,'g');f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks[0].shotEnd,undefined);
 f.pointer('pointerdown',230,210);f.pointer('pointerup',230,210);f.node('rinkAddPass').onclick();f.pointer('pointerdown',60,500);f.pointer('pointerup',60,500);f.flush();const pass=f.draft().marks.at(-1);assert.equal(pass.type,'pass');assert.equal(pass.x,230);assert.equal(pass.y,200);assert.equal(pass.x2,60);assert.equal(pass.y2,500);
});

test('direction changes start at a touched route point, preserve the shot ending and survive tidy and recovery',()=>{
 const route={id:'r',type:'skate',x:100,y:300,x2:400,y2:300,color:'#111827',motion:'forward',shotEnd:{x:240,y:78}},f=editor({[DRAFT]:JSON.stringify({marks:[route]})});
 f.pointer('pointerdown',220,310);f.pointer('pointerup',220,310);f.node('rinkSelectedDirection').value='backward';f.node('rinkSelectedDirection').onchange();f.flush();
 let ms=f.draft().marks;assert.equal(ms.length,2);assert.equal(ms[0].motion,'forward');assert.equal(ms[1].motion,'backward');assert.deepEqual(ms[0].points.at(-1),{x:220,y:300});assert.deepEqual(ms[1].points[0],{x:220,y:300});assert.equal(ms[0].shotEnd,undefined);assert.deepEqual(ms[1].shotEnd,route.shotEnd);
 const before=structuredClone(ms);f.node('rinkTidy').onclick();f.node('rinkTidyApply').onclick();f.flush();assert.deepEqual(f.draft().marks,before);
 const restored=editor(Object.fromEntries(f.storage));restored.leave();assert.deepEqual(restored.draft().marks,before);
 f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks.length,1);assert.equal(f.draft().marks[0].type,'skate');
});

test('new building blocks find separate visible spaces and placement remains undoable',()=>{
 const f=editor();f.node('rinkSlalom').onclick();f.flush();const first=f.draft().marks;f.node('rinkTriangle').onclick();f.flush();const all=f.draft().marks,second=all.slice(first.length);
 assert.ok(second.length===3);assert.deepEqual(all.slice(0,first.length),first);
 const box=items=>({left:Math.min(...items.map(m=>m.x))-22,right:Math.max(...items.map(m=>m.x))+22,top:Math.min(...items.map(m=>m.y))-22,bottom:Math.max(...items.map(m=>m.y))+22});
 const a=box(first),b=box(second);assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top);assert.ok(b.left>=0&&b.right<=480&&b.top>=0&&b.bottom<=860);
 f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,first);
});

test('group rotation preserves physical distances and survives edits, undo and recovery',()=>{
 for(const button of ['rinkSlalom','rinkTriangle','rinkPlayers']){
  const f=editor();f.node(button).onclick();f.flush();const before=f.draft().marks;
  f.node('rinkPatternAngle').value='90';f.node('rinkPatternAngle').onchange();f.flush();const turned=f.draft().marks;assert.ok(turned.every(m=>m.patternAngle===90));assert.deepEqual(turned.map(m=>m.id),before.map(m=>m.id));
  const d=(a,b)=>Math.hypot((a.x-b.x)/(436/30),(a.y-b.y)/(820/60));for(let i=1;i<turned.length;i++)assert.ok(Math.abs(d(turned[i],turned[0])-d(before[i],before[0]))<1e-6);
  f.node('rinkPatternSpacing').value='3';f.node('rinkPatternSpacing').onchange();f.flush();assert.ok(f.draft().marks.every(m=>m.patternAngle===90));
  const restored=editor(Object.fromEntries(f.storage));restored.node('rinkTitle').emit('input');restored.flush();assert.deepEqual(restored.draft().marks,f.draft().marks);
  f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,turned);f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,before);
 }
});
test('legacy groups default to zero rotation and malformed rotation degrades safely',()=>{
 const f=editor();f.node('rinkPlayers').onclick();f.flush();const original=f.draft().marks;
 const legacy=original.map(({patternAngle,...m})=>m);const r=editor({[DRAFT]:JSON.stringify({marks:legacy})});r.node('rinkTitle').emit('input');r.flush();assert.ok(r.draft().marks.every(m=>m.patternId&&m.patternAngle===0));
 const bad=editor({[DRAFT]:JSON.stringify({marks:original.map(m=>({...m,patternAngle:30}))})});bad.node('rinkTitle').emit('input');bad.flush();assert.ok(bad.draft().marks.every(m=>!m.patternId));
});

test('rotating an odd slalom preserves its center away from the boards',()=>{
 const f=editor();f.node('rinkSlalom').onclick();f.node('rinkPatternCount').value='5';f.node('rinkPatternCount').onchange();f.flush();const mean=items=>({x:items.reduce((s,m)=>s+m.x,0)/items.length,y:items.reduce((s,m)=>s+m.y,0)/items.length}),before=mean(f.draft().marks);
 for(const angle of ['90','180','270','0']){f.node('rinkPatternAngle').value=angle;f.node('rinkPatternAngle').onchange();f.flush();const after=mean(f.draft().marks);assert.ok(Math.hypot(after.x-before.x,after.y-before.y)<1e-6);}
});

test('tidy improves dense open tire roundings and restores the exact original with undo',()=>{
 for(const radius of [30,40,60]){const points=Array.from({length:45},(_,i)=>{const a=Math.PI+i/44*Math.PI,r=radius+Math.sin(i*2.1)*5;return {x:240+r*Math.cos(a),y:300+r*Math.sin(a)}}),marks=[{id:'r',type:'curve',x:points[0].x,y:points[0].y,points,color:'#111827'},{id:'t',type:'tire',x:240,y:300,color:'#111827'}],f=editor({[DRAFT]:JSON.stringify({marks})});f.node('rinkTitle').emit('input');f.flush();const before=f.draft().marks;f.node('rinkTidy').onclick();f.node('rinkTidyApply').onclick();f.flush();const after=f.draft().marks[0];assert.equal(after.routeStyle,'planned');assert.notDeepEqual(after.points,before[0].points);assert.deepEqual(after.points[0],before[0].points[0]);assert.deepEqual(after.points.at(-1),before[0].points.at(-1));assert.ok(after.points.every(p=>p.y<=300.001));assert.ok(after.points.every(p=>Math.hypot(p.x-240,p.y-300)>16));f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,before);}
});

test('player queues follow the boards through a corner with stable spacing and reversible movement',()=>{
 const f=editor();f.node('rinkPlayers').onclick();f.flush();const before=f.draft().marks,first=before[0];assert.ok(before.every(m=>m.patternBoard));
 f.pointer('pointerdown',first.x,first.y);f.pointer('pointermove',90,90);f.pointer('pointerup',90,90);f.flush();const corner=f.draft().marks;assert.ok(new Set(corner.map(m=>Math.round(m.x))).size>2);assert.ok(new Set(corner.map(m=>Math.round(m.y))).size>2);
 for(let i=1;i<corner.length;i++){const a=corner[i-1],b=corner[i],d=Math.hypot((a.x-b.x)/(436/30),(a.y-b.y)/(820/60));assert.ok(d>2.4&&d<=2.51);}
 assert.deepEqual(corner.map(m=>m.number),['1','2','3','4','5']);const restored=editor(Object.fromEntries(f.storage));restored.leave();assert.deepEqual(restored.draft().marks,corner);f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,before);
 f.pointer('pointerdown',first.x,first.y);f.pointer('pointerup',first.x,first.y);f.node('rinkPatternBoard').value='free';f.node('rinkPatternBoard').onchange();f.flush();const straight=f.draft().marks;assert.ok(straight.every(m=>!m.patternBoard));assert.equal(new Set(straight.map(m=>m.x)).size,1);
});
test('slalom width handles stretch and tighten across either orientation in one undoable drag',()=>{
 for(const angle of [0,90]){const f=editor();f.node('rinkSlalom').onclick();if(angle){f.node('rinkPatternAngle').value=String(angle);f.node('rinkPatternAngle').onchange();}f.flush();const before=f.draft().marks,center={x:before.reduce((s,m)=>s+m.x,0)/4,y:before.reduce((s,m)=>s+m.y,0)/4},ux=angle?0:436/30,uy=angle?820/60:0;
 f.pointer('pointerdown',center.x+3*ux,center.y+3*uy);f.pointer('pointermove',center.x+6*ux,center.y+6*uy);f.pointer('pointerup',center.x+6*ux,center.y+6*uy);f.flush();const wide=f.draft().marks;assert.ok(wide.every(m=>m.x2===undefined&&m.y2===undefined));const reloaded=editor(Object.fromEntries(f.storage));reloaded.leave();assert.deepEqual(reloaded.draft().marks,wide);assert.ok(wide.every(m=>Math.abs(m.patternWidth-12)<1e-6));assert.ok(wide.every(m=>m.patternSpacing===4&&m.patternCount===4));f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,before);
 f.pointer('pointerdown',before[0].x,before[0].y);f.pointer('pointerup',before[0].x,before[0].y);f.pointer('pointerdown',center.x+3*ux,center.y+3*uy);f.pointer('pointermove',center.x+1*ux,center.y+1*uy);f.pointer('pointerup',center.x+1*ux,center.y+1*uy);f.flush();assert.ok(f.draft().marks.every(m=>Math.abs(m.patternWidth-2)<1e-6));
 }
});

test('width resizing begins from the grabbed handle without a jump when the touch is off-center',()=>{
 const f=editor();f.node('rinkSlalom').onclick();f.flush();const before=f.draft().marks,cx=before.reduce((s,m)=>s+m.x,0)/4,cy=before.reduce((s,m)=>s+m.y,0)/4,handle=cx+3*(436/30);f.pointer('pointerdown',handle+8,cy);f.pointer('pointermove',handle+8-20,cy);f.pointer('pointerup',handle+8-20,cy);f.flush();assert.ok(f.draft().marks.every(m=>m.patternWidth<6&&m.patternWidth>3));
});

test('successive player groups automatically use red, white, black and green without losing white on reload',()=>{
 const f=editor();for(const color of ['#b11226','#ffffff','#111827','#16a34a']){f.node('rinkPlayers').onclick();f.flush();assert.ok(f.draft().marks.slice(-5).every(m=>m.color===color));}
 const white=f.draft().marks[5],drawn=f.node('rinkSvg').children.find(n=>n.attrs['data-mark']===white.id);assert.equal(drawn.children[0].attrs.stroke,'#111827');assert.equal(drawn.children[1].attrs.fill,'#111827');const r=editor(Object.fromEntries(f.storage));r.leave();assert.deepEqual(r.draft().marks,f.draft().marks);
});
test('divider extensions join exactly, rotations retain length, and dragging ends snaps to another divider',()=>{
 const initial={id:'d',type:'divider-yellow',x:100,y:300,x2:100+(436/30)*2.5,y2:300,lengthMetres:2.5,color:'#b11226'},f=editor({[DRAFT]:JSON.stringify({marks:[initial]})});f.pointer('pointerdown',115,300);f.pointer('pointerup',115,300);f.node('rinkExtendDivider').onclick();f.flush();const joined=f.draft().marks;assert.equal(joined.length,2);assert.equal(joined[1].x,joined[0].x2);assert.equal(joined[1].y,joined[0].y2);f.node('rinkDivider90').onclick();f.flush();const rotated=f.draft().marks[1];assert.ok(Math.abs(rotated.x-rotated.x2)<1e-6);assert.ok(Math.abs(Math.hypot((rotated.x2-rotated.x)/(436/30),(rotated.y2-rotated.y)/(820/60))-2.5)<1e-6);f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,joined);
 const g=editor({[DRAFT]:JSON.stringify({marks:[initial,{...initial,id:'second',x:210,x2:246.33333333333334}]})});g.pointer('pointerdown',228,300);g.pointer('pointermove',162,300);g.pointer('pointerup',162,300);g.flush();const snapped=g.draft().marks;assert.ok(Math.abs(snapped[1].x-snapped[0].x2)<1e-6);
});
test('goal quick turns compose to a full turn, while 360 keeps orientation and undo history',()=>{
 const f=editor({[DRAFT]:JSON.stringify({marks:[{id:'g',type:'goal',x:240,y:78,angle:0,color:'#b11226'}]})});f.pointer('pointerdown',240,78);f.pointer('pointerup',240,78);f.node('rinkGoal90').onclick();f.flush();assert.equal(f.draft().marks[0].angle,90);f.node('rinkGoal180').onclick();f.flush();assert.equal(f.draft().marks[0].angle,270);f.node('rinkGoal360').onclick();f.flush();assert.equal(f.draft().marks[0].angle,270);f.node('rinkUndo').onclick();f.flush();assert.equal(f.draft().marks[0].angle,90);
});
test('playback reveals route and shot in sequence without modifying the drawing or undo history',()=>{
 const marks=[{id:'r',type:'curve',x:100,y:300,points:[{x:100,y:300},{x:150,y:250},{x:200,y:300}],shotEnd:{x:240,y:78},color:'#111827'}],f=editor({[DRAFT]:JSON.stringify({marks})});f.node('rinkTitle').emit('input');f.flush();const before=f.draft();f.node('rinkPlay').onclick();const playback=f.node('rinkSvg').children.find(n=>n.attrs['data-editor-ui']==='playback');assert.ok(playback);const groups=playback.children.filter(n=>n.tagName==='g');assert.equal(groups.length,2);assert.match(groups[0].children[0].attrs.mask,/play-mask/);const animation=playback.children.filter(n=>n.tagName==='mask')[1].children[0].children.find(n=>n.tagName==='animate');assert.ok(parseFloat(animation.attrs.begin)>0);assert.equal(f.node('rinkPlay').textContent,'■ Stoppa');assert.deepEqual(f.draft(),before);f.node('rinkPlay').onclick();assert.ok(!f.node('rinkSvg').children.some(n=>n.attrs['data-editor-ui']==='playback'));assert.deepEqual(f.draft(),before);assert.equal(f.node('rinkUndo').disabled,true);
});

test('goals snap their opening to either goal line with inward orientation and exact undo',()=>{
 for(const [y,expectedY,angle] of [[83,78,0],[779,786,180]]){const initial={id:'g',type:'goal',x:240,y:430,angle:90,color:'#b11226'},f=editor({[DRAFT]:JSON.stringify({marks:[initial]})});f.pointer('pointerdown',240,430);f.pointer('pointermove',200,y);f.pointer('pointerup',200,y);f.flush();assert.equal(f.draft().marks[0].y,expectedY);assert.equal(f.draft().marks[0].angle,angle);f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,[initial]);}
});
test('goals face into the rink when dropped at side boards, end boards or a rounded corner',()=>{
 for(const [x,y,angle] of [[25,430,270],[455,430,90],[240,25,0],[240,835,180],[35,35,null]]){const f=editor({[DRAFT]:JSON.stringify({marks:[{id:'g',type:'goal',x:240,y:430,angle:180,color:'#b11226'}]})});f.pointer('pointerdown',240,430);f.pointer('pointermove',x,y);f.pointer('pointerup',x,y);f.flush();const goal=f.draft().marks[0];if(angle!==null)assert.equal(goal.angle,angle);else assert.ok(goal.angle>270&&goal.angle<360);assert.ok(goal.x>=22&&goal.x<=458&&goal.y>=20&&goal.y<=840);const radians=goal.angle*Math.PI/180;assert.ok(-Math.sin(radians)*(240-goal.x)+Math.cos(radians)*(430-goal.y)>0);const r=editor(Object.fromEntries(f.storage));r.leave();assert.deepEqual(r.draft().marks,f.draft().marks);}
});
test('tight player queues sit next to the boards and can switch to a free diagonal formation',()=>{
 const f=editor();f.node('rinkPlayers').onclick();f.flush();const board=f.draft().marks;assert.ok(board.every(m=>m.x<40||m.x>440));f.node('rinkPatternBoard').value='free';f.node('rinkPatternAngle').value='45';f.node('rinkPatternBoard').onchange();f.flush();const diagonal=f.draft().marks;assert.ok(diagonal.every(m=>!m.patternBoard&&m.patternAngle===45));assert.ok(Math.abs(diagonal[1].x-diagonal[0].x)>15);assert.ok(Math.abs(diagonal[1].y-diagonal[0].y)>15);f.pointer('pointerdown',diagonal[0].x,diagonal[0].y);f.pointer('pointermove',200,430);f.pointer('pointerup',200,430);f.flush();assert.ok(f.draft().marks.every(m=>m.x>80&&m.x<400));
});

const previewMarks=()=>[{id:'preview-route',type:'curve',x:100,y:100,color:'#111827',points:[{x:100,y:100},{x:120,y:102},{x:140,y:99},{x:160,y:101},{x:180,y:100}],motion:'forward'}];
test('tidy previews ghost original and clear proposal without changing stored draft or history',()=>{
 const marks=previewMarks(),f=editor({[DRAFT]:JSON.stringify({marks})});
 f.node('rinkTidy').onclick();f.flush();assert.deepEqual(f.draft().marks,marks);assert.equal(f.node('rinkTidyPreview').hidden,false);
 const svg=f.node('rinkSvg');assert.ok(svg.children.some(n=>n.attrs['data-editor-ui']==='tidy-original'&&n.attrs.opacity===.22));assert.ok(svg.children.some(n=>n.attrs['data-editor-ui']==='tidy-preview'));
 f.node('rinkTidyCancel').onclick();f.flush();assert.equal(f.node('rinkTidyPreview').hidden,true);assert.deepEqual(f.draft().marks,marks);assert.ok(!svg.children.some(n=>n.attrs['data-editor-ui']==='tidy-preview'));
 f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,marks,'discard must not add undo entries');
});
test('preview blocks accidental drawing and applies exactly once with an undoable result',()=>{
 const marks=previewMarks(),f=editor({[DRAFT]:JSON.stringify({marks})});f.choose('cone');f.node('rinkTidy').onclick();
 f.pointer('pointerdown',200,300);f.pointer('pointerup',200,300);f.flush();assert.deepEqual(f.draft().marks,marks);
 f.node('rinkTidyApply').onclick();f.flush();const result=f.draft().marks;assert.equal(result[0].points.length,2);assert.equal(f.node('rinkTidyPreview').hidden,true);
 f.node('rinkTidyApply').onclick();f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,marks);
 f.node('rinkRedo').onclick();f.flush();assert.deepEqual(f.draft().marks,result);
});
test('Escape dismisses preview before fullscreen and leaving saves only the original',()=>{
 const marks=previewMarks(),f=editor({[DRAFT]:JSON.stringify({marks})});f.node('rinkFullscreen').onclick();f.node('rinkTidy').onclick();
 f.windowEvent('keydown',{key:'Escape'});assert.equal(f.node('rinkTidyPreview').hidden,true);assert.equal(f.context.document.body.classList.contains('rink-fullscreen'),true);
 f.node('rinkTidy').onclick();f.leave();assert.deepEqual(f.draft().marks,marks);assert.equal(f.node('rinkTidyPreview').hidden,true);
});
test('two-finger inspection zoom works during preview without accepting or editing the proposal',()=>{
 const marks=previewMarks(),f=editor({[DRAFT]:JSON.stringify({marks})});viewTransform(f);f.node('rinkTidy').onclick();
 f.pointer('pointerdown',100,200);f.pointer('pointerdown',200,200,{pointerId:2,isPrimary:false});f.pointer('pointermove',300,200,{pointerId:2,isPrimary:false});
 f.pointer('pointerup',300,200,{pointerId:2,isPrimary:false});f.pointer('pointerup',100,200);f.flush();
 assert.equal(f.node('rinkTidyPreview').hidden,false);assert.deepEqual(f.draft().marks,marks);assert.equal(Number(f.node('rinkSvg').attrs.viewBox.split(' ')[2]),240);
});

test('tidying a selected route leaves all other routes, passes, players and equipment exact',()=>{
 const first=previewMarks()[0],second={...previewMarks()[0],id:'second',y:250,points:previewMarks()[0].points.map(p=>({x:p.x,y:p.y+150}))},equipment=[{id:'cone1',type:'cone',x:100,y:500,color:'#b11226'},{id:'cone2',type:'cone',x:130,y:515,color:'#b11226'},{id:'cone3',type:'cone',x:220,y:500,color:'#b11226'}],marks=[first,second,...equipment],f=editor({[DRAFT]:JSON.stringify({marks})});
 f.choose('move');f.pointer('pointerdown',140,100);f.pointer('pointerup',140,100);f.node('rinkTidy').onclick();
 assert.equal(f.node('rinkTidyScope').value,'selected');assert.equal(f.node('rinkTidyMode').disabled,true);
 f.node('rinkTidyApply').onclick();f.flush();const result=f.draft().marks;assert.equal(result[0].points.length,2);assert.deepEqual(result.slice(1),marks.slice(1));
 f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,marks);
});
test('whole drawing line-only mode preserves all equipment and equipment mode is explicitly selected',()=>{
 const marks=[...previewMarks(),{id:'a',type:'cone',x:100,y:500,color:'#b11226'},{id:'b',type:'tire',x:130,y:515,color:'#111827'},{id:'c',type:'cone',x:220,y:500,color:'#b11226'},{id:'p1',type:'player',x:300,y:100,color:'#b11226'},{id:'p2',type:'player',x:350,y:110,color:'#b11226'}],f=editor({[DRAFT]:JSON.stringify({marks})});
 f.node('rinkTidy').onclick();assert.equal(f.node('rinkTidyScope').value,'all');assert.equal(f.node('rinkTidySelectedOption').disabled,true);assert.equal(f.node('rinkTidyMode').value,'lines');f.node('rinkTidyApply').onclick();f.flush();assert.equal(f.draft().marks[0].points.length,2);assert.deepEqual(f.draft().marks.slice(1),marks.slice(1));
 f.node('rinkUndo').onclick();f.flush();f.node('rinkTidy').onclick();f.node('rinkTidyMode').value='equipment';f.node('rinkTidyMode').onchange();assert.deepEqual(f.draft().marks,marks,'changing options must not commit');f.node('rinkTidyApply').onclick();f.flush();const result=f.draft().marks;assert.equal(result[2].x,160);assert.deepEqual(result.slice(4),marks.slice(4));
});
test('equipment-only drawing can switch from unchanged line preview to an equipment proposal',()=>{
 const marks=[{id:'a',type:'cone',x:100,y:300,color:'#b11226'},{id:'b',type:'tire',x:130,y:315,color:'#111827'},{id:'c',type:'cone',x:220,y:300,color:'#b11226'}],f=editor({[DRAFT]:JSON.stringify({marks})});f.node('rinkTidy').onclick();assert.equal(f.node('rinkTidyApply').disabled,true);assert.equal(f.node('rinkTidyPreview').hidden,false);
 f.node('rinkTidyMode').value='equipment';f.node('rinkTidyMode').onchange();assert.equal(f.node('rinkTidyApply').disabled,false);f.node('rinkTidyCancel').onclick();f.flush();assert.deepEqual(f.draft().marks,marks);
});
test('changing preview scope from selected to all recomputes without storing intermediate choices',()=>{
 const first=previewMarks()[0],second={...previewMarks()[0],id:'second',y:250,points:previewMarks()[0].points.map(p=>({x:p.x,y:p.y+150}))},marks=[first,second],f=editor({[DRAFT]:JSON.stringify({marks})});f.choose('move');f.pointer('pointerdown',140,100);f.pointer('pointerup',140,100);f.node('rinkTidy').onclick();f.node('rinkTidyScope').value='all';f.node('rinkTidyScope').onchange();assert.equal(f.node('rinkTidyMode').disabled,false);f.flush();assert.deepEqual(f.draft().marks,marks);
 f.node('rinkTidyApply').onclick();f.flush();assert.ok(f.draft().marks.every(m=>m.points.length===2));
});

test('turn-size preview is recalculated from original and stored only after acceptance',async()=>{
 const {threeTireRoute}=await import('./fixtures/three-tire-route.mjs'),marks=threeTireRoute(),radii=[];
 for(const value of ['75','100','125']){
  const f=editor({[DRAFT]:JSON.stringify({marks})});f.node('rinkTidy').onclick();assert.equal(f.node('rinkTidyRadius').disabled,false);f.node('rinkTidyRadius').value=value;f.node('rinkTidyRadius').oninput();f.flush();assert.deepEqual(f.draft().marks,marks);
  assert.equal(f.node('rinkTidyRadiusValue').textContent,value==='100'?'Normal':value==='75'?'Tätare':'Större');f.node('rinkTidyApply').onclick();f.flush();const result=f.draft().marks;assert.deepEqual(result.slice(1),marks.slice(1));assert.deepEqual(result[0].points[0],marks[0].points[0]);assert.deepEqual(result[0].points.at(-1),marks[0].points.at(-1));
  radii.push(Math.min(...result[0].points.map(p=>Math.hypot(p.x-marks[1].x,p.y-marks[1].y))));f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,marks);
 }
 assert.ok(radii[0]<radii[1]&&radii[1]<radii[2]);
});
test('limited turn-size preview explains constraints and can be discarded',async()=>{
 const {tightTireSlalom}=await import('./fixtures/tight-tire-slalom.mjs'),marks=tightTireSlalom(),f=editor({[DRAFT]:JSON.stringify({marks})});f.node('rinkTidy').onclick();f.node('rinkTidyRadius').value='150';f.node('rinkTidyRadius').oninput();assert.match(f.node('rinkTidyHint').textContent,/begränsas/);f.node('rinkTidyCancel').onclick();f.flush();assert.deepEqual(f.draft().marks,marks);
});
test('turn size is unavailable for a straight stroke with no equipment roundings',()=>{
 const f=editor({[DRAFT]:JSON.stringify({marks:previewMarks()})});f.node('rinkTidy').onclick();assert.equal(f.node('rinkTidyRadius').disabled,true);assert.equal(f.node('rinkTidyRadiusValue').textContent,'Normal');
});

test('placing asymmetric tires and drawing a sloppy stroke through pointer input yields a visible tidy result',async()=>{
 const {asymmetricSlalom}=await import('./fixtures/asymmetric-slalom.mjs'),[r,...tires]=asymmetricSlalom(),f=editor();
 for(const tire of tires){f.choose('tire');f.pointer('pointerdown',tire.x,tire.y);f.pointer('pointerup',tire.x,tire.y);}
 f.choose('curve');f.pointer('pointerdown',r.points[0].x,r.points[0].y);for(const p of r.points.slice(1,-1))f.pointer('pointermove',p.x,p.y);f.pointer('pointerup',r.points.at(-1).x,r.points.at(-1).y);f.flush();const before=f.draft().marks,route=before.find(m=>m.type==='curve');
 f.node('rinkTidy').onclick();assert.equal(f.node('rinkTidyApply').disabled,false);assert.equal(f.node('rinkTidyScope').value,'selected');f.flush();assert.deepEqual(f.draft().marks,before);
 f.node('rinkTidyApply').onclick();f.flush();const after=f.draft().marks,fit=after.find(m=>m.id===route.id);assert.equal(fit.routeStyle,'planned');assert.deepEqual(after.filter(m=>m.type==='tire'),before.filter(m=>m.type==='tire'));
 const radii=tires.map(t=>{const radius=Math.min(...fit.points.map(p=>Math.hypot(p.x-t.x,p.y-t.y)));assert.ok(fit.points.filter(p=>Math.abs(Math.hypot(p.x-t.x,p.y-t.y)-radius)<1e-6).length>=8);return radius;});assert.ok(Math.max(...radii)-Math.min(...radii)<1e-6);
 assert.deepEqual(fit.points[0],route.points[0]);assert.deepEqual(fit.points.at(-1),route.points.at(-1));assert.notDeepEqual(fit.points,route.points);
 f.node('rinkUndo').onclick();f.flush();assert.deepEqual(f.draft().marks,before);f.node('rinkRedo').onclick();f.flush();assert.deepEqual(f.draft().marks,after);
});

test('restoring point symbols removes stray line endpoints from earlier saves',()=>{
 const tire={id:'legacy-tire',type:'tire',x:200,y:300,x2:240,y2:350,color:'#111827'};
 const f=editor({[DRAFT]:JSON.stringify({goalsVersion:1,marks:[tire]})});
 f.node('rinkTitle').emit('input');f.leave();
 assert.equal(f.draft().marks.length,1);
 assert.equal(f.draft().marks[0].x2,undefined);
 assert.equal(f.draft().marks[0].y2,undefined);
 assert.equal(f.draft().marks[0].x,200);
});

test('reshaping a selected route is one undoable edit and cancelling a second drag changes nothing',()=>{
 const curve={id:'path',type:'curve',x:100,y:120,color:'#111827',points:[{x:100,y:120},{x:130,y:190},{x:170,y:240},{x:210,y:280},{x:225,y:330}],shotEnd:{x:230,y:400,goalId:'net'}};
 const net={id:'net',type:'goal',x:230,y:400,color:'#b11226',angle:0};
 const e=editor({[DRAFT]:JSON.stringify({title:'Prov',goalsVersion:1,category:'Passningar',marks:[curve,net]})});
 e.pointer('pointerdown',170,240);e.pointer('pointerup',170,240);
 assert.equal(e.node('rinkShapeRoute').hidden,false);
 e.node('rinkShapeRoute').onclick();
 assert.equal(e.node('rinkShapeRoute').getAttribute('aria-pressed'),'true');
 e.pointer('pointerdown',170,240);e.pointer('pointermove',198,228);e.pointer('pointerup',198,228);e.flush();
 const edited=e.draft().marks;
 assert.deepEqual(edited[0].points[2],{x:198,y:228});
 assert.deepEqual(edited[0].points[0],curve.points[0]);assert.deepEqual(edited[0].points.at(-1),curve.points.at(-1));
 assert.deepEqual(edited[0].shotEnd,curve.shotEnd);assert.deepEqual(edited[1],net);
 e.pointer('pointerdown',225,330);e.pointer('pointermove',245,349);e.pointer('pointercancel',245,349);e.flush();
 assert.deepEqual(e.draft().marks,edited);
 e.node('rinkUndo').onclick();e.flush();
 assert.deepEqual(e.draft().marks[0].points,curve.points);assert.deepEqual(e.draft().marks[0].shotEnd,curve.shotEnd);
});
