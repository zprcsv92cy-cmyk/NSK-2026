import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../db.js',import.meta.url),'utf8');
const token='a'.repeat(64);
const link=id=>[{id}];
const team={id:11,Namn:'NSK Team 18','Säsong':'2026'};
const pool={id:51,Lag:link(11),Namn:'Pool test',Plats:'NSK Arena',Datum:'2026-12-19',Aktiv:true,Status:{value:'Planerat'},'Antal lag':2,'Antal matcher':5,Periodtid:15,Bytestid:60,Perioder:2,'Spelare på plan':3,nsk_pending_matches:[{lag_no:2,match_no:3}],nsk_calendar_imported:true};
const state={poolId:51,removed:false,scheduleEdited:true};
const configs=[{id:12,Poolspel:link(51),Lagnummer:2,Matchnummer:3,Starttid:'12:00',Motståndare:'NSK',Målvakt:link(99),'Antal spelare':4,'Spelare på plan':link(49)},{id:11,Poolspel:link(51),Lagnummer:1,Matchnummer:1}];
const shifts=[{id:77,Poolspel:link(51),Lagnummer:2,Matchnummer:3,Bytenummer:2,Genomfört:true},{id:76,Poolspel:link(51),Lagnummer:2,Matchnummer:3,Bytenummer:1,Periodnummer:1,'Tid kvar':'12:00','Spelare på plan':link(49)}];
const snapshot=()=>Response.json({ok:true,pool,teamId:11,configs,shifts,poolState:state});
function fixture(batch=snapshot,opts={}){
  const paths=[];
  let activeTeam='NSK Team 18', currentToken=token, now=0;
  const window={Auth:{getToken:()=>currentToken,activeTeam:()=>activeTeam},APP_CONFIG:{API_URL:'https://unit.test',REQUIRE_SCOPED_COLLECTION_READS:true,POOL_REMOVAL_STATE_ENABLED:true,...opts}};
  const fetch=async (url,options)=>{
    const u=new URL(url);
    paths.push({path:u.pathname,params:Object.fromEntries(u.searchParams),options});
    assert.equal(options.cache,'no-store');
    if(u.pathname==='/api/match-view-snapshot')return batch();
    if(u.pathname==='/api/training')return Response.json({ok:true,states:[state]});
    const rows={'/api/lag':[team],'/api/poolspel':[pool],'/api/matchkonfiguration':configs,'/api/bytesschema':shifts}[u.pathname];
    assert.ok(rows,u.pathname);
    return Response.json({ok:true,results:rows,next:null});
  };
  vm.runInNewContext(source,{window,fetch,URL,URLSearchParams,Date:{now:()=>now}});
  return {db:window.DB,paths,auth({teamId=activeTeam,sessionToken=currentToken}={}){activeTeam=teamId;currentToken=sessionToken;},advance(n){now+=n;}};
}
const plain=x=>JSON.parse(JSON.stringify(x));
test('one scoped GET returns exact existing pool, selected and all configs, and sorted shift payloads',async()=>{
  const {db,paths}=fixture();
  const actual=await db.getMatchViewSnapshot('51','2','3');
  assert.equal(paths.length,1);
  assert.deepEqual(plain(paths[0]),{path:'/api/match-view-snapshot',params:{pool_id:'51',lag_no:'2',match_no:'3',pool_state:'1'},options:{cache:'no-store',headers:{Authorization:'Bearer '+token}}});
  const old=await Promise.all([db.getPool('51'),db.listPoolTeamMatchConfigs('51'),db.getPoolTeamMatchConfig('51','2','3'),db.listShiftSchema('51','2','3')]);
  assert.deepEqual(plain(actual),plain({pool:old[0],configs:old[1],config:old[2],shifts:old[3]}));
  assert.equal(actual.pool.schedule_edited,true);
  assert.equal(actual.pool.period_time,15);
  assert.deepEqual(plain(actual.shifts.map(s=>s.id)),[76,77]);
  paths.length=0;
  await db.getMatchViewSnapshot(51,2,3);
  assert.deepEqual(paths.map(x=>x.path),['/api/match-view-snapshot']);
});

for(const status of [404,403]){
  test('legacy route '+status+' falls back temporarily to guarded reads',async()=>{
    const {db,paths,advance}=fixture(()=>Response.json({ok:false,error:'Behörighetskontrollerad läsning krävs'},{status}));
    const first=await db.getMatchViewSnapshot(51,2,3);
    assert.equal(first.config.id,12);
    assert.equal(paths[0].path,'/api/match-view-snapshot');
    assert.ok(paths.some(x=>x.path==='/api/bytesschema'&&x.options.headers.Authorization==='Bearer '+token));
    assert.deepEqual(paths.filter(x=>x.path==='/api/lag').length,1);
    paths.length=0;
    await db.getMatchViewSnapshot(51,2,3);
    assert.ok(paths.every(x=>x.path!=='/api/match-view-snapshot'));
    advance(60001);
    paths.length=0;
    await db.getMatchViewSnapshot(51,2,3);
    assert.equal(paths[0].path,'/api/match-view-snapshot');
  });
}

test('permission failures and service failures never fall back to another read',async()=>{
  for(const status of [401,403,503]){
    const {db,paths}=fixture(()=>Response.json({ok:false,error:'Saknar läsbehörighet'},{status}));
    await assert.rejects(db.getMatchViewSnapshot(51,2,3),new RegExp(String(status)));
    assert.equal(paths.length,1);
  }
});

test('rejects results if session or active team changes mid-request',async()=>{
  for(const change of [{sessionToken:'b'.repeat(64)},{teamId:'NSK Testlag 2'}]){
    let release;
    const {db,auth,paths}=fixture(()=>new Promise(r=>{release=r;}));
    const request=db.getMatchViewSnapshot(51,2,3);
    auth(change);release(snapshot());
    await assert.rejects(request,/Inloggningen eller lagvalet ändrades/);
    assert.equal(paths.length,1);
  }
});

test('when collection batching is disabled the original routes remain usable',async()=>{
  const {db,paths}=fixture(snapshot,{REQUIRE_SCOPED_COLLECTION_READS:false,POOL_REMOVAL_STATE_ENABLED:false});
  assert.equal((await db.getMatchViewSnapshot(51,2,3)).config.id,12);
  assert.ok(paths.every(x=>x.path!=='/api/match-view-snapshot'));
});
