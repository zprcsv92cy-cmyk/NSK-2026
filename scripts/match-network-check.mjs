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
 const writes=[],requests=[],reads=[],before=globalThis.fetch;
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
 const rows=()=>stored.map(r=>({id:r.id,shift_no:r.Bytenummer,done:r.Genomfört,time_left:r['Tid kvar'],players_json:[2,3]}));
 async function page(token='leader-a',afterWrite=resp=>resp,beforeWrite=()=>{},readSnapshot=state=>state){
  const html=read('matchvy/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  const dom=new JSDOM(html,{url:'https://synthetic.example.test/matchvy/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,$=id=>w.document.getElementById(id);
  t.after(()=>w.close());
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  w.sessionStorage.setItem('nsk2_pool_id','10');w.sessionStorage.setItem('nsk2_lag_nr','1');w.sessionStorage.setItem('nsk2_match_no','1');
  const intervals=[];w.setInterval=(cb,ms)=>{intervals.push({cb,ms});return 0;};
  w.Auth={init:async()=>({}),getSession:()=>({user:{id:token}}),getToken:()=>token};
  w.confirm=()=>true;
  w.APP_CONFIG={API_URL:'https://synthetic.example.test'};
  w.fetch=async(input,init)=>{
   const u=new URL(input),id=Number(u.pathname.match(/^\/api\/bytesschema\/(\d+)\/done$/)?.[1]);
   assert.equal(u.origin,'https://synthetic.example.test');assert.ok(id);assert.equal(init.method,'PATCH');
   const body=JSON.parse(init.body);
   requests.push({token:init.headers.Authorization,id,body});
   await beforeWrite();
   const result=await lock.fetch(new Request('https://isolated.internal/',{method:'POST',body:JSON.stringify({action:'done',id,pool_id:10,lag_no:1,match_no:1,...body})}));
   assert.equal(result.status,200,await result.clone().text());
   return afterWrite(result);
  };
  w.eval(read('db.js'));
  const config={id:30,lag_no:1,match_no:1,goalie_player_id:1,player_count:2};
  const pool={id:10,active:true,teams:1,matches:1};
  Object.assign(w.DB,{getPool:async()=>pool,getPoolTeamMatchConfig:async()=>config,listPoolMatchPlan:async()=>[config],listPlayers:async()=>[{id:2,full_name:'Test Player'},{id:3,full_name:'Test Player 2'}],listCoaches:async()=>[],getCoachSelection:async()=>({saved:true,coach_ids:[]}),listShiftSchema:async()=>rows(),getMatchViewSnapshot:async()=>{reads.push(token);return readSnapshot({shifts:rows(),config,pool});}});
  w.eval(read('app.js'));await w.NSK2App.init();
  assert.equal($('appError').textContent,'');
  const timer=intervals.findLast(x=>x.ms===5000);
  return {$,refresh:timer.cb,step:()=> $('currentShiftMeta').textContent,error:()=> $('appError').textContent,status:()=> $('matchSaveStatus').textContent,click:()=> $('nextShiftBtn').click()};
 }
 return {page,stored,writes,requests,reads};
}

test('response held after write: current shift stays visible and a second tap cannot write',async t=>{
 const x=await setup(t);let release;
 const p=await x.page('leader-a',resp=>new Promise(r=>release=()=>r(resp)));
 p.click();await waitFor(()=>release);
 assert.equal(x.stored[0].Genomfört,true);
 assert.match(p.step(),/1 av 3/);
 assert.match(p.status(),/Sparar byte 1/);
 assert.equal(p.error(),'');
 assert.equal(p.$('nextShiftBtn').disabled,true);
 assert.equal(p.$('prevShiftBtn').disabled,true);
 p.click();await tick();
 assert.equal(x.requests.length,1);assert.deepEqual(x.writes,[{id:101,Genomfört:true}]);
 release();await tick();
 assert.match(p.step(),/2 av 3/);
 assert.equal(p.status(),'');assert.equal(p.$('nextShiftBtn').disabled,false);
 assert.equal(x.stored[1].Genomfört,false);
});

test('lost reply after successful save: one read confirms the saved shift with no second write or error',async t=>{
 const x=await setup(t);
 const p=await x.page('leader-a',()=>{throw TypeError('Synthetic response lost');});
 p.click();await waitFor(()=>p.status().includes('bekräftat'));
 assert.equal(x.stored[0].Genomfört,true);
 assert.match(p.step(),/2 av 3/);assert.equal(p.error(),'');
 assert.deepEqual(x.reads,['leader-a']);assert.equal(x.requests.length,1);
 assert.deepEqual(x.writes,[{id:101,Genomfört:true}]);
});

test('no delivery before save: nothing is marked completed until ordinary retry succeeds',async t=>{
 const x=await setup(t);let first=true;
 const p=await x.page('leader-a',resp=>resp,()=>{if(first){first=false;throw TypeError('Synthetic disconnected before write');}});
 p.click();await waitFor(()=>p.status().includes('inte är sparad'));
 assert.equal(x.stored[0].Genomfört,false);
 assert.equal(x.writes.length,0);assert.match(p.step(),/1 av 3/);
 p.click();await waitFor(()=>x.writes.length===1);await tick();
 assert.deepEqual(x.requests.map(r=>r.id),[101,101]);
 assert.deepEqual(x.writes,[{id:101,Genomfört:true}]);assert.match(p.step(),/2 av 3/);
});

test('two leaders marking the same shift concurrently still produce one database change and no duplicate row',async t=>{
 const x=await setup(t);
 const a=await x.page('leader-a'),b=await x.page('leader-b');
 a.click();b.click();await waitFor(()=>x.requests.length===2);await tick();
 assert.deepEqual(x.requests.map(r=>[r.token,r.id,r.body.done]).sort(),[['Bearer leader-a',101,true],['Bearer leader-b',101,true]]);
 assert.deepEqual(x.writes,[{id:101,Genomfört:true}]);assert.equal(x.stored.length,3);assert.equal(x.stored[1].Genomfört,false);
});

test('when the verification is offline, a later read unlocks Matchvy without any replay',async t=>{
 const x=await setup(t);let online=false;
 const p=await x.page('leader-a',()=>{throw TypeError('Synthetic response lost');},undefined,state=>{
  if(!online)throw TypeError('Synthetic offline');return state;
 });
 p.click();await waitFor(()=>p.status().includes('kunde inte bekräftas'));
 assert.match(p.step(),/1 av 3/);assert.equal(p.$('nextShiftBtn').disabled,true);
 p.click();await tick();assert.equal(x.requests.length,1);
 online=true;await p.refresh();
 assert.equal(p.$('nextShiftBtn').disabled,false);assert.match(p.step(),/2 av 3/);
 assert.match(p.status(),/bekräftat/);assert.equal(p.error(),'');
 assert.equal(x.requests.length,1);
});

test('a refresh started before an acknowledged write cannot temporarily undo the display',async t=>{
 const x=await setup(t);let release;
 const p=await x.page('leader-a',undefined,undefined,state=>new Promise(r=>release=()=>r(state)));
 const old=p.refresh();await waitFor(()=>release);
 p.click();await waitFor(()=>p.step().includes('2 av 3'));
 release();await old;
 assert.match(p.step(),/2 av 3/);assert.equal(x.stored[0].Genomfört,true);
});

test('a stale network failure before a confirmed save does not claim the current match is offline',async t=>{
 const x=await setup(t);let fail;
 const a=await x.page('leader-a',undefined,undefined,()=>new Promise((_resolve,reject)=>{fail=reject}));
 const pending=a.refresh();await waitFor(()=>fail);
 a.click();await waitFor(()=>a.step().includes('2 av 3'));
 fail(TypeError('Synthetic older failure'));await pending;
 assert.equal(a.$('matchConnectionStatus').textContent,'Synkad');
 assert.equal(x.writes.length,1);
});

test('opposite shift commands from two leaders are serialized but the last command wins',async t=>{
 const x=await setup(t);
 const stale=await x.page('leader-a');
 const leader=await x.page('leader-b');
 leader.click();await waitFor(()=>x.stored[0].Genomfört);await tick();
 await leader.refresh();
 leader.$('prevShiftBtn').click();
 stale.click();
 await waitFor(()=>x.requests.length===3);await tick();
 assert.deepEqual(x.requests.map(r=>[r.token,r.id,r.body.done]),[['Bearer leader-b',101,true],['Bearer leader-b',101,false],['Bearer leader-a',101,true]]);
 assert.deepEqual(x.writes,[{id:101,Genomfört:true},{id:101,Genomfört:false},{id:101,Genomfört:true}]);assert.equal(x.stored.length,3);assert.equal(x.stored[0].Genomfört,true);
});

test('lost reply when undoing a shift confirms the removed mark without replaying',async t=>{
 const x=await setup(t);x.stored[0].Genomfört=true;
 const p=await x.page('leader-a',()=>{throw TypeError('Synthetic response lost');});
 assert.match(p.step(),/2 av 3/);
 p.$('prevShiftBtn').click();await waitFor(()=>p.status().includes('bekräftat'));
 assert.match(p.step(),/1 av 3/);assert.equal(x.stored[0].Genomfört,false);
 assert.deepEqual(x.writes,[{id:101,Genomfört:false}]);assert.equal(x.requests.length,1);
});

test('completing the final shift does not show a finished match until the reply',async t=>{
 const x=await setup(t);x.stored[0].Genomfört=true;x.stored[1].Genomfört=true;
 let release;
 const p=await x.page('leader-a',resp=>new Promise(r=>release=()=>r(resp)));
 p.click();await waitFor(()=>release);
 assert.equal(p.$('matchFinishedPanel').hidden,true);
 assert.match(p.status(),/Sparar byte 3/);
 release();await waitFor(()=>!p.$('matchFinishedPanel').hidden);
 assert.equal(p.status(),'');assert.equal(x.requests.length,1);
});

test('two leaders converge on the same shift after one loses its connection following a write',async t=>{
 const x=await setup(t);let online=true,dropNext=false;
 const a=await x.page('leader-a',response=>{
  if(dropNext){dropNext=false;online=false;throw TypeError('Synthetic response lost after write');}
  return response;
 },()=>{if(!online)throw TypeError('Synthetic offline');},state=>{
  if(!online)throw TypeError('Synthetic offline');return state;
 });
 const b=await x.page('leader-b');
 assert.match(a.step(),/1 av 3/);assert.match(b.step(),/1 av 3/);
 a.click();await waitFor(()=>a.step().includes('2 av 3'));
 await b.refresh();assert.match(b.step(),/2 av 3/);
 dropNext=true;
 a.click();await waitFor(()=>a.status().includes('kunde inte bekräftas'));
 assert.match(a.step(),/2 av 3/);assert.equal(a.$('nextShiftBtn').disabled,true);
 await b.refresh();assert.match(b.step(),/3 av 3/);assert.equal(b.error(),'');
 a.click();await tick();assert.equal(x.requests.length,2,'offline double tap cannot send a third write');
 online=true;await a.refresh();await b.refresh();
 assert.match(a.step(),/3 av 3/);assert.match(b.step(),/3 av 3/);
 assert.equal(a.$('nextShiftBtn').disabled,false);assert.equal(a.error(),'');
 assert.deepEqual(x.writes,[{id:101,Genomfört:true},{id:102,Genomfört:true}]);
 assert.equal(x.requests.length,2,'reconnect verifies by reading only');
 assert.equal(x.stored.length,3);assert.equal(x.stored[2].Genomfört,false);
});

test('a passive leader keeps the last confirmed shift and shows Synkad only after a fresh read',async t=>{
 const x=await setup(t);let online=false,release;
 const a=await x.page('leader-a');
 const b=await x.page('leader-b',undefined,undefined,state=>{
  if(!online)throw TypeError('Synthetic offline');
  return new Promise(resolve=>{release=()=>resolve(state)});
 });
 const badge=()=>b.$('matchConnectionStatus').textContent;
 assert.equal(badge(),'Synkad');
 await b.refresh();
 assert.equal(badge(),'Ingen kontakt. Visar senast bekräftade byte.');
 assert.equal(b.$('matchConnectionStatus').dataset.state,'stale');
 assert.equal(a.$('matchConnectionStatus').textContent,'Synkad');
 assert.match(b.step(),/1 av 3/);
 a.click();await waitFor(()=>a.step().includes('2 av 3'));
 assert.equal(x.writes.length,1);
 online=true;const resync=b.refresh();await waitFor(()=>release);
 assert.equal(badge(),'Ingen kontakt. Visar senast bekräftade byte.','connecting is not the same as synced');
 assert.match(b.step(),/1 av 3/);
 release();await resync;
 assert.match(b.step(),/2 av 3/);
 assert.equal(badge(),'Synkad');
 assert.equal(b.$('matchConnectionStatus').dataset.state,'synced');
 assert.deepEqual(x.writes,[{id:101,Genomfört:true}]);
 assert.equal(x.requests.length,1,'status and reconnect must not write');
});
