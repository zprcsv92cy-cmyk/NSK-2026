import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ShiftLock} from '../worker/production-api-v42-reference.js';
const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
const tick=()=>new Promise(r=>setImmediate(r));
async function waitFor(fn){for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('Synthetic test timed out');}

async function setup(t){
 const stored=Array.from({length:3},(_,i)=>({id:101+i,Poolspel:[10],Lagnummer:1,Matchnummer:1,Bytenummer:i+1,Periodnummer:1,'Tid kvar':'0'+(9-i)+':00','Spelare på plan':[2,3],Genomfört:false}));
 stored[0].Genomfört=stored[1].Genomfört=true;
 stored.push({id:201,Poolspel:[10],Lagnummer:1,Matchnummer:2,Bytenummer:1,Genomfört:false},
  {id:301,Poolspel:[10],Lagnummer:2,Matchnummer:1,Bytenummer:1,Genomfört:true});
 const writes=[],requests=[],reads=[],planReads=[],poolRequests=[],before=globalThis.fetch;
 const pool={id:10,active:true,teams:2,matches:2};
 const configs=[{id:30,lag_no:1,match_no:1,goalie_player_id:1,player_count:2},{id:31,lag_no:1,match_no:2,opponent:'Nästa motståndare'}, {id:32,lag_no:2,match_no:1},{id:33,lag_no:2,match_no:2}];
 globalThis.fetch=async(input,init={})=>{
  const u=new URL(input),parts=u.pathname.split('/'),table=Number(parts[5]),id=Number(parts[6]);
  assert.equal(u.origin,'https://api.baserow.io');
  if(table===1255115){const r=stored.find(x=>x.id===id);assert.ok(r);if(init.method==='PATCH'){const data=JSON.parse(init.body);writes.push({id,...data});Object.assign(r,data);}return Response.json(r);}
  if(table===1255101){assert.equal(id,10);return Response.json({id:10,Lag:[18],'Antal lag':1,'Antal matcher':1,Aktiv:true});}
  if(table===1255083){assert.equal(id,18);return Response.json({id:18,Namn:'NSK Team 18'});}
  throw Error('Unexpected mocked table '+table);
 };
 t.after(()=>{globalThis.fetch=before;});
 const store=new Map();const lock=new ShiftLock({storage:{get:async k=>structuredClone(store.get(k)),put:async(k,v)=>store.set(k,structuredClone(v)),delete:async k=>store.delete(k)}},{BASEROW_TOKEN:'synthetic'});
 const rows=(lag=1,match=1)=>stored.filter(r=>r.Lagnummer===Number(lag)&&r.Matchnummer===Number(match)).map(r=>({id:r.id,shift_no:r.Bytenummer,done:r.Genomfört,time_left:r['Tid kvar'],players_json:[2,3]}));
 async function page(token='leader-a',afterWrite=resp=>resp,beforeWrite=()=>{},readSnapshot=state=>state, hooks={}){
  const html=read('matchvy/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  const dom=new JSDOM(html,{url:'https://synthetic.example.test/matchvy/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,$=id=>w.document.getElementById(id);
  t.after(()=>w.close());
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  w.sessionStorage.setItem('nsk2_pool_id','10');w.sessionStorage.setItem('nsk2_lag_nr','1');w.sessionStorage.setItem('nsk2_match_no','1');
  const intervals=[];w.setInterval=(cb,ms)=>{intervals.push({cb,ms});return 0;};
  w.Auth={init:async()=>({}),getSession:()=>({user:{id:token}}),getToken:()=>token};
  const prompts=[],routes=[];
  w.confirm=message=>{prompts.push(message);return hooks.confirm?.(message)??true;};
  w.NSKNavigate=url=>routes.push(url);
  w.APP_CONFIG={API_URL:'https://synthetic.example.test',REQUIRE_PERSONAL_POOL_WRITES:true};
  w.fetch=async(input,init)=>{
   const u=new URL(input),id=Number(u.pathname.match(/^\/api\/bytesschema\/(\d+)\/done$/)?.[1]);
   assert.equal(u.origin,'https://synthetic.example.test');assert.equal(init.method,'PATCH');
   if(u.pathname==='/api/poolspel/10/aktiv'){
    poolRequests.push({token:init.headers.Authorization,payload:JSON.parse(init.body)});
    const failure=await hooks.poolFailure?.();
    if(failure)return Response.json({ok:false,error:'Kunde inte bekräfta poolstatus'},{status:failure});
    if(token==='forbidden')return Response.json({ok:false,error:'Saknar behörighet'},{status:403});
    pool.active=false;
    return Response.json({ok:true,row:{id:10,Aktiv:false,Status:'Avslutat'}});
   }
   assert.ok(id);
   const body=JSON.parse(init.body);
   requests.push({token:init.headers.Authorization,id,body});
   await beforeWrite();
   const result=await lock.fetch(new Request('https://isolated.internal/',{method:'POST',body:JSON.stringify({action:'done',id,pool_id:10,lag_no:1,match_no:1,...body})}));
   assert.equal(result.status,200,await result.clone().text());
   return afterWrite(result);
  };
  w.eval(read('db.js'));
  const config=configs[0];
  Object.assign(w.DB,{getPool:async()=>pool,getPoolTeamMatchConfig:async()=>config,listPoolMatchPlan:async()=>configs,listPoolTeamMatchConfigs:async()=>configs,listPlayers:async()=>[{id:2,full_name:'Test Player'},{id:3,full_name:'Test Player 2'}],listCoaches:async()=>[],getCoachSelection:async()=>({saved:true,coach_ids:[]}),listShiftSchema:async(id,lag,match)=>{planReads.push([Number(id),Number(lag),Number(match)]);await hooks.read?.(Number(lag),Number(match));return rows(lag,match);},getMatchViewSnapshot:async()=>{reads.push(token);return readSnapshot({shifts:rows(),config,pool});}});
  w.eval(read('app.js'));await w.NSK2App.init();
  assert.equal($('appError').textContent,'');
  const timer=intervals.findLast(x=>x.ms===5000);
  return {$,w,routes,prompts,close:()=> $('finishWholePool').onclick(),refresh:timer.cb,step:()=> $('currentShiftMeta').textContent,error:()=> $('appError').textContent,status:()=> $('matchSaveStatus').textContent,click:()=> $('nextShiftBtn').click()};
 }
 return {page,stored,writes,requests,reads,planReads,poolRequests,pool};
}

test('final shift: cancel does not write, confirmation only writes this match, reload and next own match',async t=>{
 const x=await setup(t);let allow=false,release;
 const p=await x.page('leader-a',answer=>new Promise(r=>release=()=>r(answer)),undefined,undefined,{confirm:()=>allow});
 assert.equal(p.$('nextShiftBtn').textContent,'Avsluta match');
 p.click();await tick();
 assert.equal(x.requests.length,0);assert.match(p.prompts[0],/Avsluta match 1 för Lag 1/);
 allow=true;p.click();await waitFor(()=>release);
 assert.equal(p.$('matchFinishedPanel').hidden,true);
 release();await waitFor(()=>!p.$('matchFinishedPanel').hidden);
 assert.deepEqual(x.writes,[{id:103,Genomfört:true}]);
 assert.equal(x.pool.active,true);assert.equal(x.stored.find(row=>row.id===201).Genomfört,false);assert.equal(x.poolRequests.length,0);
 const reloaded=await x.page();
 assert.equal(reloaded.$('matchFinishedPanel').hidden,false);
 assert.match(reloaded.$('matchFinishedNext').textContent,/Match 2 · Nästa motståndare/);
 reloaded.$('prepareNextMatch').click();assert.deepEqual(reloaded.routes,['../bytesschema/']);
 assert.equal(reloaded.w.sessionStorage.getItem('nsk2_match_no'),'2');
 assert.equal(reloaded.w.sessionStorage.getItem('nsk2_team_match_10_1'),'2');
});

test('whole pool: every existing or scheduled match checked, cancel only reads, force finish preserves shifts and reload locks controls',async t=>{
 const x=await setup(t);let allow=false;
 x.stored.find(row=>row.id===103).Genomfört=true;
 const p=await x.page('leader-a',undefined,undefined,undefined,{confirm:()=>allow});
 assert.equal(p.$('matchFinishedPanel').hidden,false);
 x.planReads.length=0;await p.close();
 assert.deepEqual(x.planReads,[[10,1,1],[10,1,2],[10,2,1],[10,2,2]]);
 assert.match(p.prompts[0],/Räknas i statistiken \(2\):\nLag 1, match 1[^\n]*\nLag 2, match 1/);
 assert.match(p.prompts[0],/Räknas inte i statistiken \(2\):\nLag 1, match 2[^\n]*\nLag 2, match 2/);
 assert.equal(x.poolRequests.length,0);assert.deepEqual(p.routes,[]);
 const before=clone(x.stored);allow=true;await p.close();
 assert.deepEqual(x.poolRequests,[{token:'Bearer leader-a',payload:{active:false}}]);
 assert.deepEqual(p.routes,['../startsida/']);assert.equal(x.pool.active,false);assert.deepEqual(x.stored,before);
 const reloaded=await x.page();
 assert.equal(reloaded.$('finishWholePool').hidden,true);
 assert.equal(reloaded.$('nextShiftBtn').disabled,true);
});

test('whole pool: failed match read, missing grant, and failed backend write show error without changing page or status',async t=>{
 const x=await setup(t);let rejectRead=false,rejectWrite=false;
 x.stored.find(row=>row.id===103).Genomfört=true;
 const p=await x.page('leader-a',undefined,undefined,undefined,{read:(lag,match)=>{if(rejectRead&&lag===2&&match===2)throw Error('Kunde inte läsa byten');},poolFailure:()=>rejectWrite?502:0});
 rejectRead=true;await p.close();
 assert.match(p.error(),/Kunde inte läsa byten/);assert.equal(p.prompts.length,0);assert.equal(x.poolRequests.length,0);
 rejectRead=false;rejectWrite=true;await p.close();
 assert.match(p.error(),/Kunde inte bekräfta poolstatus/);assert.equal(p.$('finishWholePool').disabled,false);
 const denied=await x.page('forbidden');await denied.close();
 assert.match(denied.error(),/Saknar behörighet/);assert.deepEqual(denied.routes,[]);
 assert.equal(x.pool.active,true);assert.deepEqual(p.routes,[]);
});
