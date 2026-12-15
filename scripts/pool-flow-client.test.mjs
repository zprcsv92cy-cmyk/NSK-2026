import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
const source=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
test('queued lineup captures original match and choices before asynchronous save',async()=>{
 const controls={lineupMatch:{value:'1'},lineupGoalie:{value:'5'},lineupPlayerCount:{value:'1'},lineupPlayer1:{value:'6'},lineupCoach:{selectedOptions:[]},lineupStartTime:{value:'10:00'},lineupOpponent:{value:'Away'},lineupPlan:{value:'Plan 1'}},calls=[];
 const context={byId:id=>controls[id],sessionStorage:{getItem:k=>k==='nsk2_pool_id'?'10':'1'},cleanUUID:String,safeInt:Number,setText(){},clearTimeout(){},setTimeout(){return 1},window:{},coachSaveChain:Promise.resolve(),coachSaveFailed:false,console};
 vm.runInNewContext(section('  let lineupSaveChain = Promise.resolve();','  async function saveLaguppstallningMatchConfigInternal')+'\n'+section('  let lineupPendingSnapshot=', '  // Spara varje tränarändring')+'\nasync function saveLaguppstallningMatchConfigInternal(silent,snapshot){calls.push(snapshot);lineupSaveFailed=false;}globalThis.run={queueAutoSaveLineup,flushLineupChanges};',Object.assign(context,{calls}));
 context.run.queueAutoSaveLineup();controls.lineupMatch.value='2';controls.lineupPlayer1.value='7';assert.equal(await context.run.flushLineupChanges(),true);assert.equal(calls[0].matchNo,'1');assert.equal(calls[0].players[0],'6');
});
test('quick taps on different shifts both save, a second tap on same pending shift does not duplicate',async()=>{
 const nodes=new Map([1,2].map(n=>[String(n),{disabled:false,dataset:{shiftId:String(n)},textContent:'',setAttribute(){},removeAttribute(){},classList:{done:false,contains(){return this.done},toggle(k,v){this.done=v}}}])),calls=[],resolvers=[];
 const context={window:{},sessionStorage:{getItem:k=>k==='nsk2_pool_id'?'10':'1'},byId:()=>({value:'1'}),document:{querySelector:q=>nodes.get(/"(\d+)"/.exec(q)[1])},DB:{setShiftDone:async(...args)=>{calls.push(args);await new Promise(resolve=>resolvers.push(resolve));}},setText(){}};
 vm.runInNewContext(section('  let shiftToggleSaving = false;','  // Synkronisera enbart avbockningarna')+';globalThis.toggle=toggleShiftDone;',context);
 const one=context.toggle('1'),two=context.toggle('2');await context.toggle('1');assert.equal(calls.length,2);for(const resolve of resolvers)resolve();await Promise.all([one,two]);assert.equal(nodes.get('1').textContent,'✓');assert.equal(nodes.get('2').textContent,'✓');
});
test('Match 1 fills only untouched matches and keeps their independent match information',async()=>{
 const configs={1:{id:101,goalie_player_id:1},2:{id:102,start_time:'12:00',opponent:'Second',plan:'Plan 2'},3:{id:103,goalie_player_id:8}},lineups={101:[{person_type:'player',person_id:2,sort_order:1}],102:[],103:[{person_type:'player',person_id:9,sort_order:1}]},writes=[];
 const ctx={lineupBases:new Map(),pendingLineupShiftBuilds:new Set(),lineupBaseKey:(...ids)=>ids.join(':'),sessionStorage:{getItem:k=>k==='nsk2_pool_id'?'10':'1'},byId:()=>({value:'1'}),setText(){},lineupIncomplete:false,lineupSaveFailed:false,validateUniquePlayersPerMatch:async()=>'',regenerateShiftSchemaFor:async()=>[],DB:{listShiftSchema:async()=>[],saveFullLineup:async(...a)=>writes.push(a),getPool:async()=>({matches:3}),getPoolTeamMatchConfig:async(p,l,m)=>configs[m],getLineup:async id=>lineups[id],saveCoachSelection:async()=>{}}};
 vm.runInNewContext(section('  async function saveLaguppstallningMatchConfigInternal','  async function initLaguppstallningPage')+';globalThis.save=saveLaguppstallningMatchConfigInternal',ctx);
 await ctx.save(false,{poolId:'10',lagNo:'1',matchNo:'1',goalie:'1',playerCount:1,players:['2'],coachIds:[],startTime:'10:00',opponent:'First',plan:'Plan 1'});assert.equal(writes.length,2);assert.equal(writes[1][0].match_no,2);assert.equal(writes[1][0].start_time,'12:00');assert.equal(writes[1][0].opponent,'Second');assert.equal(writes[1][0].goalie_player_id,1);assert.equal(ctx.lineupSaveFailed,false);
});
test('unfinished lineup saves metadata independently and blocks moving forward',async()=>{let info;const ctx={lineupBases:new Map(),pendingLineupShiftBuilds:new Set(),lineupBaseKey:(...ids)=>ids.join(':'),sessionStorage:{getItem:k=>k==='nsk2_pool_id'?'10':'1'},byId:()=>({value:'1'}),setText(){},lineupIncomplete:false,lineupSaveFailed:false,DB:{saveMatchInfo:async data=>{info=data;}}};vm.runInNewContext(section('  async function saveLaguppstallningMatchConfigInternal','  async function initLaguppstallningPage')+';globalThis.save=saveLaguppstallningMatchConfigInternal',ctx);await ctx.save(false,{poolId:'10',lagNo:'1',matchNo:'1',goalie:'1',playerCount:3,players:['2','',''],coachIds:[],startTime:'10:00',opponent:'Away',plan:'Plan 1'});assert.equal(info.opponent,'Away');assert.equal(ctx.lineupIncomplete,true);});

test('Match 1 inheritance skips completed shifts and custom lineups without writing them',async()=>{
 const configs={2:{id:102,goalie_player_id:null},3:{id:103,goalie_player_id:8},4:{id:104,goalie_player_id:null}},writes=[],regenerated=[];
 const ctx={lineupBases:new Map(),pendingLineupShiftBuilds:new Set(),lineupBaseKey:(...ids)=>ids.join(':'),sessionStorage:{getItem:k=>k==='nsk2_pool_id'?'10':'1'},byId:()=>({value:'1'}),setText(){},lineupIncomplete:false,lineupSaveFailed:false,validateUniquePlayersPerMatch:async()=>'',regenerateShiftSchemaFor:async(_p,_l,m)=>regenerated.push(String(m)),DB:{
  listShiftSchema:async(_p,_l,m)=>String(m)==='2'?[{done:true}]:[],
  saveFullLineup:async config=>writes.push(config.match_no),
  getPool:async()=>({matches:4}),
  listPoolMatchPlan:async()=>[1,2,3,4].map(match_no=>({lag_no:1,match_no})),
  getPoolTeamMatchConfig:async(_p,_l,m)=>configs[m],
  getLineup:async id=>id===103?[{person_type:'player',person_id:9,sort_order:1}]:[],
  saveCoachSelection:async()=>{}
 }};
 vm.runInNewContext(section('  async function saveLaguppstallningMatchConfigInternal','  async function initLaguppstallningPage')+';globalThis.save=saveLaguppstallningMatchConfigInternal',ctx);
 await ctx.save(false,{poolId:'10',lagNo:'1',matchNo:'1',goalie:'1',playerCount:1,players:['2'],coachIds:[],startTime:'10:00',opponent:'First',plan:'Plan 1'});
 assert.deepEqual(writes,[1,4],'only Match 1 and untouched Match 4 may be written');
 assert.deepEqual(regenerated,['1','4'],'no shift regeneration for completed or customized matches');
 assert.equal(ctx.lineupSaveFailed,false);
});
