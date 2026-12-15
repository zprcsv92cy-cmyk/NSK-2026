// Real UI, DB client and production ShiftLock against a synthetic in-memory store.
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {ShiftLock} from '../worker/production-api-v42-reference.js';
const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
test('shift checks and undo wait for confirmation, recover from network loss and never replay an uncertain write',async t=>{
 const data=Array.from({length:10},(_,i)=>({id:100+i,Poolspel:[10],Lagnummer:1,Matchnummer:3,Bytenummer:i+1,Periodnummer:1,'Tid kvar':`${String(Math.floor((900-i*90)/60)).padStart(2,'0')}:${String((900-i*90)%60).padStart(2,'0')}`,'Spelare på plan':[2,3,4],Genomfört:false}));
 const writes=[],beforeFetch=globalThis.fetch;let deferredRead=null,delayRead=false,failNextPatch=false,offline=false,nextWrite='',releaseAck=null;
 const attempts=[];
 globalThis.fetch=async(input,init={})=>{const url=new URL(input),parts=url.pathname.split('/'),table=Number(parts[5]),id=Number(parts[6]);assert.equal(url.origin,'https://api.baserow.io');
  if(table===1255115){if(!id){if(init.method==='POST'){const payload=JSON.parse(init.body),created={id:Math.max(...data.map(r=>r.id))+1,...payload};data.push(created);return Response.json(created);}return Response.json({results:data,next:null});}const row=data.find(r=>r.id===id);assert(row);if(init.method==='PATCH'){if(failNextPatch){failNextPatch=false;return Response.json({error:'Synthetic interruption'},{status:502});}const payload=JSON.parse(init.body);writes.push(payload);Object.assign(row,payload);}return Response.json(row);}
  if(table===1255101)return Response.json({id:10,Lag:[18],'Antal lag':1,'Antal matcher':3,Aktiv:true,Perioder:1,Periodtid:15,Bytestid:60});
  if(table===1255083)return Response.json({id:18,Namn:'NSK Team 18'});
  throw Error('Unexpected synthetic table '+table);
 };
 t.after(()=>{globalThis.fetch=beforeFetch;});
 const state=new Map(),lock=new ShiftLock({storage:{get:async k=>structuredClone(state.get(k)),put:async(k,v)=>state.set(k,structuredClone(v)),delete:async k=>state.delete(k)}},{BASEROW_TOKEN:'synthetic'});
 async function page(){
  const dom=new JSDOM(read('bytesschema/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://isolated.example.test/bytesschema/',runScripts:'outside-only',pretendToBeVisual:true});t.after(()=>dom.window.close());const w=dom.window,$=id=>w.document.getElementById(id);
  await new Promise(r=>w.document.addEventListener('DOMContentLoaded',r,{once:true}));
  w.sessionStorage.setItem('nsk2_pool_id','10');w.sessionStorage.setItem('nsk2_lag_nr','1');w.sessionStorage.setItem('nsk2_match_no','3');w.setInterval=()=>0;
  w.Auth={init:async()=>({}),getSession:()=>({user:{id:'synthetic'}}),getToken:()=> 'synthetic'};
  w.APP_CONFIG={REQUIRE_PERSONAL_POOL_WRITES:true,REQUIRE_SCOPED_COLLECTION_READS:true};
  w.fetch=async(input,init)=>{
   const url=new URL(input),path=url.pathname;
   if(path==='/api/lag')return Response.json({ok:true,results:[{id:18,Namn:'NSK Team 18','Säsong':'2026'}]});
   if(path==='/api/bytesschema'){
    assert.equal(init.headers.Authorization,'Bearer synthetic');
    assert.equal(url.searchParams.get('pool_id'),'10');assert.equal(url.searchParams.get('lag_no'),'1');assert.equal(url.searchParams.get('match_no'),'3');
    if(offline)throw TypeError('Synthetic offline');
    const rows=clone(data);
    if(delayRead){delayRead=false;await new Promise(resolve=>deferredRead=resolve);}
    return Response.json({ok:true,results:rows});
   }
   if(path==='/api/bytesschema/retime')return lock.fetch(new Request('https://isolated.internal/',{method:'POST',body:JSON.stringify({action:'save',retime:true,...JSON.parse(init.body)})}));
   const match=path.match(/^\/api\/bytesschema\/(\d+)\/done$/);assert(match);
   const payload=JSON.parse(init.body),mode=nextWrite;nextWrite='';
   attempts.push({id:Number(match[1]),done:payload.done});
   assert(init.signal,'write has a timeout');
   if(mode==='reject')return Response.json({ok:false,error:'Synthetic denial'},{status:403});
   if(mode==='drop-before')throw TypeError('Synthetic disconnect before write');
   const saved=await lock.fetch(new Request('https://isolated.internal/',{method:'POST',body:JSON.stringify({action:'done',id:Number(match[1]),pool_id:10,lag_no:1,match_no:3,...payload})}));
   if(mode==='hold')await new Promise(resolve=>releaseAck=resolve);
   if(mode==='drop-after')throw TypeError('Synthetic disconnect after write');
   if(mode==='drop-offline'){offline=true;throw TypeError('Synthetic disconnect after write');}
   return saved;
  };
  w.eval(read('db.js'));
  Object.assign(w.DB,{getPool:async()=>({id:10,active:true,teams:1,matches:3,players_on_field:3,periods:1,period_time:15,sub_time:60}),listPoolMatchPlan:async()=>[1,2,3].map(match_no=>({lag_no:1,match_no})),listPoolTeamMatchConfigs:async()=>[{id:30,lag_no:1,match_no:3,goalie_player_id:1,player_count:3,players_on_field:[1,2,3,4]}],listPlayers:async()=>[1,2,3,4].map(id=>({id,full_name:'Player '+id})),listCoaches:async()=>[],getCoachSelection:async()=>({saved:true,coach_ids:[]}),getPoolMaterial:async()=>({name:'—'})});
  w.eval(read('app.js'));await w.NSK2App.init();assert.equal($('appError').textContent,'');
  const check=()=>w.document.querySelector('[data-shift-toggle="1"]');
  async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error($('shiftMsg').textContent+' '+$('appError').textContent);}
  async function click(){check().click();await until(()=>!check().disabled);}
  return {w,$,check,until,click};
 }
 let p=await page();assert.match(p.$('shiftTableWrap').textContent,/Sparat: 10 byten/);assert.match(p.$('shiftTableWrap').textContent,/Aktuellt: 15 byten/);assert.match(p.$('shiftTableWrap').textContent,/Aktuell bytestid: 60 sekunder/);assert.match(p.$('matchReadiness').textContent,/behöver räknas om/);
 await p.click();assert.equal(data[0].Genomfört,true);assert.match(p.$('shiftMsg').textContent,/markerat som genomfört/);
 delayRead=true;p.w.dispatchEvent(new p.w.Event('focus'));await p.until(()=>deferredRead!==null);
 await p.click();assert.equal(data[0].Genomfört,false);assert.match(p.$('shiftMsg').textContent,/urbockat/);assert.equal(p.check().getAttribute('aria-pressed'),'false');
 deferredRead();await new Promise(r=>setTimeout(r,20));assert.equal(p.check().getAttribute('aria-pressed'),'false');assert(!p.check().classList.contains('done'));assert.equal(data.length,10);assert.deepEqual(writes,[{Genomfört:true},{Genomfört:false}]);
 p.w.close();p=await page();assert.equal(p.check().getAttribute('aria-pressed'),'false');assert.equal(p.$('shiftMsg').textContent,'');assert.match(p.$('shiftTableWrap').textContent,/Sparat: 10 byten/);
 // The actual DB client reads through the scoped collection, and the real lock
 // writes to the synthetic store. A delayed or lost response never causes a replay.
 const beforeNetwork=attempts.length, isChecked=()=>p.check().getAttribute('aria-pressed')==='true';
 nextWrite='hold';p.check().click();
 await p.until(()=>releaseAck!==null);
 assert.equal(data[0].Genomfört,true);assert.equal(isChecked(),false);
 assert.equal(p.check().getAttribute('aria-busy'),'true');
 p.check().click();assert.equal(attempts.length,beforeNetwork+1);
 releaseAck();await p.until(isChecked);assert.equal(p.check().disabled,false);
 nextWrite='drop-after';await p.click();
 assert.equal(data[0].Genomfört,false);assert.equal(isChecked(),false);assert.match(p.$('shiftMsg').textContent,/urbockat/);
 const undo=p.$('shiftUndoButton');assert.equal(undo.hidden,false);
 nextWrite='drop-offline';undo.click();
 await p.until(()=>offline&&/Kan inte bekräfta/.test(p.$('shiftMsg').textContent)&&/misslyckades/.test(p.$('dataFreshness').textContent));
 assert.equal(isChecked(),false);assert.equal(data[0].Genomfört,true);
 assert.equal(p.check().disabled,true);assert.equal(undo.disabled,true);
 const sent=attempts.length;
 offline=false;
 p.w.dispatchEvent(new p.w.Event('online'));await p.until(isChecked);
 assert.equal(attempts.length,sent);assert.equal(undo.hidden,true);
 assert.match(p.$('shiftMsg').textContent,/markerat som genomfört/);
 nextWrite='drop-before';await p.click();
 assert.equal(isChecked(),true);assert.match(p.$('shiftMsg').textContent,/Aktuell status visas/);
 nextWrite='reject';await p.click();
 assert.equal(isChecked(),true);assert.match(p.$('appError').textContent,/Synthetic denial/);
 assert.equal(attempts.length,beforeNetwork+5);
 // A newer change made elsewhere invalidates Undo even if this DOM is stale.
 await p.click();assert.equal(isChecked(),false);
 data[0].Genomfört=true;undo.click();
 await p.until(()=>/Ingen ändring gjordes/.test(p.$('shiftMsg').textContent));
 assert.equal(undo.hidden,true);assert.equal(attempts.length,beforeNetwork+6);
 p.w.dispatchEvent(new p.w.Event('focus'));await p.until(isChecked);
 // If the server replaces the row while a write is uncertain, it is not the same shift to confirm.
 nextWrite='drop-offline';p.check().click();
 await p.until(()=>offline&&/misslyckades/.test(p.$('dataFreshness').textContent));
 const oldId=data[0].id;data[0].id=199;offline=false;
 p.w.dispatchEvent(new p.w.Event('online'));await p.until(()=>p.check().dataset.shiftId==='199');
 assert.equal(attempts.length,beforeNetwork+7);assert.match(p.$('shiftMsg').textContent,/schemat ändrades/);
 assert.equal(undo.hidden,true);
 data[0].id=oldId;data[0].Genomfört=false;
 // Reproduce the screenshot: first batch updates shifts 2–6, then stops.
 p.w.close();const partial=await lock.save({retime:true,pool_id:10,lag_no:1,match_no:3});assert.equal((await partial.json()).pending,true);
 assert.equal(data[5]['Tid kvar'],'10:00');assert.equal(data[6]['Tid kvar'],'06:00');assert(data.every(r=>!r.Genomfört));
 p=await page();failNextPatch=true;p.$('repairOutdatedShifts').click();await p.until(()=>p.$('appError').textContent.includes('Omräkningen är inte klar'));assert.equal(p.$('repairOutdatedShifts').disabled,false);assert.match(p.$('repairOutdatedShifts').textContent,/Slutför omräkning/);
 p.$('repairOutdatedShifts').click();await p.until(()=>!p.$('repairOutdatedShifts'));
 assert.equal(data.length,15);assert.deepEqual([...state.keys()],['matchStarted']);assert(data.every((r,i)=>r['Tid kvar']===String(15-i).padStart(2,'0')+':00'));assert(data.every(r=>!r.Genomfört));
 assert.match(p.$('shiftMsg').textContent,/är uppdaterade/);
 p.w.close();p=await page();assert.equal(p.$('repairOutdatedShifts'),null);
 // A single wrong middle timestamp must be detected despite correct count/start.
 p.w.close();data[6]['Tid kvar']='06:00';p=await page();assert(p.$('repairOutdatedShifts'));p.$('repairOutdatedShifts').click();await p.until(()=>!p.$('repairOutdatedShifts'));assert.equal(data[6]['Tid kvar'],'09:00');
});

test('new pool controls default to 15 minutes and 60 seconds',async()=>{
 const dom=new JSDOM(read('skapapoolspel/index.html'),{url:'https://isolated.example.test/skapapoolspel/',runScripts:'outside-only'});
 try{assert.equal(dom.window.document.getElementById('periodTime').value,'15');assert.equal(dom.window.document.getElementById('subTime').value,'60');}
 finally{dom.window.close();}
});
