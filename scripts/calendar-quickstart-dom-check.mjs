import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const waitFor=async fn=>{for(let i=0;i<80;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('timed out');};
const next=new Date(Date.now()+86400000).toISOString().slice(0,10);
async function setup(t,entries=[]){
 const html=read('../startsida/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
 const dom=new JSDOM(html,{url:'https://synthetic.invalid/startsida/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,$=id=>w.document.getElementById(id);
 await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));t.after(()=>w.close());
 const root=$('activityList');
 for(const e of entries){
  const n=w.document.createElement('details');n.className='nsk-pool-row';
  if(e.kind==='training')n.dataset.date=e.date;
  else{n.dataset.poolDate=e.date;n.dataset.readinessPool=String(e.id);n.dataset.poolFinished=String(Boolean(e.finished));}
  n.innerHTML='<summary class="nsk-pool-summary"><span class="nsk-pool-name">Test</span><span class="nsk-pool-hall">Lilla Hallen</span><span class="nsk-training-time">14:00</span></summary>';
  root.append(n);
 }
 let can=true, token='synthetic',snapshot=null,live=[],readCalls=0;
 const routes=[],liveOpened=[];
 w.Auth={getToken:()=>token,activeTeam:()=> 'NSK Team 18',can:()=>can};
 w.DB={readCalendarMatchReadiness:async()=>{readCalls++;return snapshot;}};
 w.NSKTrainingCards={finished:()=>false};
 w.NSKNavigate=url=>routes.push(url);
 w.NSKCalendarActiveMatch={shown:()=>live,open:async chosen=>{liveOpened.push(chosen);return true;}};
 w.eval(readFileSync(new URL('../calendar-match-readiness.js',import.meta.url),'utf8'));
 return {w,$,routes,liveOpened,setSnapshot:x=>snapshot=x,setCan:x=>can=x,setLive:x=>live=x,setToken:x=>token=x,readCount:()=>readCalls,start(){w.eval(readFileSync(new URL('../calendar-list.js',import.meta.url),'utf8'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));}};
}
const training={kind:'training',date:next};
const pool={kind:'pool',date:next,id:10};
const match=(teams=1,available=false)=>({pool:{id:10,teams,matches:1,active:true,period_time:1,periods:1,sub_time:60,players_on_field:1},configs:[{lag_no:1,match_no:1,...(available?{goalie_player_id:2,players_on_field:[1,2],player_count:1}:{})}],shifts:available?[{lag_no:1,match_no:1,done:false,shift_no:1,period_no:1,time_left:'01:00',players_json:[1]}]:[]});
test('training directly opens correct date and site skips an older pool',async t=>{
 const x=await setup(t,[training,{...pool,date:'2022-01-01'}]);x.start();
 const a=x.$('calendarNextAction');assert.equal(a.textContent,'Planera träning');
 const u=new URL(a.href);assert.equal(u.pathname,'/traningsgrupper/');assert.equal(u.searchParams.get('date'),next);assert.equal(u.searchParams.get('calendar_hall'),'Lilla Hallen');
 assert.equal(x.readCount(),0);
});
test('unfinished single team opens exact lineup; fresh changed readiness blocks old action',async t=>{
 const x=await setup(t,[pool]);x.setSnapshot(match());x.start();
 await waitFor(()=>x.$('calendarNextAction').textContent==='Gör laguppställning');
 x.setSnapshot(match(1,true));x.$('calendarNextAction').click();
 await waitFor(()=>x.$('calendarNextAction').textContent==='Visa bytesschema');
 assert.equal(x.routes.length,0);
 x.$('calendarNextAction').click();await waitFor(()=>x.routes.length===1);
 assert.deepEqual(x.routes,['../bytesschema/']);assert.equal(x.w.sessionStorage.getItem('nsk2_match_no'),'1');
});
test('multiple teams without saved selection never guess, denied edit falls back',async t=>{
 const x=await setup(t,[pool]);x.setSnapshot(match(2));x.start();
 await waitFor(()=>x.$('calendarNextAction').textContent==='Välj lag');
 x.$('calendarNextAction').click();await waitFor(()=>x.routes.length===1);
 assert.deepEqual(x.routes,['../lag/']);assert.equal(x.w.sessionStorage.getItem('nsk2_lag_nr'),null);
 const y=await setup(t,[pool]);y.setSnapshot(match());y.setCan(false);y.start();
 await waitFor(()=>y.readCount()>0);await new Promise(r=>setTimeout(r,20));
 assert.equal(y.$('calendarNextAction').textContent,'Visa poolspelet');
});
test('a confirmed live match has priority and uses guarded existing handoff',async t=>{
 const x=await setup(t,[training]);x.start();
 const live={poolId:10,lag:1,match:2,opponent:'Fiktivt motstånd'};
 x.setLive([live]);x.w.dispatchEvent(new x.w.Event('nsk:calendar-live-changed'));
 assert.match(x.$('calendarNextTitle').textContent,/Match 2 · Lag 1/);
 assert.equal(x.$('calendarNextAction').textContent,'Fortsätt match');x.$('calendarNextAction').click();assert.deepEqual(x.liveOpened,[live]);
});
