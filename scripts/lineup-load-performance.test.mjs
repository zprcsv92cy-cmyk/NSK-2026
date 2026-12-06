import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
test('match switching starts independent metadata, coach, material and shift reads together',async()=>{
 const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='lineupMatch'?'2':id==='lineupPlayerCount'?'1':'',dataset:{},options:[],dispatchEvent(){}});return nodes.get(id);};
 let release;const gate=new Promise(r=>release=r),started=[];
 const load=async(name,result)=>{started.push(name);await gate;return result;};
 const ctx={window:{},Event,clearTimeout(){},byId:node,sessionStorage:{getItem:k=>k==='nsk2_pool_id'?'10':k==='nsk2_lag_nr'?'1':null},DB:{getPoolTeamMatchConfig:(_p,_l,m)=>load('config'+m,{id:100+Number(m),goalie_player_id:1,player_count:1}),getCoachSelection:()=>load('coaches',{saved:true,coach_ids:[]}),getPoolMaterial:()=>load('material',{name:'—'}),listShiftSchema:()=>load('shifts',[]),getLineup:async()=>[{person_type:'player',person_id:2,sort_order:1}]},setText(){},updateLineupEditControls(){},renderCoachOptions:async()=>{},renderLineupSelectors:async()=>{},safeInt:Number,cleanUUID:v=>String(v||''),updateVisiblePlayers(){},setActiveMatchButton(){},syncGoalieAgainstPlayers(){},syncSelectedPlayersAcrossLineup(){},loadCoachSelectionFromKV:async()=>{},updateCoachEnabledState(){},renderPoolMaterial(){}};
 vm.runInNewContext(section('  async function fillLaguppstallningFormFromSelection()', '  async function validateUniquePlayersPerMatch(')+';globalThis.run=fillLineupData;',ctx);
 const pending=ctx.run();assert.deepEqual(started.sort(),['coaches','config1','config2','material','shifts']);release();await pending;
 started.length=0;
 ctx.DB.getMatchViewSnapshot=(pool,lag,match,options)=>{
  assert.deepEqual([pool,lag,match,options.includePool],['10','1','2',false]);
  return load('snapshot',{config:{id:102,goalie_player_id:1,player_count:1},configs:[{id:101,lag_no:1,match_no:1}],shifts:[]});
 };
 let selectorInput;
 ctx.renderLineupSelectors=(row,configs)=>{selectorInput={row,configs};};
 await ctx.run();
 assert.deepEqual(started.sort(),['coaches','material','snapshot']);
 assert.equal(selectorInput.row.id,102);
 assert.equal(selectorInput.configs[0].id,101);
 let finishMaterial;
 ctx.DB.getPoolMaterial=()=>new Promise(resolve=>{finishMaterial=resolve;});
 const rendered=[];
 ctx.renderPoolMaterial=data=>rendered.push(data);
 await ctx.run();
 assert.equal(ctx.window.__nskLineupLoading,false,'a pending material read does not block the lineup');
 assert.deepEqual(rendered,[]);
 const oldMaterial=finishMaterial;
 await ctx.run();
 oldMaterial({name:'Stale material'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(rendered,[],'the old match must not repaint the material controls');
 const latest={name:'Current material'};
 finishMaterial(latest);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(rendered,[latest]);
 assert.equal(ctx.window.__nskLineupLoading,false);
});
test('resaving an unchanged shift schedule does not issue a write or fetch its known rows again',async()=>{
 let writes=0;
 const expected=[{shift_no:1,period_no:1,time_left:'01:00',players_json:[2]}];
 const ctx={safeInt:(v,d)=>Number(v)||d,DB:{getPool:async()=>({players_on_field:1,periods:1,period_time:1,sub_time:60}),getPoolTeamMatchConfig:async()=>({id:101}),getLineup:async()=>[{person_type:'player',person_id:2,sort_order:1}],listShiftSchema:async()=>{throw Error('Redundant shift read');},saveShiftSchema:async()=>writes++}};
 vm.runInNewContext(section('  function buildShiftSchedule(', '  // Capture the selected match')+';globalThis.run=regenerateShiftSchemaFor;',ctx);
 await ctx.run('10','1','1',expected);assert.equal(writes,0);
 await ctx.run('10','1','1',[{...expected[0],time_left:'00:30'}]);assert.equal(writes,1);
});
test('Match 1 config fetch starts while fresh pool fetch is pending, and read scope ends before write',async()=>{
 const calls=[];let releasePool,scoped=false;
 const pool=new Promise(resolve=>releasePool=resolve);
 const context={safeInt:(v,d)=>Number(v)||d,DB:{
  async withReadSnapshot(read){assert.equal(scoped,false);scoped=true;try{return await read();}finally{scoped=false;}},
  async getPool(){throw Error('fresh pool promise must be reused');},
  async getPoolTeamMatchConfig(){assert.equal(scoped,true);calls.push('config');return {id:101};},
  async getLineup(){assert.equal(scoped,true);calls.push('lineup');return [{person_type:'player',person_id:2,sort_order:1}];},
  async saveShiftSchema(){assert.equal(scoped,false);calls.push('write');}
 }};
 vm.runInNewContext(section('  function buildShiftSchedule(', '  // Capture the selected match')+';globalThis.run=regenerateShiftSchemaFor;',context);
 const pending=context.run('10','1','1',[],pool);
 assert.deepEqual(calls,['config']);
 releasePool({players_on_field:1,periods:1,period_time:1,sub_time:60});
 await pending;
 assert.deepEqual(calls,['config','lineup','write']);
});

test('same-match player exclusions reuse the loaded configurations and retain both roles',async()=>{
 const reads=[];
 const context={cleanUUID:value=>String(value||''),DB:{
  async listPoolTeamMatchConfigs(){throw Error('Configuration was already loaded');},
  async getLineup(id){reads.push(id);return [{person_type:'player',person_id:8}];}
 }};
 vm.runInNewContext(section('  async function getUsedPlayersInSameMatch(', '  async function renderLineupSelectors(')+';globalThis.used=getUsedPlayersInSameMatch;',context);
 const result=await context.used('10','1','2',[
  {id:11,lag_no:1,match_no:2,goalie_player_id:4},
  {id:12,lag_no:2,match_no:2,goalie_player_id:7},
  {id:13,lag_no:2,match_no:1,goalie_player_id:9}
 ]);
 assert.deepEqual(reads,[12]);
 assert.deepEqual([...result],['7','8']);
});
