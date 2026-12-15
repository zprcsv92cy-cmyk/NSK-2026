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
