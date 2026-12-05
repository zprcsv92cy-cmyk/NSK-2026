import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('calendar, training and statistics do not request OCR on initial page load',()=>{
  for(const path of ['startsida','traningsgrupper','malvaktsstatistik']){
    const html=read(path+'/index.html');
    assert.doesNotMatch(html,/tesseract/i,path);
    assert.match(html,/shared-training\.js/,path);
  }
  assert.match(read('home-training.js'),/if\(!file\)[^\n]+return;[^]*?loadImageOcr\('6\.0\.1'\)/);
  assert.match(read('training-groups.js'),/if\(!files.length\)return '';[^]*?loadImageOcr\('5\.1\.1'\)/);
});

for(const version of ['5.1.1','6.0.1']){
  test('OCR '+version+' loads once, retries after failure, and stays available',async()=>{
    const scripts=[];
    const context={window:{},document:{
      createElement(tag){assert.equal(tag,'script');return {remove(){this.removed=true;}};},
      head:{appendChild(script){scripts.push(script);}}
    }};
    vm.runInNewContext(read('shared-training.js'),context);
    const load=context.window.SharedTraining.loadImageOcr;
    assert.equal(scripts.length,0);
    const first=load(version);
    assert.equal(load(version),first);
    assert.equal(scripts.length,1);
    assert.equal(scripts[0].src,'https://cdn.jsdelivr.net/npm/tesseract.js@'+version+'/dist/tesseract.min.js');
    scripts[0].onerror();
    assert.equal(await first,false);
    assert.equal(scripts[0].removed,true);
    const second=load(version);
    assert.equal(scripts.length,2);
    context.window.Tesseract={createWorker(){}};
    scripts[1].onload();
    assert.equal(await second,true);
    assert.equal(await load(version),true);
    assert.equal(scripts.length,2);
  });
}

test('Matchvy starts the pool request without waiting for the shift schema',async()=>{
  const source=read('app.js');
  const start=source.indexOf('  async function renderCoachMatchData(');
  const end=source.indexOf('  async function initMatchvyPage(',start);
  assert.ok(start>=0&&end>start);
  let releaseShifts;
  const calls=[];
  const context={
    DB:{
      listShiftSchema(){calls.push('shifts');return new Promise(resolve=>{releaseShifts=resolve;});},
      getPoolTeamMatchConfig:async()=>({opponent:'NSK'}),
      listPoolMatchPlan:async()=>[],
      async getPool(poolId){calls.push('pool');assert.equal(poolId,'17');return {active:false,place:'NSK Arena'};}
    },
    getPlayersCached:async()=>[{id:1,full_name:'Test Spelare'}],
    getCoachNamesForLag:async()=>[],
    setText(){},
    paintCoachMatchView(){calls.push('paint');}
  };
  vm.runInNewContext(source.slice(start,end)+';globalThis.renderMatch=renderCoachMatchData;',context);
  const rendering=context.renderMatch('17','2','3');
  assert.deepEqual(calls,['shifts','pool']);
  releaseShifts([]);
  await rendering;
  assert.equal(context.matchvyCache.closed,true);
  assert.equal(context.matchvyCache.matchNo,'3');
  assert.equal(context.matchvyCache.playerMap['1'],'Test Spelare');
  // initMatchvyPage restores the confirmed shift before the first paint.
  assert.deepEqual(calls,['shifts','pool']);
});
