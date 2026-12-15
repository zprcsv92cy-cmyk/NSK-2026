import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectSwap, planSwap, swapRevision} from '../worker/pool-shift-swap.mjs';
import {poolSwapData} from './pool-swap-fixture.mjs';
const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');

test('Byt plats previews minutes and applies only selected eligible matches through the DB client',async t=>{
 const x=poolSwapData(), writes=[], started=[];
 const pool={id:10,active:true,teams:1,matches:4,players_on_field:2,periods:1,period_time:1,sub_time:20,pool_date:x.pool.Datum};
 const configs=x.configs.map(c=>({id:c.id,lag_no:c.Lagnummer,match_no:c.Matchnummer,goalie_player_id:9,player_count:c['Antal spelare'],players_on_field:c['Spelare på plan']}));
 const opener=async()=>{
  const dom=new JSDOM(read('bytesschema/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://synthetic.example/bytesschema/',runScripts:'outside-only',pretendToBeVisual:true});
  t.after(()=>dom.window.close());const w=dom.window,$=id=>w.document.getElementById(id);
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  for(const [key,value] of [['nsk2_pool_id','10'],['nsk2_lag_nr','1'],['nsk2_match_no','2']])w.sessionStorage.setItem(key,value);
  w.setInterval=()=>0;
  w.Auth={init:async()=>({}),getSession:()=>({user:{id:'synthetic'}}),getToken:()=> 'synthetic',can:feature=>['lineup','shifts'].includes(feature)};
  w.APP_CONFIG={REQUIRE_PERSONAL_POOL_WRITES:true,REQUIRE_SCOPED_COLLECTION_READS:true};
  w.fetch=async (input,init)=>{
   const url=new URL(input),path=url.pathname;
   if(path==='/api/poolspel/1/shift-swap'&&!init.method)return Response.json({feature:'pool-shift-swap-v1'});
   if(path==='/api/match-view-snapshot')return new Response('',{status:404});
   if(path==='/api/poolspel/10/shift-swap'){
    assert.equal(init.headers.Authorization,'Bearer synthetic');
    const req=JSON.parse(init.body);assert.equal(req.lag_no,1);
    const s=inspectSwap({...x,started}),revision=await swapRevision(s);
    if(req.mode==='inspect')return Response.json({ok:true,revision,players:s.players,matches:s.state.slice(1).map(({no,lock})=>({no,lock}))});
    assert.equal(req.revision,revision);
    const plan=planSwap(s,req.players,req.matches);
    if(req.mode==='preview')return Response.json({ok:true,equal:plan.equal,changes:plan.patches.length,seconds:plan.seconds,compensation:plan.compensation});
    assert.equal(req.mode,'save');assert.ok(plan.equal);
    writes.push(req.matches);
    for(const patch of plan.patches)Object.assign(x.shifts.find(r=>r.id===patch.id),patch);
    return Response.json({ok:true});
   }
   throw Error('Unexpected request '+path);
  };
  w.eval(read('db.js'));
  Object.assign(w.DB,{
   getPool:async()=>pool,listPoolMatchPlan:async()=>configs,listPoolTeamMatchConfigs:async()=>configs,
   listShiftSchema:async(id,lag,no)=>x.shifts.filter(r=>r.Lagnummer===Number(lag)&&r.Matchnummer===Number(no)).map(r=>({id:r.id,shift_no:r.Bytenummer,period_no:r.Periodnummer,time_left:r['Tid kvar'],players_json:r['Spelare på plan'],done:r.Genomfört})),
   listPlayers:async()=>[1,2,3,4,9].map(id=>({id,full_name:'Test '+id})),listCoaches:async()=>[],
   getCoachSelection:async()=>({saved:true,coach_ids:[]}),getPoolMaterial:async()=>({name:'—'})
  });
  w.eval(read('app.js'));await w.NSK2App.init();
  const until=async fn=>{for(let i=0;i<80;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}assert.fail($('shiftSwapStatus').textContent+' '+$('appError').textContent);};
  return {w,$,until};
 };
 const {w,$,until}=await opener();
 started.push(4);
 await until(()=>!$('shiftSwapButton').hidden);$('shiftSwapButton').click();
 const match=n=>w.document.querySelector('#shiftSwapMatches input[value="'+n+'"]');
 await until(()=>!!match(4));
 assert.equal(match(4).disabled,true);assert.equal(match(1),null);
 $('shiftSwapFirst').value='1';$('shiftSwapSecond').value='4';match(2).click();$('shiftSwapPreview').click();
 await until(()=>$('shiftSwapStatus').textContent.includes('även match 3'));
 assert.equal($('shiftSwapSave').disabled,true);assert.equal(writes.length,0);
 match(3).click();$('shiftSwapPreview').click();
 await until(()=>!$('shiftSwapSave').disabled);
 assert.match($('shiftSwapTotals').textContent,/2 min 00 s/);
 $('shiftSwapSave').click();
 await until(()=>$('shiftMsg').textContent.includes('match 2 och match 3'));
 assert.deepEqual(writes,[[2,3]]);
 assert.deepEqual(x.shifts.find(r=>r.id===200)['Spelare på plan'],[3,1]);
 assert.deepEqual(x.shifts.find(r=>r.id===400)['Spelare på plan'],[2,4]);
 assert.equal($('shiftSwapPanel').hidden,true);
 const next=await opener();
 assert.match(next.$('shiftTableWrap').textContent,/Test 1/);
});
