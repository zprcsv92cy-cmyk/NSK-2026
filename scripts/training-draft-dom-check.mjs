import fs from 'node:fs';
import assert from 'node:assert/strict';
const {JSDOM,VirtualConsole}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
const get=f=>fs.readFileSync(f,'utf8');
const lib=get('nsk-training-draft.js'), training=get('training-groups.js'),html=get('traningsgrupper/index.html');
const tick=(ms=25)=>new Promise(r=>setTimeout(r,ms));
const date='2026-12-10', defaultModel={selected:[],selectedCoaches:[],allocation:[],goalies:[],goalieCount:0,shirtColorCount:3,hall:''};
let server={...defaultModel,revision:1},writes=0,readCount=0,mode='ok';
const v=new VirtualConsole(),errors=[];v.on('jsdomError',e=>errors.push(e.message));
async function boot(storage={},who='1', day=date){
 const dom=new JSDOM(html,{url:'https://test.invalid/traningsgrupper/?date='+day,runScripts:'outside-only',virtualConsole:v});
 const w=dom.window,d=w.document;const by=id=>d.getElementById(id);
 let online=true,session=who;
 for(const [key,value] of Object.entries(storage))w.sessionStorage.setItem(key,value);
 Object.defineProperty(w.navigator,'onLine',{get:()=>online});
 w.structuredClone=structuredClone;
 w.confirm=()=>true;
 w.Auth={init:async()=>({user:{id:who}}),getToken:()=>session,activeTeam:()=>session?'Testlag':null};
 const snapshot=row=>Object.fromEntries(Object.keys(defaultModel).map(k=>[k,structuredClone((row||defaultModel)[k])]));
 w.SharedTraining={
  listPlayers:async()=>[{id:1,full_name:'Spelare A'},{id:2,full_name:'Spelare B'}], listCoaches:async()=>[], listEquipment:async()=>[], listLeaders:async()=>[],
  calendarTrainings:async()=>[],upcomingDates:()=>[],calendarHall:async()=>'',snapshotSession:async row=>snapshot(row),
  get:async()=>{readCount++;return {session:structuredClone(server)};},
  mergeDraft:async(base,wanted,current)=>({...current,shirtColorCount:wanted.shirtColorCount,allocation:wanted.allocation}),
  save:async (d,next)=>{
   assert.equal(d,day);writes++;
   assert.equal(next.revision,server?.revision??0);
   await tick();
   if(mode==='drop')throw Error('offline');
   server={...snapshot(next),revision:next.revision+1};
   if(mode==='lost-receipt')throw Error('timeout');
   return {session:snapshot(server),revision:server.revision};
  }
 };
 w.eval(lib);w.eval(training);
 await tick(40);
 return {w,d,by,setOnline:x=>{online=x;},logout:()=>{session='';w.dispatchEvent(new w.Event('nsk:session-changed'));},
  button:(text)=>[...d.querySelectorAll('#trainingSaveRecovery button')].find(e=>e.textContent===text),
  edit:(id,value)=>{const a=by(id);a.value=value;a.dispatchEvent(new w.Event('change'));},
  state:()=>by('trainingStatus').dataset.state,
  store:()=>Object.fromEntries(Object.entries(w.sessionStorage)),close:()=>w.close()};
}
let a=await boot();
a.setOnline(false);a.edit('trainingShirtColorCount','5');
assert.equal(a.state(),'unsaved');assert.equal(writes,0);assert.match(a.by('trainingStatus').textContent,/fliken/);
let saved=a.store();assert.equal(Object.keys(saved).length,1);assert.doesNotMatch(Object.values(saved)[0],/Skärmbild|spelare A|token/i);a.close();
const wrongUser=await boot(saved,'2');assert.equal(wrongUser.by('trainingShirtColorCount').value,'3');wrongUser.close();
const wrongDate=await boot(saved,'1','2026-12-11');assert.equal(wrongDate.by('trainingShirtColorCount').value,'3');wrongDate.close();
a=await boot(saved);
assert.equal(a.by('trainingShirtColorCount').value,'5');assert.equal(a.state(),'unsaved');assert.equal(writes,0);
a.button('Försök spara igen').click();await tick(60);
assert.equal(a.state(),'saved');assert.equal(server.shirtColorCount,5);assert.equal(writes,1);assert.deepEqual(a.store(),{});
mode='lost-receipt';a.edit('trainingShirtColorCount','6');assert.equal(a.state(),'saving');await tick(60);
assert.equal(a.state(),'unsaved');assert.equal(server.shirtColorCount,6);assert.equal(writes,2);
a.button('Försök spara igen').click();await tick(65);
assert.equal(a.state(),'saved');assert.equal(writes,2,'no duplicate after lost receipt');
mode='drop';a.edit('trainingShirtColorCount','4');await tick(55);
assert.equal(a.state(),'unsaved');const pending=a.store();a.close();
server={...server,revision:server.revision+1,hall:'Lilla Hallen'};
a=await boot(pending);const before=writes;
assert.ok(a.button('Behåll mina ändringar'));a.button('Försök spara igen').click();await tick(60);assert.equal(writes,before);
assert.match(a.by('trainingStatus').textContent,/någon annan/);
mode='ok';a.button('Behåll mina ändringar').click();await tick(70);
assert.equal(a.state(),'saved');assert.equal(server.hall,'Lilla Hallen');assert.equal(server.shirtColorCount,4);
a.setOnline(false);a.edit('trainingShirtColorCount','5');a.logout();assert.deepEqual(a.store(),{});assert.equal(a.by('trainingPageContent').hidden,true);a.close();
assert.deepEqual(errors,[]);
console.log('Verified offline draft, recovery, conflicts and no duplicate write.');
