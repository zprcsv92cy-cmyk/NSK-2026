import test from 'node:test';
import assert from 'node:assert/strict';
import {readPersonallyAuthorizedTeamCollection} from './production-team-collection-read.js';
import prod from './production-api-v42-reference.js';

const teams=[{id:11,Namn:'NSK Team 18','Säsong':'2026'},{id:22,Namn:'NSK Testlag 2','Säsong':'2026'}];
const actor={user:{id:'u1'},memberships:[{team_id:'NSK Team 18',role:'coach'}],permissions:['read']};
const link=id=>[{id}];
const pool=(id,Lag,n)=>({id,Lag,'Antal lag':n,Bytestid:60});
const row=(id,Poolspel,Lagnummer,Matchnummer)=>({id,Poolspel,Lagnummer,Matchnummer});
const data={
  poolspel:[pool(50,[{id:11},{id:22}],2),pool(51,link(22),1),pool(52,link(11),2)],
  matchkonfiguration:[row(10,link(50),1,3),row(11,link(50),1,2),row(12,link(50),2,3),row(13,link(51),1,3),row(14,[{id:50},{id:51}],1,3),row(15,link(52),2,3)],
  bytesschema:[row(20,link(50),1,3),row(21,link(50),1,2),row(22,link(50),2,3),row(23,link(51),1,3),row(24,[{id:50},{id:51}],1,3),row(25,link(52),2,3)]
};
const request=(path='/api/match-view-snapshot?pool_id=50&lag_no=1&match_no=3&pool_state=1',token='a'.repeat(64),method='GET')=>
  new Request('https://unit.test'+path,{method,headers:token?{Authorization:'Bearer '+token}:{}});
const makeDeps=(identity=actor,calls=[])=>({
  verifyPersonalSession:async()=>{calls.push('session');return identity;},
  listTrustedTeams:async()=>{calls.push('team');return teams;},
  readRows:async(name,scope)=>{calls.push([name,scope]);return data[name];},
  readPoolState:async id=>{calls.push(['pool-state',id]);return {poolId:id,removed:true};}
});
const get=(r,deps)=>readPersonallyAuthorizedTeamCollection(r,{},deps);
test('batch matches three previously authorized collections and state',async()=>{
  const calls=[];
  const result=await get(request(),makeDeps(actor,calls));
  assert.equal(result.status,200);
  assert.match(result.headers.get('cache-control'),/no-store/);
  const batch=await result.json();
  const old=await Promise.all([
    '/api/poolspel?team_id=11',
    '/api/matchkonfiguration?team_id=11&pool_id=50',
    '/api/bytesschema?team_id=11&pool_id=50&lag_no=1&match_no=3'
  ].map(path=>get(request(path),makeDeps()).then(r=>r.json()).then(b=>b.results)));
  assert.deepEqual(batch.pool,old[0].find(x=>x.id===50));
  assert.deepEqual(batch.configs,old[1]);
  assert.deepEqual(batch.shifts,old[2]);
  assert.deepEqual(batch.configs.map(x=>x.id),[10,11]);
  assert.deepEqual(batch.shifts.map(x=>x.id),[20]);
  assert.deepEqual(batch.poolState,{poolId:50,removed:true});
  assert.equal(batch.teamId,11);
  assert.deepEqual(calls,['session','team',['poolspel',undefined],['matchkonfiguration',{pool_id:50}],['bytesschema',{pool_id:50,lag_no:1,match_no:3}],['pool-state',50]]);
});

test('scopes of shared, foreign and single-owner pools match existing routes',async()=>{
  for(const [poolId,lag,shifts,configs,hasPool] of [[50,2,[],[10,11],true],[51,1,[],[],false],[52,2,[25],[15],true]]){
    const res=await get(request('/api/match-view-snapshot?pool_id='+poolId+'&lag_no='+lag+'&match_no=3'),makeDeps());
    const body=await res.json();
    assert.equal(res.status,200);
    assert.deepEqual(body.shifts.map(x=>x.id),shifts);
    assert.deepEqual(body.configs.map(x=>x.id),configs);
    assert.equal(!!body.pool,hasPool);
    assert.equal(body.poolState,null);
  }
});

test('batch denies missing or invalid sessions and actors without the active team read grant',async()=>{
  const cases=[
    [request(undefined,null),actor,401,[]],
    [request(),null,401,['session']],
    [request(),{...actor,permissions:[]},403,['session','team']],
    [request(),{...actor,memberships:[{team_id:'NSK Testlag 2',role:'coach'}]},403,['session','team']]
  ];
  for(const [req,user,status,expectedCalls] of cases){
    const calls=[];
    assert.equal((await get(req,makeDeps(user,calls))).status,status);
    assert.deepEqual(calls,expectedCalls);
  }
});

test('read-only route rejects malformed match scopes and returns no partial reply when dependencies fail',async()=>{
  const base='/api/match-view-snapshot?pool_id=50&lag_no=1&match_no=3';
  for(const path of [base+'&match_no=2',base+'&team_id=11',base+'&pool_state=0','/api/match-view-snapshot?pool_id=50']){
    const calls=[];
    assert.equal((await get(request(path),makeDeps(actor,calls))).status,400);
    assert.deepEqual(calls,[]);
  }
  assert.equal((await get(request(base,undefined,'POST'),makeDeps())).status,405);
  const failed=await get(request(),{...makeDeps(),readRows:async table=>table==='bytesschema'?null:data[table]});
  assert.equal(failed.status,503);
  assert.deepEqual(Object.keys(await failed.json()).sort(),['error','ok']);
});

test('production router dispatches the new path to the authenticated guard',async()=>{
  const res=await prod.fetch(request(undefined,null),{});
  assert.equal(res.status,401);
  assert.equal((await res.json()).error,'Personlig inloggning krävs');
});

test('production Worker uses one identity, team and pool read with scoped Baserow queries',async()=>{
  const original=globalThis.fetch;
  const tables={1255083:teams,1255101:data.poolspel,1255157:data.matchkonfiguration,1255115:data.bytesschema};
  const calls=[],queries=[];
  const AUTH_DB={prepare(sql){return {bind(...args){return {
    async first(){
      queries.push([sql,args]);
      if(sql.includes('auth_sessions'))return {id:'u1',display_name:'Test',is_global_admin:0};
      assert.match(sql,/FROM svenskalag_calendar_events WHERE team_id=\? AND event_key=\?/);
      assert.deepEqual(args,['NSK Team 18','nsk-pool-state:50']);
      return {event_json:JSON.stringify({poolId:50,removed:true})};
    },
    async all(){
      assert.ok(sql.includes('auth_team_memberships')||sql.includes('auth_user_permissions'));
      return sql.includes('auth_team_memberships')?{results:actor.memberships}:{results:[{permission:'read'}]};
    }
  };}};}};
  globalThis.fetch=async (input,init)=>{
    const u=new URL(input),id=Number(u.pathname.match(/\/table\/(\d+)\//)?.[1]);
    assert.equal(u.origin,'https://api.baserow.io');
    assert.equal(init.headers.Authorization,'Token fake-test-credential');
    assert.ok(Object.hasOwn(tables,id));
    calls.push([id,u.searchParams.get('filters')?JSON.parse(u.searchParams.get('filters')).filters:null]);
    return Response.json({results:tables[id],next:null});
  };
  try{
    const origin='https://nsk18.pages.dev', input=request();
    const res=await prod.fetch(new Request(input.url,{headers:{Authorization:input.headers.get('authorization'),Origin:origin}}),
      {NSK_PAGES_MIGRATION_ENABLED:'true',NSK_ENABLE_SHARED_TRAINING:'true',BASEROW_TOKEN:'fake-test-credential',AUTH_DB});
    assert.equal(res.status,200);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'),origin);
    const body=await res.json();
    assert.deepEqual(body.configs.map(x=>x.id),[10,11]);
    assert.deepEqual(body.shifts.map(x=>x.id),[20]);
    assert.deepEqual(body.poolState,{poolId:50,removed:true});
    assert.equal(queries.filter(([sql])=>sql.includes('auth_sessions')).length,1);
    assert.deepEqual(calls,[
      [1255083,null],[1255101,null],
      [1255157,[{field:'Poolspel',type:'link_row_has',value:'50'}]],
      [1255115,[{field:'Poolspel',type:'link_row_has',value:'50'},{field:'Lagnummer',type:'equal',value:'1'},{field:'Matchnummer',type:'equal',value:'3'}]]
    ]);
  }finally{globalThis.fetch=original;}
});
