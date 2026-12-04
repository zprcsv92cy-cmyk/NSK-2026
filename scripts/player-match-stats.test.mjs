import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
test('statistics count completed pools and played shifts, exclude plans and deduplicate by player id and match',async()=>{
 const source=fs.readFileSync(new URL('../db.js',import.meta.url),'utf8');const fn=source.slice(source.indexOf('  async function listPlayerMatchStats'),source.indexOf('  async function listPlayerCoachMap'));
 const config=(id,pool,match,goalie,players)=>({id,Poolspel:[pool],Lagnummer:1,Matchnummer:match,Målvakt:[goalie],'Spelare på plan':players});
 const configs=[config(1,10,1,1,[1,2]),config(2,10,1,2,[2,3]),config(3,20,1,2,[2,1,3]),config(4,20,2,3,[3,1]),config(5,30,1,1,[1,2])];
 const shifts=[{Poolspel:[20],Lagnummer:1,Matchnummer:1,Genomfört:true,'Spelare på plan':[1,1]},{Poolspel:[20],Lagnummer:1,Matchnummer:1,Genomfört:false,'Spelare på plan':[3]}];
 const context={withReadSnapshot:read=>read(),teamId:async()=>18,listPools:async()=>[{id:10,active:false},{id:20,active:true},{id:30,active:false,deleting:true}],listPlayers:async()=>[1,2,3].map(id=>({id,full_name:id<3?'Same name':'Zero'})),rows:async table=>table==='matchkonfiguration'?configs:shifts,first:v=>v?.[0],linked:v=>v||[],num:(v,d)=>Number(v)||d};vm.createContext(context);vm.runInContext(fn+';this.run=listPlayerMatchStats',context);
 const result=JSON.parse(JSON.stringify(await context.run()));assert.deepEqual(result.map(r=>[r.id,r.goalie_matches,r.player_matches,r.total_matches]),[[1,1,1,2],[2,1,1,2],[3,0,0,0]]);
});

test('closing a pool tracked by shifts does not count unplayed matches and preserves old archives without shifts',async()=>{
 const source=fs.readFileSync(new URL('../db.js',import.meta.url),'utf8');const fn=source.slice(source.indexOf('  async function listPlayerMatchStats'),source.indexOf('  async function listPlayerCoachMap'));
 const config=(id,pool,match,lag=1)=>({id,Poolspel:[pool],Lagnummer:lag,Matchnummer:match,Målvakt:[1],'Spelare på plan':[1,2]});
 const shift=(pool,match,done,lag=1)=>({Poolspel:[pool],Lagnummer:lag,Matchnummer:match,Genomfört:done,'Spelare på plan':[2]});
 const configs=[config(1,10,1),config(2,10,1),config(3,10,2),config(4,10,3),config(5,10,1,2),config(6,20,1),config(7,30,1)];
 const shifts=[shift(10,1,true),shift(10,1,true),shift(10,2,false),shift(30,1,false)];
 const pools=[{id:10,active:true,pool_date:'2026-12-01'},{id:20,active:false,pool_date:'2026-11-01'},{id:30,active:false,pool_date:'2026-12-03'}];
 const context={withReadSnapshot:read=>read(),teamId:async()=>18,listPools:async()=>pools,listPlayers:async()=>[1,2].map(id=>({id,full_name:'Test '+id})),rows:async table=>table==='matchkonfiguration'?configs:shifts,first:v=>v?.[0],linked:v=>v||[],num:(v,d)=>Number(v)||d};
 vm.createContext(context);vm.runInContext(fn+';this.stats=listPlayerMatchStats;this.selection=listPoolSelectionStats',context);
 const simple=async()=>JSON.parse(JSON.stringify(await context.stats())).map(r=>[r.id,r.goalie_matches,r.player_matches,r.total_matches]);
 const expected=[[2,0,2,2],[1,2,0,2]];
 assert.deepEqual(await simple(),expected);
 pools[0].active=false;
 assert.deepEqual(await simple(),expected,'fully unchecked, unscheduled and other-lag matches do not appear after closure');
 const selection=JSON.parse(JSON.stringify(await context.selection('2026-12-04')));
 assert.deepEqual(selection.map(r=>[r.id,r.total_matches,r.last_match]),[[2,2,'2026-12-01'],[1,2,'2026-12-01']]);
});
