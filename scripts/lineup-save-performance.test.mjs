import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const db=readFileSync(new URL('../db.js',import.meta.url),'utf8');
const slice=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
const lineup=slice('  async function saveLaguppstallningMatchConfigInternal','  async function compareConflictedLineup');
const validation=slice('  async function validateUniquePlayersPerMatch(','  function buildShiftSchedule(');
function fixture({opposing=[],played=false}={}){
 const calls=[],writes=[],messages={};
 const current={id:101,lag_no:1,match_no:3,goalie_player_id:1};
 const config={id:102,lag_no:2,match_no:3,goalie_player_id:5};
 const base={initial:true};
 const context={DB:{
  async getMatchViewSnapshot(...args){calls.push(['snapshot',...args]);return {configs:[current,config],config:current,shifts:played?[{id:7,done:true}]:[]};},
  listPoolTeamMatchConfigs(){throw Error('duplicated match configuration read');},
  getPoolTeamMatchConfig(){throw Error('duplicated current match read');},
  listShiftSchema(){throw Error('duplicated shift read');},
  async getLineup(id){calls.push(['lineup',id]);return id===102?opposing:[{person_type:'player',person_id:2}];},
  async saveFullLineup(...args){writes.push(args);return {base:{saved:true}};},
  async saveMatchInfo(body){writes.push(body);return {base:{saved:true}};}
 },cleanUUID:x=>String(x),lineupBases:new Map([['10:1:3',base]]),lineupBaseKey:(...xs)=>xs.join(':'),lineupIncomplete:false,lineupSaveFailed:false,
 byId:()=>({value:'3'}),sessionStorage:{getItem:key=>key==='nsk2_pool_id'?'10':'1'},
 setText:(k,v)=>messages[k]=v,async regenerateShiftSchemaFor(){}};
 vm.runInNewContext('const pendingLineupShiftBuilds=new Set();'+validation+lineup+';globalThis.save=saveLaguppstallningMatchConfigInternal;',context);
 const draft={poolId:'10',lagNo:'1',matchNo:'3',goalie:'1',playerCount:1,players:['2'],coachIds:[],startTime:'10:00',opponent:'Away',plan:'Plan 1'};
 return {context,calls,writes,messages,base,draft};
}

test('lineup saving uses one fresh configuration and shift snapshot without replacing the editor concurrency base',async()=>{
 const x=fixture();
 await x.context.save(false,x.draft);
 assert.deepEqual(JSON.parse(JSON.stringify(x.calls)),[['snapshot','10','1','3',{includePool:false}],['lineup',102]]);
 assert.equal(x.writes.length,1);
 assert.equal(x.writes[0][3],x.base);
 assert.equal(x.context.lineupBases.get('10:1:3').saved,true);
});

test('fresh opposing entries still block an invalid lineup before any change',async()=>{
 const x=fixture({opposing:[{person_type:'player',person_id:2}]});
 await x.context.save(false,x.draft);
 assert.equal(x.writes.length,0);
 assert.equal(x.context.lineupIncomplete,true);
 assert.match(x.messages.lineupMsg,/spelare/i);
});

test('completed match uses the same snapshot but checks actual saved players before metadata only write',async()=>{
 const x=fixture({played:true});
 await x.context.save(false,x.draft);
 assert.equal(x.calls.filter(c=>c[0]==='snapshot').length,1);
 assert.ok(x.calls.some(c=>c[0]==='lineup'&&c[1]===101));
 assert.equal(x.writes.length,1);
 assert.equal(x.writes[0].base,x.base);
 assert.equal(x.writes[0].opponent,'Away');
});

test('lineup preflight bypasses pool data and unrelated calendar state even on the legacy API',async()=>{
 for(const unsupported of [false,true]){
  const requests=[];
  const window={Auth:{getToken:()=> 'session'},APP_CONFIG:{API_URL:'https://test',REQUIRE_SCOPED_COLLECTION_READS:true,POOL_REMOVAL_STATE_ENABLED:true}};
  const rows={
   lag:[{id:11,Namn:'NSK Team 18','Säsong':'2026'}],
   matchkonfiguration:[{id:100,Poolspel:[{id:10}],Lagnummer:1,Matchnummer:2,Motståndare:'Away'}],
   bytesschema:[]
  };
  const fetch=async input=>{
   const u=new URL(input),table=u.pathname.split('/').pop();requests.push(table);
   assert.equal(u.searchParams.has('pool_state'),false);
   if(table==='match-view-snapshot')return unsupported?Response.json({}, {status:404}):Response.json({ok:true,pool:{id:10},teamId:11,configs:rows.matchkonfiguration,shifts:[]});
   assert.ok(rows[table],table);
   return Response.json({ok:true,results:rows[table]});
  };
  vm.runInNewContext(db,{window,fetch,URL,URLSearchParams});
  const result=await window.DB.getMatchViewSnapshot(10,1,2,{includePool:false});
  assert.equal(result.config.opponent,'Away');
  assert.equal(result.pool,null);
  assert.deepEqual(requests.sort(),(unsupported?['match-view-snapshot','lag','matchkonfiguration','bytesschema']:['match-view-snapshot']).sort());
 }
});

test('later save reads a fresh scoped source and keeps the original compare-and-swap base',async()=>{
 const x=fixture();
 const fresh={pool:{period_time:15},sourceRow:{id:101},lineup:[{person_type:'player',person_id:2}],shifts:[]};
 const steps=[];
 x.context.DB.getSavedLineupShiftSource=async (...args)=>{
  assert.deepEqual(args.slice(0,3),['10','1','3']);
  assert.equal(x.writes.length,1,'post-save read is not prefetched');
  steps.push('fresh');return fresh;
 };
 x.context.regenerateShiftSchemaFor=async (...args)=>{
  steps.push('build');assert.equal(args[3],fresh.shifts);assert.equal(args[5].source,fresh);
 };
 await x.context.save(false,x.draft);
 assert.deepEqual(steps,['fresh','build']);
 assert.equal(x.writes[0][3],x.base);
});

test('if a shift finishes during the lineup save, later regeneration does not overwrite the schedule',async()=>{
 const x=fixture();
 x.context.DB.getSavedLineupShiftSource=async()=>({shifts:[{id:7,done:true}]});
 let rebuilds=0;x.context.regenerateShiftSchemaFor=async()=>{rebuilds++;};
 await x.context.save(false,x.draft);
 assert.equal(x.writes.length,1);
 assert.equal(rebuilds,0);
 assert.match(x.messages.appError,/Bytesschemat ändrades inte/);
});

test('fresh source skips calendar state, scopes lineup to the saved match, and rejects a session change',async()=>{
 for(const mode of ['scoped','legacy','finished','switched','missing']){
  const calls=[];let session='signed-in';
  const pool={id:10,Lag:[{id:11}],Periodtid:15,'Antal lag':1,'Antal matcher':4};
  const config={id:103,Poolspel:[{id:10}],Lagnummer:1,Matchnummer:3};
  const shift={id:50,Poolspel:[{id:10}],Lagnummer:1,Matchnummer:3,Bytenummer:1,Periodnummer:1,Genomfört:true};
  const row={id:500,Matchkonfiguration:[{id:103}],Poolspel:[{id:10}],Persontyp:'Spelare','Person-ID':2,Sorteringsordning:1};
  const window={Auth:{getToken:()=>session},APP_CONFIG:{API_URL:'https://test',REQUIRE_SCOPED_COLLECTION_READS:true,POOL_REMOVAL_STATE_ENABLED:true}};
  const fetch=async (input,options={})=>{
   const url=new URL(input),table=url.pathname.split('/').pop();calls.push(table);
   assert.equal(new Headers(options.headers).get('authorization'),'Bearer signed-in');
   if(table==='match-view-snapshot'){
    assert.equal(url.searchParams.has('pool_state'),false);
    assert.deepEqual([...url.searchParams],[['pool_id','10'],['lag_no','1'],['match_no','3']]);
    return mode==='legacy'?Response.json({}, {status:404}):Response.json({ok:true,pool,teamId:11,configs:mode==='missing'?[]:[config],shifts:mode==='finished'?[shift]:[]});
   }
   if(table==='laguppstallningar'){
    assert.equal(url.searchParams.get('team_id'),'11');
    assert.equal(url.searchParams.get('match_config_id'),'103');
    if(mode==='switched')session='different';
    return Response.json({ok:true,results:[row]});
   }
   assert.equal(mode,'legacy','no general-purpose reads on the supported route');
   if(table==='training')return Response.json({ok:true,states:[]});
   const results={lag:[{id:11,Namn:'NSK Team 18','Säsong':'2026'}],poolspel:[pool],matchkonfiguration:[config],bytesschema:[]};
   assert.ok(results[table]);return Response.json({ok:true,results:results[table]});
  };
  vm.runInNewContext(db,{window,fetch,URL,URLSearchParams,Headers});
  const read=window.DB.getSavedLineupShiftSource(10,1,3);
  if(mode==='switched'||mode==='missing'){
   await assert.rejects(read,/ändrades|kunde inte läsas/);continue;
  }
  const source=await read;
  assert.equal(source.sourceRow.id,103);
  assert.equal(source.pool.period_time,15);
  if(mode==='finished'){assert.equal(source.shifts[0].done,true);assert.deepEqual(calls,['match-view-snapshot']);}
  else {assert.equal(source.lineup[0].person_id,2);if(mode==='scoped')assert.deepEqual(calls,['match-view-snapshot','laguppstallningar']);}
 }
});

test('fresh scoped post-save reads run concurrently and only use the row in the verified match',async()=>{
 const calls=[];let releaseSnapshot;
 const snapshotWait=new Promise(resolve=>{releaseSnapshot=resolve;});
 const window={Auth:{getToken:()=> 'signed-in'},APP_CONFIG:{API_URL:'https://test',REQUIRE_SCOPED_COLLECTION_READS:true}};
 const fetch=async input=>{
  const url=new URL(input),table=url.pathname.split('/').pop();
  if(table==='match-view-snapshot'){
   calls.push('snapshot');await snapshotWait;
   return Response.json({ok:true,pool:{id:10,Lag:[{id:11}],Periodtid:15},teamId:11,configs:[{id:104,Poolspel:[{id:10}],Lagnummer:1,Matchnummer:3}],shifts:[]});
  }
  assert.equal(table,'laguppstallningar');
  const id=Number(url.searchParams.get('match_config_id'));calls.push(id);
  assert.equal(url.searchParams.get('team_id'),'11');
  return Response.json({ok:true,results:[{id:500,Matchkonfiguration:[{id}],Poolspel:[{id:10}],Persontyp:'Spelare','Person-ID':id,Sorteringsordning:1}]});
 };
 vm.runInNewContext(db,{window,fetch,URL,URLSearchParams});
 const read=window.DB.getSavedLineupShiftSource(10,1,3,{configId:103,team:11});
 assert.deepEqual(calls,['snapshot',103],'the lineup read starts before the snapshot returns');
 releaseSnapshot();
 const source=await read;
 assert.deepEqual(calls,['snapshot',103,104]);
 assert.equal(source.lineup[0].person_id,104,'a stale row cannot be used to rebuild a new row’s schedule');
});
