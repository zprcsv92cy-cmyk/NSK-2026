import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const until=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('timed out');};
async function setup(t){
 const dom=new JSDOM(read('../matchvy/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://synthetic.invalid/matchvy/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,$=id=>w.document.getElementById(id);
 await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
 t.after(()=>w.close());
 const pool={id:'10',place:'Testhall',active:true,teams:2,matches:2};
 const config=[{id:10,lag_no:1,match_no:1,opponent:'Test Röd',start_time:'10:00'},{id:11,lag_no:1,match_no:2,opponent:'Test Blå',start_time:'10:35'},{id:12,lag_no:2,match_no:3,opponent:'Eget lag 2'}];
 const shifts=(base,flags)=>flags.map((done,i)=>({id:base+i,shift_no:i+1,done,time_left:'00:0'+(9-i),players_json:[base]}));
 const state={1:shifts(100,[true,true,false]),2:shifts(200,[false,false,false])};
 const log=[],written=[],clock=[];
 let blockWrite=null,blockRead=null,prompt=[];
 w.Auth={init:async()=>({}),getSession:()=>({user:{id:'tester'}}),getToken:()=> 'synthetic',activeTeam:()=> 'NSK Team 18'};
 w.confirm=text=>{prompt.push(text);return true;};
 w.setInterval=(cb,ms)=>{clock.push({cb,ms});return 0;};
 const cache=w.sessionStorage;
 cache.setItem('nsk2_pool_id','10');cache.setItem('nsk2_lag_nr','1');cache.setItem('nsk2_match_no','1');
 cache.setItem('nsk2_current_shift_10_1_2','2');
 const current=m=>config.find(x=>x.lag_no===1&&String(x.match_no)===String(m));
 const snapshot=m=>({shifts:structuredClone(state[m]),config:current(m),pool});
 w.DB={listShiftSchema:async(_p,_l,m)=>snapshot(m).shifts,getPool:async()=>pool,getPoolTeamMatchConfig:async(_p,_l,m)=>current(m),listPoolMatchPlan:async()=>config,
 listPlayers:async()=>[{id:100,full_name:'Test Ett'},{id:200,full_name:'Test Två'}],listCoaches:async()=>[],getCoachSelection:async()=>({saved:true,coach_ids:[]}),
 getMatchViewSnapshot:async(p,l,m)=>{log.push([p,l,m]);const data=snapshot(m);return blockRead?blockRead(m,data):data;},
 setShiftDone:async(p,l,m,n,done,id)=>{written.push([p,l,m,n,done,id]);if(blockWrite)await blockWrite();state[m][n-1].done=done;}};
 w.eval(read('../app.js'));await w.NSK2App.init();
 const picker=$('coachMatchSelect'),change=m=>{picker.value=String(m);picker.dispatchEvent(new w.Event('change'));};
 return {w,$,state,cache,log,written,picker,change,prompt,refresh:clock.findLast(x=>x.ms===5000).cb,blockRead:fn=>{blockRead=fn;},blockWrite:fn=>{blockWrite=fn;}};
}
test('direct switch resumes the first unfinished shift from each match; writes only the selected match',async t=>{
 const x=await setup(t);
 assert.match(x.$('shiftLabel').textContent,/Match 1 · Lag 1/);assert.match(x.$('currentShiftMeta').textContent,/3 av 3/);
 assert.deepEqual([...x.picker.options].map(opt=>[opt.value,opt.text]),[['1','Match 1 · 10:00 · Test Röd'],['2','Match 2 · 10:35 · Test Blå']]);
 x.change(2);await until(()=>x.$('shiftLabel').textContent.includes('Match 2'));
 assert.match(x.$('currentShiftMeta').textContent,/1 av 3/);
 assert.equal(x.cache.getItem('nsk2_match_no'),'2');
 x.$('nextShiftBtn').click();await until(()=>x.$('currentShiftMeta').textContent.includes('2 av 3'));
 assert.deepEqual(x.written,[['10','1','2',1,true,200]]);
 x.change(1);await until(()=>x.$('shiftLabel').textContent.includes('Match 1'));
 assert.match(x.$('currentShiftMeta').textContent,/3 av 3/);
 x.change(2);await until(()=>x.$('shiftLabel').textContent.includes('Match 2'));
 assert.match(x.$('currentShiftMeta').textContent,/2 av 3/);
});
test('failed switch retains the old match; old delayed snapshot cannot repaint a switched match',async t=>{
 const x=await setup(t);x.blockRead(()=>{throw Error('offline');});
 x.change(2);await until(()=>x.$('coachMatchSwitchStatus').textContent.includes('kunde inte hämtas'));
 assert.equal(x.picker.value,'1');assert.equal(x.cache.getItem('nsk2_match_no'),'1');assert.match(x.$('shiftLabel').textContent,/Match 1/);
 let release; x.blockRead((m,data)=>m==='1'?new Promise(r=>{release=()=>r(data);}):data);
 const prior=x.refresh();await until(()=>release);
 x.change(2);await until(()=>x.$('shiftLabel').textContent.includes('Match 2'));
 release();await prior;
 assert.match(x.$('shiftLabel').textContent,/Match 2/);assert.match(x.$('currentShiftMeta').textContent,/1 av 3/);
 assert.equal(x.written.length,0);
});
test('switch is locked while a shift saves and writes are blocked during match load',async t=>{
 const x=await setup(t);let releaseWrite;
 x.blockWrite(()=>new Promise(r=>releaseWrite=r));
 x.$('nextShiftBtn').click();await until(()=>releaseWrite);
 assert.equal(x.picker.disabled,true);x.change(2);assert.equal(x.log.length,0);
 releaseWrite();await until(()=>!x.picker.disabled);
 let releaseRead;
 x.blockRead((_m,data)=>new Promise(r=>releaseRead=()=>r(data)));
 x.change(2);await until(()=>releaseRead);
 assert.match(x.$('coachMatchSwitchStatus').textContent,/Hämtar match 2/);
 assert.equal(x.$('prevShiftBtn').disabled,true);
 x.$('nextShiftBtn').click();assert.equal(x.written.length,1);
 releaseRead();await until(()=>!x.picker.disabled);
});
