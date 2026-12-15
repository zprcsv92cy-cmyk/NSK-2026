// Whole save on the real Laguppställning page/client, against synthetic HTTP data only.
// NSK_JSDOM_MODULE=/path/to/jsdom/lib/api.js node scripts/lineup-save-latency-check.mjs [/path/to/baseline-app.js]
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {lineupSnapshot} from '../concurrency-merge.mjs';
import {ShiftLock} from '../worker/production-api-v42-reference.js';

const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const html=read('laguppstallning/index.html');
const picker=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(s=>s.includes('// Tryckbara knappar'));
const latency=Number(process.env.NSK_TEST_LATENCY_MS||125);
const samples=Number(process.env.NSK_TEST_SAMPLES||5);
const token='synthetic-in-memory-session';
const links=(...ids)=>ids.map(id=>({id}));
const pool={id:10,Lag:links(11),Namn:'Test',Plats:'NSK Arena',Aktiv:true,'Antal lag':1,'Antal matcher':3,'Spelare på plan':2,Perioder:1,Periodtid:2,Bytestid:60};
const trainingTeam={id:11,Namn:'NSK Team 18','Säsong':'2026'};

async function run(app,match,swapped=false,bulkMode=null,adapterOverride=null,inheritance=null){
 const shiftCount=bulkMode===null?2:15;
 const gamePool={...pool,Periodtid:shiftCount,'Antal matcher':4,nsk_pending_matches:inheritance&&inheritance!=='empty'?[{lag_no:1,match_no:2}]:[]};
 const dom=new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://synthetic.example/laguppstallning/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,$=id=>w.document.getElementById(id);
 const startingPlayers=swapped?[2,3,4,5]:[2,3];
 const populated=n=>inheritance?n===1||(inheritance!=='empty'&&n===2):n!==3||match===3;
 const playersFor=n=>inheritance==='matching'&&n===2?[4,3]:startingPlayers;
 const configs=new Map([1,2,3,4].map(n=>[n,{id:100+n,Poolspel:links(10),Lagnummer:1,Matchnummer:n,Starttid:'10:0'+n,Motståndare:'Opponent '+n,Plan:'Plan 1',...(populated(n)?{'Antal spelare':startingPlayers.length,Målvakt:links(1),'Spelare på plan':links(1,...playersFor(n))}:{})}]));
 const entries=new Map([1,2,3,4].map(n=>[n,populated(n)?playersFor(n).map((person,i)=>({id:1000+100*n+i,Poolspel:links(10),Matchkonfiguration:links(100+n),Persontyp:'Spelare','Person-ID':person,Sorteringsordning:i+1})):[]]));
 const savedSwap=[[2,4],[3,5]];
 const shifts=new Map(swapped?[[match,savedSwap.map((ids,i)=>({id:2200+i,Poolspel:links(10),Lagnummer:1,
   Matchnummer:match,Bytenummer:i+1,Periodnummer:1,'Tid kvar':['02:00','01:00'][i],
   'Spelare på plan':links(...ids),Genomfört:false}))]]:[]);

 const requests=[], writes=[], databaseWrites=[];
 const originalFetch=globalThis.fetch;
 const testTables={lag:90001,spelare:90002,tranare:90003,poolspel:90004,matcher:90005,laguppstallningar:90006,bytesschema:90007,malvaktsstatistik:90008,spelaretranare:90009,matchkonfiguration:90010};
 const lock=new ShiftLock({storage:{get:async()=>undefined}},
   {BASEROW_TOKEN:'synthetic',BASEROW_DATABASE_ID:'999999',BASEROW_TABLE_IDS:JSON.stringify(testTables),NSK_ISOLATED_MODE:'true',
    NSK_SHIFT_BULK_WRITES:bulkMode?'true':undefined,NSK_SHIFT_SAVE_BATCH_SIZE:'15'});
 if(bulkMode!==null)globalThis.fetch=async (input,options={})=>{
   const url=new URL(input),parts=url.pathname.split('/'),table=Number(parts[5]);
   assert.equal(url.origin,'https://api.baserow.io');
   assert.equal(new Headers(options.headers).get('authorization'),'Token synthetic');
   await delay(measured?latency:0);
   if(table===testTables.poolspel)return Response.json(gamePool);
   if(table===testTables.lag)return Response.json(trainingTeam);
   if(table===testTables.spelare)return Response.json({results:[1,2,3,4,5].map(id=>({id,Lag:links(11)}))});
   assert.equal(table,testTables.bytesschema);
   if(!options.method||options.method==='GET')return Response.json({results:[...shifts.values()].flat()});
   const body=JSON.parse(options.body),items=parts[6]==='batch'?body.items:[body];
   databaseWrites.push([options.method,items.length]);
   const created=items.map(fields=>{
     const n=fields.Matchnummer,rows=shifts.get(n)||[];
     assert(!rows.some(row=>row.Bytenummer===fields.Bytenummer),'no duplicate shifts');
     const row={...fields,id:2000+100*n+fields.Bytenummer};rows.push(row);shifts.set(n,rows);
     return row;
   });
   return Response.json(parts[6]==='batch'?{items:created}:created[0]);
 };
 let measured=false;
 const listRows=results=>Response.json({ok:true,results});
 const clone=value=>JSON.parse(JSON.stringify(value));
 try{
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  w.sessionStorage.setItem('nsk2_pool_id','10');w.sessionStorage.setItem('nsk2_lag_nr','1');w.sessionStorage.setItem('nsk2_match_no',String(match==='switch'?1:match));
  w.Auth={init:async()=>({}),isLoggedIn:()=>true,getToken:()=>token,getSession:()=>({token}),activeTeam:()=>trainingTeam.Namn};
  w.APP_CONFIG={API_URL:'https://synthetic.example',POOL_FLOW_ENABLED:true,REQUIRE_SCOPED_ROSTER_READS:true,REQUIRE_SCOPED_COLLECTION_READS:true,REQUIRE_SCOPED_TEAM_READS:true,REQUIRE_PERSONAL_POOL_WRITES:true,POOL_REMOVAL_STATE_ENABLED:true};
  w.setInterval=()=>0;
  w.fetch=async (input,options={})=>{
   const url=new URL(input),path=url.pathname,params=url.searchParams;
   assert.equal(url.origin,'https://synthetic.example','No production or internet requests');
   const method=options.method||'GET';
   if(measured)requests.push(method+' '+path);
   await delay(measured?latency:0);
   if(method==='GET'){
    if(path==='/api/lag')return listRows([trainingTeam]);
    if(path==='/api/poolspel')return listRows([gamePool]);
    if(path==='/api/spelare')return listRows([1,2,3,4,5].map(id=>({id,Namn:'Player '+id,Lag:links(11)})));
    if(path==='/api/tranare')return listRows([{id:20,Namn:'Coach',Lag:links(11)}]);
    if(path==='/api/spelaretranare')return listRows([]);
    if(path==='/api/match-view-snapshot')return Response.json({ok:true,teamId:11,pool:gamePool,configs:[...configs.values()],shifts:shifts.get(Number(params.get('match_no')))||[]});
    if(path==='/api/matchkonfiguration')return listRows([...configs.values()]);
    if(path==='/api/bytesschema')return listRows(shifts.get(Number(params.get('match_no')))||[]);
    if(path==='/api/laguppstallningar')return listRows(entries.get(Number(params.get('match_config_id'))-100)||[]);
    if(path==='/api/coach-selection')return Response.json({ok:true,saved:true,coach_ids:[20]});
    if(path==='/api/poolspel/10/material')return Response.json({ok:true});
    if(path==='/api/training'&&params.get('action')==='pool-removal-state')return Response.json({ok:true,states:[]});
   }else if(method==='POST'){
    assert.equal(options.headers.Authorization,'Bearer '+token);
    const body=JSON.parse(options.body),n=Number(body.config?.match_no||body.match_no);
    if(path==='/api/poolspel/10/lineup'){
     const config=configs.get(n);
     if(inheritance==='blocks'&&n===2)return Response.json({ok:false,error:'Synthetic conflict'},{status:409});
     assert.deepEqual(body.base,lineupSnapshot(config,entries.get(n)),'Save must use the current compare-and-swap base');
     const c=body.config;
     Object.assign(config,{Starttid:c.start_time,Motståndare:c.opponent,Plan:c.plan,'Antal spelare':c.player_count,Målvakt:links(c.goalie_player_id),'Spelare på plan':links(...c.players_on_field)});
     entries.set(n,body.players.map((person,i)=>({id:1000+100*n+i,Poolspel:links(10),Matchkonfiguration:links(100+n),Persontyp:'Spelare','Person-ID':person,Sorteringsordning:i+1})));
     writes.push(['lineup',n]);
     return Response.json({ok:true,row:{id:config.id},base:lineupSnapshot(config,entries.get(n))});
    }
    if(path==='/api/coach-selection'){writes.push(['coaches',n]); return Response.json({ok:true});}
    if(path==='/api/bytesschema/save'){
     if(bulkMode!==null){
      writes.push(['shifts',n]);
      return lock.fetch(new Request('https://synthetic.internal/',{method:'POST',body:JSON.stringify({...body,action:'save'})}));
     }
     shifts.set(n,body.shifts.map((s,i)=>({id:2000+100*n+i,Poolspel:links(10),Lagnummer:1,Matchnummer:n,Bytenummer:i+1,Periodnummer:s.period_no,'Tid kvar':s.time_left,'Spelare på plan':links(...s.players),Genomfört:false})));
     writes.push(['shifts',n]);
     return Response.json({ok:true,count:body.shifts.length});
    }
   }
   throw new Error('Unexpected synthetic request: '+method+' '+url.pathname+url.search);
  };
  // The jsdom eval has no script URL or module loader; wire in the real
  // imported snapshot helper inside the adapter, including its internal calls.
  w.__fixtureLineupSnapshot=lineupSnapshot;
  const adapter=adapterOverride||read('db.js');
  const begin=adapter.indexOf('  async function lineupBase(');
  const end=adapter.indexOf('  async function readLineupBase(',begin);
  assert(begin>=0&&end>begin);
  w.eval(adapter.slice(0,begin)+
   '  async function lineupBase(config,entries=[]){return window.__fixtureLineupSnapshot(config,entries);}\n'+
   adapter.slice(end));
  w.eval(picker);
  w.eval(app);
  await w.NSK2App.init();
  assert.equal($('appError').textContent,'');
  if(match==='switch'){
   const select=async n=>{
    w.document.querySelector('[data-match-no="'+n+'"]').click();
    for(let count=0;w.__nskLineupSwitching||w.__nskLineupLoading||$('lineupMatch').dataset.loadedMatch!==String(n);count++){
     if(count>2000)throw new Error('Timed out waiting for actual match selection: '+$('appError').textContent);
     await delay(4);
    }
    assert.equal($('appError').textContent,'');
   };
   await select(1);
   measured=true;
   const start=performance.now();
   await select(2);
   const elapsed=Math.round(performance.now()-start);
   measured=false;
   assert.equal($('lineupPlayer1').value,'2');
   assert.equal($('lineupOpponent').value,'Opponent 2');
   assert.deepEqual(writes,[],'switching must not write');
   await select(1);
   configs.get(2).Motståndare='Updated Opponent 2';
   await select(2);
   assert.equal($('lineupOpponent').value,'Updated Opponent 2','each switch must read fresh metadata');
   return {ms:elapsed,gets:requests.filter(r=>r.startsWith('GET ')).length,posts:writes.length,requests};
  }
  $('lineupEditButton').click();
  assert.equal($('lineupPlayer1').value,'2');
  const untouched=clone(entries.get(2));
  if(swapped){
   $('lineupStartTime').value='10:17';
   $('lineupStartTime').dispatchEvent(new w.Event('change',{bubbles:true}));
  }else{
   $('lineupPlayer1').value='4';
   $('lineupPlayer1').dispatchEvent(new w.Event('change',{bubbles:true}));
  }
  measured=true;
  const start=performance.now();
  $('lineupSaveButton').click();
  assert.equal(w.__nskLineupSaving,true,'measured from the real button click');
  for(let count=0;w.__nskLineupSaving;count++){
   if(count>2000)throw new Error('Timed out waiting for actual save');
   await delay(4);
  }
  const elapsed=Math.round(performance.now()-start);
  measured=false;
  if(inheritance==='blocks')assert.match($('appError').textContent,/Match 2:.*kontrolleras/);
  else assert.equal($('appError').textContent,'');
  assert.match($('lineupMsg').textContent,new RegExp('Laguppställning sparad för Match '+match));
  if(swapped){
   assert.equal(configs.get(match).Starttid,'10:17','the edited time persists');
   assert.deepEqual(entries.get(match).map(r=>r['Person-ID']),startingPlayers);
   assert.deepEqual(shifts.get(match).map(r=>r['Spelare på plan'].map(x=>x.id)),savedSwap,'manual Byt plats assignments must survive a time-only edit');
   assert.deepEqual(writes,[['lineup',match]],'the save must not issue a shift write');
   return {ms:elapsed,gets:requests.filter(r=>r.startsWith('GET ')).length,posts:writes.length,requests,databaseWrites};
  }
  assert.equal(entries.get(match)[0]['Person-ID'],4);
  assert.equal(shifts.get(match).length,shiftCount);
  if(inheritance){
   const later=inheritance==='blocks'?[3,4]:[2,3,4];
   assert.deepEqual(writes,[['lineup',1],['shifts',1],...later.flatMap(n=>[['lineup',n],...(inheritance==='matching'&&n===2?[]:[['coaches',n]]),['shifts',n]])]);
   for(const n of later){
    assert.deepEqual(entries.get(n).map(r=>r['Person-ID']),[4,3]);
    assert.equal(configs.get(n).Starttid,'10:0'+n);
    assert.equal(configs.get(n).Motståndare,'Opponent '+n);
    assert.equal(shifts.get(n).length,shiftCount);
   }
   if(inheritance==='blocks')assert.deepEqual(entries.get(2),untouched,'an independently edited pending match cannot be overwritten');
  }else if(match===1){
   assert.deepEqual(writes,[['lineup',1],['shifts',1],['lineup',3],['coaches',3],['shifts',3]]);
   assert.deepEqual(entries.get(2),untouched,'independent Match 2 remains unchanged');
   assert.equal(entries.get(3)[0]['Person-ID'],4,'untouched Match 3 inherits Match 1');
   assert.equal(configs.get(3).Motståndare,'Opponent 3','its match metadata is preserved');
  }else assert.deepEqual(writes,[['lineup',match],['shifts',match]]);
  return {ms:elapsed,gets:requests.filter(r=>r.startsWith('GET ')).length,posts:writes.length,requests,databaseWrites};
 }finally{w.close();globalThis.fetch=originalFetch;}
}

if(process.env.NSK_TEST_BULK_SAVE==='1'){
 // Real save button + adapter + shift lock; only the transport and Baserow are synthetic.
 for(const bulk of [false,true]){
  const observations=[];
  for(let i=0;i<samples;i++)observations.push(await run(read('app.js'),1,false,bulk));
  assert.deepEqual(observations[0].databaseWrites,bulk?[['POST',15],['POST',15]]:Array(30).fill(['POST',1]));
  console.log(JSON.stringify({bulk,match:1,milliseconds:observations.map(r=>r.ms),databaseWrites:observations[0].databaseWrites}));
 }
}else if(process.env.NSK_TEST_POOL_INHERITANCE==='1'){
 for(const scenario of ['empty','matching','blocks'])await run(read('app.js'),1,false,true,null,scenario);
 console.log('Matches 2, 3 and 4 inherit automatically; matching interrupted saves resume, and distinct pending lineups remain unchanged.');
}else if(process.env.NSK_TEST_LATER_MATCH_SAVE==='1'){
 const baseline=process.argv[2]&&process.argv[3]?[['before',readFileSync(process.argv[2],'utf8'),readFileSync(process.argv[3],'utf8')]]:[];
 for(const [version,app,adapter] of [...baseline,['current',read('app.js'),null]]){
  for(const match of [2,3,4]){
   const observations=[];
   for(let i=0;i<samples;i++)observations.push(await run(app,match,false,true,adapter));
   const summary={version,match,medianMs:observations.map(r=>r.ms).sort((a,b)=>a-b)[Math.floor(samples/2)],requests:observations[0].requests};
   if(version==='current'){
    assert.deepEqual(summary.requests,[
     'GET /api/match-view-snapshot','POST /api/poolspel/10/lineup',
     'GET /api/match-view-snapshot','GET /api/laguppstallningar','POST /api/bytesschema/save'
    ],'no calendar or redundant team/config lookup on the save path');
    await run(app,match,true,null,adapter);
   }
   console.log(JSON.stringify(summary));
  }
 }
}else if(process.env.NSK_TEST_PRESERVE_SWAP==='1'){
 await run(read('app.js'),2,true);
 console.log('Start time saved; manually swapped player slots preserved.');
}else for(const [version,app] of [...(process.argv[2]?[['before',readFileSync(process.argv[2],'utf8')]]:[]),['current',read('app.js')]]){
 for(const match of [1,2,'switch']){
  const observations=[];
  for(let i=0;i<samples;i++)observations.push(await run(app,match));
  const result={version,match,perRequestDelayMs:latency,elapsedMs:observations.map(r=>r.ms),medianMs:observations.map(r=>r.ms).sort((a,b)=>a-b)[Math.floor(samples/2)],gets:observations.map(r=>r.gets),posts:observations.map(r=>r.posts),firstTrace:observations[0].requests};
  console.log(JSON.stringify(result));
 }
}
