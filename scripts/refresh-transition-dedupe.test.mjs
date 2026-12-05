import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const shell=readFileSync(new URL('../app-shell.js',import.meta.url),'utf8');
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const slice=(source,begin,end)=>{
  const left=source.indexOf(begin),right=source.indexOf(end,left);
  assert.ok(left>=0&&right>left);
  return source.slice(left,right);
};

test('recommitting Calendar or Matchvy emits no duplicate retained-page refresh notifications',()=>{
  const counts={};
  function view(slug) {
    counts[slug]={focus:0,show:0,hide:0};
    return {everActive:true,route:{slug,url:new URL('https://unit.test/'+slug+'/')},frame:{
      dataset:{},setAttribute(){},contentWindow:{dispatchEvent(event){
        if(event.type==='focus')counts[slug].focus++;
        if(event.type==='nsk:page-hide')counts[slug].hide++;
      }},
      contentDocument:{dispatchEvent(event){if(event.type==='nsk:page-show')counts[slug].show++;}}
    }};
  }
  const calendar=view('startsida'),match=view('matchvy');
  const context={sequence:1,signedOut:false,active:calendar,pending:null,lastRoutes:{},Date,
    Event:class{constructor(type){this.type=type;}},clearTimeout(){},document:{querySelector:()=>null},
    historyUrl:r=>r.url,persist(){},selection(){},restore(){},status(){},prune(){},remember(){}};
  const source=slice(shell,' function activate(',' async function navigate(');
  vm.runInNewContext(source+'this.run=activate;',context);
  context.run(match,1,{history:false});
  context.run(match,1,{history:false});
  context.run(calendar,1,{history:false});
  context.run(calendar,1,{history:false});
  assert.deepEqual(counts.startsida,{focus:1,show:1,hide:1});
  assert.deepEqual(counts.matchvy,{focus:1,show:1,hide:1});
  // Previously each route received 2 focus + 2 page-show notifications.
});

function fixture(){
  const winEvents=new Map(),docEvents=new Map(),timers=[],reads=[];
  let now=0,fail=false,painted=0;
  const matchvyCache={poolId:'15',lagNo:'1',matchNo:'3',rows:[{done:false}]};
  const context={
    window:{NSKShellActive:true,addEventListener:(type,fn)=>winEvents.set(type,fn),setInterval:(fn,delay)=>timers.push({fn,delay})},
    document:{hidden:false,addEventListener:(type,fn)=>docEvents.set(type,fn)},
    performance:{now:()=>now},matchvyCache,matchvySaving:false,matchvySwitching:false,matchvyPoolClose:null,matchvyRefreshing:false,matchCurrentShiftIndex:0,matchvyWriteVersion:0,matchvyUnconfirmed:null,
    poolId:'15',lagNo:'1',matchNo:'3',rememberMatchShift(){},paintCoachMatchView(){painted++;},
    byId:()=>null,console:{warn(){}},
    DB:{async getMatchViewSnapshot(...args){reads.push({args:args.slice(0,3),now,timeoutMs:args[3]?.timeoutMs});if(fail)throw Error('offline');return {shifts:[{done:true}],config:{},pool:{active:true}};}}
  };
  vm.runInNewContext(slice(app,'  async function readCoachMatchSnapshot(', '  function paintCoachMatchView(')+slice(app,'    if (!window.__nskMatchSyncBound) {',"    byId('finishWholePool').onclick="),context);
  const event=async(name,t)=>{now=t;(winEvents.get(name)||docEvents.get(name))();await new Promise(setImmediate);};
  return {context,timers,reads,event,fail(value){fail=value;},painted:()=>painted};
}

test('fast focus + visible burst makes one Matchvy read, five-second polling is independent',async()=>{
  const f=fixture();
  await f.event('focus',5);
  assert.equal(f.painted(),1); // The first GET is finished before visibility.
  await f.event('visibilitychange',40);
  assert.deepEqual(f.reads,[{args:['15','1','3'],now:5,timeoutMs:10000}]);
  assert.equal(f.timers.length,1);
  assert.equal(f.timers[0].delay,5000);
  await f.timers[0].fn(); // Even if timer and focus are adjacent, cadence is unchanged.
  assert.equal(f.reads.length,2);
});

test('genuine quick blur, hidden or retained-page transitions each refresh immediately',async()=>{
  const f=fixture();
  await f.event('focus',0);
  await f.event('blur',10);
  await f.event('focus',20);
  f.context.document.hidden=true;
  await f.event('visibilitychange',30);
  f.context.document.hidden=false;
  await f.event('visibilitychange',40);
  f.context.window.NSKShellActive=false;
  await f.event('nsk:page-hide',50);
  await f.event('focus',55);
  f.context.window.NSKShellActive=true;
  await f.event('focus',60);
  await f.event('visibilitychange',65);
  assert.deepEqual(f.reads.map(r=>r.now),[0,20,40,60]);
});

test('rapid second foreground signal immediately retries after a failed Matchvy read',async()=>{
  const f=fixture();
  f.fail(true);
  await f.event('focus',1);
  assert.equal(f.painted(),0);
  f.fail(false);
  await f.event('visibilitychange',10);
  assert.equal(f.painted(),1);
  assert.deepEqual(f.reads.map(r=>r.now),[1,10]);
});
