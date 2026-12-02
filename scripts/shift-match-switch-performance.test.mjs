import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const read=app.slice(app.indexOf('  async function readShiftView('),app.indexOf('  async function renderShiftSchemaData('));
const coach=app.slice(app.indexOf('  async function getCoachNamesForLag('),app.indexOf('  async function initLagPage('));

test('a switch reads the exact match through one fresh snapshot; initial load uses the original reads',async()=>{
  const configs=[{id:20,lag_no:2,match_no:1},{id:23,lag_no:2,match_no:3}];
  const pool={id:10,active:true};
  const calls=[];
  const context={DB:{
    async getMatchViewSnapshot(...args){calls.push(['snapshot',...args]);return {pool,config:configs[1],configs,shifts:[{id:901,done:true}]};},
    async getPool(...args){calls.push(['pool',...args]);return pool;},
    async listPoolTeamMatchConfigs(...args){calls.push(['configs',...args]);return configs;},
    async listShiftSchema(...args){calls.push(['shifts',...args]);return [{id:901,done:false}];}
  }};
  vm.runInNewContext(read+';globalThis.read=readShiftView;',context);
  const scope=['10','2','3'];
  const first=await context.read(...scope,false);
  assert.equal(first.config.id,23);
  assert.equal(first.shifts[0].done,false);
  assert.deepEqual(calls,[['pool','10'],['configs','10'],['shifts',...scope]]);
  calls.length=0;
  const switched=await context.read(...scope,true);
  assert.equal(switched.config.id,23);
  assert.equal(switched.shifts[0].done,true);
  assert.deepEqual(calls,[['snapshot',...scope]]);
});

test('legacy coach fallback reuses configs already loaded for the current schedule',async()=>{
  const calls=[];
  const context={
    getCoachesCached:async()=>[{id:91,full_name:'Test Tränare'}],
    shortName:x=>x,
    DB:{
      getCoachSelection:async()=>({saved:false}),
      listPoolTeamMatchConfigs:async()=>{throw Error('Unexpected duplicated configs read');},
      async getLineup(id){calls.push(id);return [{person_type:'coach',person_id:91,sort_order:1}];}
    }
  };
  vm.runInNewContext(coach+';globalThis.coach=getCoachNamesForLag;',context);
  assert.equal(await context.coach('10','2','3',async()=>[{id:23,lag_no:2,match_no:3}]),'Test Tränare');
  assert.deepEqual(calls,[23]);
});
