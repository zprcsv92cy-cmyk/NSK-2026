import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {lineupSnapshot} from '../concurrency-merge.mjs';

const dbSource=readFileSync(new URL('../db.js',import.meta.url),'utf8').replace(
  /const \{lineupSnapshot\}=await import\(new URL\([^;]+\)\);/,
  'const {lineupSnapshot}=testModule;'
);
const config={pool_id:10,lag_no:1,match_no:2,start_time:'10:00',opponent:'Motståndare',plan:'Plan 1',player_count:2,goalie_player_id:1,players_on_field:[1,4,3]};
const row=value=>({id:82,Poolspel:[10],Lagnummer:1,Matchnummer:2,Starttid:value.start_time,Motståndare:value.opponent,Plan:value.plan,'Antal spelare':value.player_count,Målvakt:[1],'Spelare på plan':value.players_on_field});
const people=(players,coaches)=>[...players,...coaches].map((person,i)=>({id:100+i,Poolspel:[10],Matchkonfiguration:[82],Persontyp:{value:i<players.length?'Spelare':'Tränare'},'Person-ID':person,Sorteringsordning:i+1}));
function fixture(){
  let current=row({...config,players_on_field:[1,2,3]}),entries=people([2,3],[7]);
  const check=()=>lineupSnapshot(current,entries),base=check(),writes=[],reads=[];
  const flags={mode:'ok',offline:false,partial:false};
  const window={Auth:{getToken:()=> 'synthetic'},APP_CONFIG:{API_URL:'https://isolated.test',POOL_FLOW_ENABLED:true,REQUIRE_PERSONAL_POOL_WRITES:true,REQUIRE_SCOPED_COLLECTION_READS:true}};
  const fetch=async(uri,init)=>{
    const u=new URL(uri);assert.equal(u.origin,'https://isolated.test');const path=u.pathname;
    if(path==='/api/poolspel/10/lineup'){
      assert(init.signal);assert.equal(init.headers.Authorization,'Bearer synthetic');
      const body=JSON.parse(init.body);writes.push(body);
      const mode=flags.mode;flags.mode='ok';
      if(mode==='deny')return Response.json({ok:false,error:'Synthetic denial'},{status:403});
      if(mode==='before')throw TypeError('Synthetic disconnect before commit');
      if(JSON.stringify(body.base)!==JSON.stringify(check()))return Response.json({ok:false,error:'Laguppställningen ändrades av en annan ledare'},{status:409});
      current=row(body.config);
      if(mode==='partial'){flags.partial=true;throw TypeError('Synthetic partial save');}
      entries=people(body.players,body.coaches);
      if(mode==='after')throw TypeError('Synthetic disconnect after commit');
      if(mode==='offline'){flags.offline=true;throw TypeError('Synthetic disconnect after commit');}
      return Response.json({ok:true,row:current,base:check()});
    }
    reads.push(path);if(flags.offline)throw TypeError('Synthetic offline');
    assert.equal(init.cache,'no-store');
    const data={
      '/api/lag':[{id:18,Namn:'NSK Team 18','Säsong':'2026'}],
      '/api/matchkonfiguration':[current,{...current,id:99,Matchnummer:3}],
      '/api/laguppstallningar':entries,
      '/api/poolspel':[{id:10,Lag:[18],Aktiv:true,nsk_pending_matches:flags.partial?[{lag_no:1,match_no:2}]:[]}]
    };
    assert(data[path],path);
    return Response.json({ok:true,results:data[path]});
  };
  vm.runInNewContext(dbSource,{window,fetch,AbortSignal,testModule:{lineupSnapshot}});
  return {save:(draft=config)=>window.DB.saveFullLineup(draft,[4,3],[7],base),check,flags,writes,reads,
    overwriteOpponent:opponent=>{current.Motståndare=opponent;},
    duplicate:()=>entries.push({...entries[0],id:501})};
}
test('a lost reply after commit confirms the exact match, ordered players and coaches using scoped fresh reads',async()=>{
  const x=fixture();x.flags.mode='after';const result=await x.save();
  assert.equal(result.recovered,true);assert.equal(result.id,82);assert.equal(JSON.stringify(result.base),JSON.stringify(x.check()));
  assert.deepEqual(x.reads,['/api/lag','/api/matchkonfiguration','/api/laguppstallningar','/api/poolspel']);
  assert.equal(x.writes.length,1);
});
test('after reconnection an unconfirmed save is checked before retrying and never sent twice',async()=>{
  const x=fixture();x.flags.mode='offline';
  await assert.rejects(x.save(),e=>e.lineupUnconfirmed===true);
  await assert.rejects(x.save(),e=>e.lineupUnconfirmed===true);
  assert.equal(x.writes.length,1);
  x.flags.offline=false;assert.equal((await x.save()).recovered,true);assert.equal(x.writes.length,1);
});
test('a lost request does not replay until an explicit retry and only against the original base',async()=>{
  const x=fixture();x.flags.mode='before';
  await assert.rejects(x.save(),e=>e.lineupUnconfirmed===true);
  assert.equal(x.writes.length,1);const result=await x.save();
  assert.equal(result.recovered,false);assert.equal(x.writes.length,2);
  assert.deepEqual(x.writes[0].base,x.writes[1].base);
});
test('an intervening second editor is not overwritten',async()=>{
  const x=fixture();x.flags.mode='offline';await assert.rejects(x.save(),e=>e.lineupUnconfirmed===true);
  x.overwriteOpponent('Ändrat av annan ledare');x.flags.offline=false;
  await assert.rejects(x.save(),e=>e.status===409);assert.equal(x.writes.length,1);
  assert.equal(x.check().config.opponent,'Ändrat av annan ledare');
});
test('a distinct new user save after verification uses only the confirmed base',async()=>{
  const x=fixture();x.flags.mode='offline';await assert.rejects(x.save(),e=>e.lineupUnconfirmed===true);
  x.flags.offline=false;const confirmed=x.check();
  const result=await x.save({...config,opponent:'Nytt manuellt val'});
  assert.equal(result.recovered,false);assert.equal(x.writes.length,2);
  assert.deepEqual(x.writes[1].base,confirmed);
});
test('a partial save and indistinguishable duplicate rows cannot be confirmed',async()=>{
  const x=fixture();x.flags.mode='partial';
  await assert.rejects(x.save(),e=>e.lineupUnconfirmed===true);await assert.rejects(x.save(),e=>e.lineupVerifiedConflict===true);
  assert.equal(x.writes.length,1);
  const y=fixture();y.flags.mode='offline';await assert.rejects(y.save(),e=>e.lineupUnconfirmed===true);y.duplicate();y.flags.offline=false;
  await assert.rejects(y.save(),e=>e.status===409);assert.equal(y.writes.length,1);
});
test('an explicit permission denial does not run reconciliation',async()=>{
  const x=fixture();x.flags.mode='deny';await assert.rejects(x.save(),e=>e.status===403);
  assert.deepEqual(x.reads,[]);
});
