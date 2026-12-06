// Exercise the real calendar renderer with failing optional match summaries.
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {reconcileCalendarPools} from '../calendar-pool-reconcile.mjs';
const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
test('calendar alias consolidation and removal work while optional match summaries return 503',async()=>{
 const dom=new JSDOM('<div id="svenskalagSavedEvents"></div><div id="savedPoolsList"><section class="pool-overview-section"><h2>Kommande</h2></section><section class="pool-overview-section"><h2>Avslutade</h2></section></div>',{url:'https://isolated.example.test/startsida/',runScripts:'outside-only'});const w=dom.window;
 try{
  await new Promise(r=>w.document.addEventListener('DOMContentLoaded',r,{once:true}));
  const keys=['pool:ev','pool:smehallen','swehockey-pool:1'],date='2099-11-08',matches=[{opponent:'Test A',startTime:'12:00'},{opponent:'Test B',startTime:'13:00'}];let hidden=false,writes=[];
  const items=()=>keys.map((key,i)=>({key,type:'pool',date,place:i===0?'EV inställd':'Smehallen B',hall:'',source:i===2?'swehockey':'svenskalag',sourceKeys:keys,manualSchedule:true,manualScheduleRevision:3,matches,calendarHidden:hidden}));
  w.Auth={init:async()=>({}),activeTeam:()=> 'NSK Team 18',getToken:()=> 'synthetic'};w.DB={listPools:async()=>[{id:1,pool_date:date,hall:'Stora Hallen',place:'Nyköping'}],listPoolMatchSummaries:async()=>{throw Error('Synthetic API 503');}};
  w.confirm=()=>true;w.alert=message=>assert.fail(message);w.nskVersionRoot=()=>new URL('https://isolated.example.test/');w.nskPoolWeekday=()=> 'Söndag';w.nskPoolGathering=()=> 'Samling kl 11:00';w.TestCalendar={reconcileCalendarPools};
  w.fetch=async(input,options={})=>{const url=new URL(input);if(url.pathname==='/api/lag')return Response.json({results:[{id:18,Namn:'NSK Team 18','Säsong':'2026'}]});if(url.searchParams.get('action')==='calendar-pool-visibility'){writes.push(JSON.parse(options.body));hidden=true;return Response.json({ok:true});}if(url.searchParams.get('action')==='changing-rooms')return Response.json({bookings:[]});return Response.json({items:items()});};
  const source=readFileSync(new URL('../svenskalag-home.js',import.meta.url),'utf8').replace("await import(new URL('calendar-pool-reconcile.mjs?v='+encodeURIComponent(window.NSK_VERSION||'1'),nskVersionRoot()).href)",'window.TestCalendar');w.eval(source);
  const active=()=>w.document.querySelectorAll('.pool-overview-section')[0],archived=()=>w.document.querySelectorAll('.pool-overview-section')[1];
  async function until(check){for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,10));}throw Error(w.document.body.textContent);}
  await until(()=>active().querySelectorAll('details').length===1);assert.match(active().textContent,/Smehallen/);assert.doesNotMatch(active().querySelector('summary').textContent,/EV inställd/);
  const row=active().querySelector('details');
  assert.equal(row.querySelector('.nsk-pool-content'),null);
  assert.match(row.querySelector('summary').textContent,/Samling kl 11:00/);
  row.querySelector('summary').click();
  await until(()=>row.querySelector('.nsk-pool-content'));
  const detail=row.querySelector('.nsk-pool-content');
  assert.match(detail.textContent,/Test A/);
  assert.match(detail.textContent,/Test B/);
  row.querySelector('summary').click();row.querySelector('summary').click();
  assert.equal(row.querySelector('.nsk-pool-content'),detail);
  [...detail.querySelectorAll('button')].find(b=>b.textContent==='Ta bort').click();await until(()=>archived().querySelectorAll('details').length===1);assert.equal(active().querySelectorAll('details').length,0);assert.deepEqual(writes[0].keys.sort(),keys.sort());assert.equal(writes[0].hidden,true);
 }finally{w.close();}
});

test('training cards render before pools and survive saved-session rendering without refetching',async()=>{
 const dom=new JSDOM('<div id="svenskalagSavedEvents"></div><div id="activityList"></div>',{url:'https://isolated.example.test/startsida/',runScripts:'outside-only'});const w=dom.window;
 let release;const pools=new Promise(resolve=>{release=resolve;});let reads=0;
 try{
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  w.Auth={init:async()=>({}),activeTeam:()=> 'NSK Team 18',getToken:()=> 'synthetic'};
  w.DB={listPools:()=>pools};w.NSKTrainingCards={actions:()=>'<button>Planera</button>',reorder:()=>{}};
  w.nskVersionRoot=()=>new URL('https://isolated.example.test/');w.TestCalendar={reconcileCalendarPools};
  w.fetch=async input=>{reads++;const url=new URL(input);return Response.json(url.pathname==='/api/lag'?{results:[{id:18,Namn:'NSK Team 18','Säsong':'2026'}]}:{items:[{type:'training',date:'2099-11-08',hall:'Lilla hallen',startTime:'17:00',endTime:'18:00'}]});};
  w.eval(readFileSync(new URL('../svenskalag-home.js',import.meta.url),'utf8').replace("await import(new URL('calendar-pool-reconcile.mjs?v='+encodeURIComponent(window.NSK_VERSION||'1'),nskVersionRoot()).href)",'window.TestCalendar'));
  for(let i=0;i<100&&!w.document.querySelector('[data-svenskalag-training]');i++)await new Promise(resolve=>setTimeout(resolve,5));
  const row=w.document.querySelector('[data-svenskalag-training]');
  assert.match(w.document.querySelector('#activityList').textContent,/Lilla hallen/);assert.equal(reads,2);
  assert.equal(row.querySelector('.nsk-pool-content'),null);
  row.querySelector('summary').click();
  for(let i=0;i<100&&!row.querySelector('.nsk-pool-content');i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.match(row.querySelector('.nsk-pool-content').textContent,/Planera/);
  assert.equal(reads,2,'Opening imported training controls does not refetch the calendar');
  w.document.querySelector('#activityList').innerHTML='<details data-date="2099-11-08"><span class="nsk-pool-hall">Hall ej vald</span><span class="nsk-training-time"></span></details>';
  w.dispatchEvent(new w.Event('nsk:saved-trainings-rendered'));
  assert.equal(w.document.querySelectorAll('#activityList details').length,1);
  assert.match(w.document.querySelector('#activityList').textContent,/Lilla hallen/);assert.match(w.document.querySelector('#activityList').textContent,/17:00–18:00/);assert.equal(reads,2);
  release([]);await new Promise(resolve=>setTimeout(resolve,20));
 }finally{release([]);w.close();}
});

test('a calendar network failure shows a visible read-only retry and clears on recovery',async()=>{
 const dom=new JSDOM('<div id="svenskalagSavedEvents" hidden></div><div id="svenskalagReadStatus" hidden></div>',{url:'https://isolated.example.test/startsida/',runScripts:'outside-only'});
 const w=dom.window;
 const calls=[];
 try{
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  w.Auth={init:async()=>({}),activeTeam:()=> 'NSK Team 18',getToken:()=> 'synthetic'};
  w.DB={listPools:async()=>[]};
  w.nskVersionRoot=()=>new URL('https://isolated.example.test/');
  w.TestCalendar={reconcileCalendarPools};
  w.fetch=async(input,{method='GET'}={})=>{
   const url=new URL(input);
   calls.push(method);
   if(calls.length===1)throw new TypeError('Failed to fetch');
   if(url.pathname==='/api/lag')return Response.json({results:[{id:18,Namn:'NSK Team 18','Säsong':'2026'}]});
   return Response.json({items:[]});
  };
  w.eval(readFileSync(new URL('../svenskalag-home.js',import.meta.url),'utf8').replace("await import(new URL('calendar-pool-reconcile.mjs?v='+encodeURIComponent(window.NSK_VERSION||'1'),nskVersionRoot()).href)",'window.TestCalendar'));
  async function until(predicate){
   for(let i=0;i<100&&!predicate();i++)await new Promise(resolve=>setTimeout(resolve,5));
   assert.ok(predicate());
  }
  const status=w.document.getElementById('svenskalagReadStatus');
  await until(()=>!status.hidden);
  assert.match(status.textContent,/Kalenderaktiviteterna kunde inte läsas/);
  status.querySelector('button').click();
  await until(()=>status.hidden&&calls.length>=3);
  assert.equal(status.textContent,'');
  assert.ok(calls.every(method=>method==='GET'));
 }finally{w.close();}
});
