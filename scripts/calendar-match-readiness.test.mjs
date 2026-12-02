import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source=read('calendar-match-readiness.js');
const pool={active:true,period_time:2,sub_time:60,periods:1,players_on_field:2};
const config={lag_no:1,match_no:1,goalie_player_id:1,player_count:2,players_on_field:[1,2,3]};
const shifts=[1,2].map(shift_no=>({lag_no:1,match_no:1,shift_no,period_no:1,time_left:shift_no===1?'02:00':'01:00',players_json:[2,3],done:false}));
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(data){
 const wins={},events={},chips=[1,2].map(n=>({hidden:true,dataset:{readinessLag:'1',readinessMatch:String(n)}}));
 const card={open:false,isConnected:true,dataset:{readinessPool:'10'},matches:()=>true,querySelectorAll:()=>chips};
 let calls=0,token='synthetic';
 const document={hidden:false,addEventListener:(name,fn)=>events[name]=fn,querySelectorAll:()=>card.open?[card]:[]};
 const window={Auth:{getToken:()=>token,activeTeam:()=> 'synthetic'},DB:{readCalendarMatchReadiness:async id=>{assert.equal(id,'10');calls++;return typeof data==='function'?data():data;}},addEventListener:(name,fn)=>wins[name]=fn};
 vm.runInNewContext(source,{window,document});
 return {card,chips,calls:()=>calls,open(){card.open=true;events.toggle({target:card})},refresh:name=>wins[name](),changeToken(){token='other'}};
}
test('only an opened pool reads statuses, and one read paints both matches',async()=>{
 const x=fixture({pool,configs:[config,{...config,match_no:2,goalie_player_id:null}],shifts});
 x.refresh('nsk:saved-pools-rendered');assert.equal(x.calls(),0);
 x.open();x.refresh('focus');await flush();assert.equal(x.calls(),1);
 assert.equal(x.chips[0].textContent,'Bytesschema klart');
 assert.equal(x.chips[1].textContent,'Saknar sparad målvakt');
});
test('pending, malformed, started, and finished schedules get distinct labels',async()=>{
 const results=[
  [{...pool,pending_matches:[{lag_no:1,match_no:1}]},shifts,'Sparning inte klar'],
  [pool,[{...shifts[0],time_left:'04:00'},shifts[1]],'Kontrollera bytesschema'],
  [pool,[{...shifts[0],done:true},shifts[1]],'Pågår'],
  [pool,shifts.map(row=>({...row,done:true})),'Avslutad']
 ];
 for(const [p,s,text] of results){
   const x=fixture({pool:p,configs:[config],shifts:s});x.open();await flush();
   assert.equal(x.chips[0].textContent,text);
 }
});
test('closed pools do not read and network errors do not look like unfinished matches',async()=>{
 const fail=()=>{throw Error('Synthetic offline');};
 const x=fixture(fail);x.card.dataset.poolFinished='true';x.open();assert.equal(x.calls(),0);assert.equal(x.chips[0].textContent,'Poolspel avslutat');
 const y=fixture(fail);y.open();await flush();assert.equal(y.chips[0].textContent,'Status kunde inte hämtas');y.refresh('online');await flush();assert.equal(y.calls(),2);
});
test('a late response does not paint a different identity or detached card',async()=>{
 let release;const result=new Promise(resolve=>{release=resolve;});
 const x=fixture(()=>result);x.open();x.changeToken();release({pool,configs:[config],shifts});await flush();
 assert.notEqual(x.chips[0].textContent,'Bytesschema klart');
});
test('both planning views use the same print-hidden sticky context',()=>{
 for(const page of ['laguppstallning','bytesschema'])assert.match(read(page+'/index.html'),/id="activeMatchContext" class="nsk-active-match no-print"/);
 assert.match(read('arena-theme.css'),/\.nsk-active-match\{\s*position:sticky/);
});
