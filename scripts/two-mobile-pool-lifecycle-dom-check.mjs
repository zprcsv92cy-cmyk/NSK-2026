import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture} from './helpers/auth-d1-fixture.mjs';
import worker,{ShiftLock} from '../worker/production-api-v42-reference.js';
const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const readHtml=kind=>read(kind+'/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const origin='https://nsk-e2e.example.test';
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
async function waitFor(fn,why){for(let i=0;i<240;i++){if(fn())return;await new Promise(r=>setTimeout(r,15));}assert.fail(why);}
async function setup(t){
 const before=globalThis.fetch,cleanups=[],windows=[],inFlight=new Set();
 let closing=false;
 t.after(async()=>{
  closing=true;
  // Drain Worker reads before deleting its temporary auth database.
  while(inFlight.size)await Promise.allSettled([...inFlight]);
  for(const w of windows)w.close();
  globalThis.fetch=before;
  for(const cleanup of cleanups)await cleanup();
 });
 const f=await fixture({after:cleanup=>cleanups.push(cleanup)});
 await f.db.prepare('CREATE TABLE pool_calendar_imports(pool_id INTEGER PRIMARY KEY)').run();
 for(const file of ['20261024_svenskalag_calendar_events.sql','20261026_pool_flow.sql','20261029_pool_flow_operations.sql','20261204_pool_play_tracking.sql']){
  const sqls=read('migrations/'+file).replace(/^\s*--.*$/gm,'').split(';').filter(s=>s.trim());
  await f.db.batch(sqls.map(s=>f.db.prepare(s)));
 }
 for(const id of [f.user,f.delegate]){
  await f.db.prepare("UPDATE auth_team_memberships SET role='coach' WHERE user_id=?").bind(id).run();
  await f.db.prepare('INSERT INTO auth_user_permissions VALUES(?,?)').bind(id,'shifts:check').run();
 }
 await f.db.prepare('DELETE FROM auth_user_permissions WHERE user_id=? AND permission=?').bind(f.delegate,'users:manage').run();
 await f.db.prepare('INSERT INTO auth_user_permissions VALUES(?,?)').bind(f.user,'pool:finish').run();
 const pool={id:10,Lag:[{id:18}],Namn:'TEST – två mobiler',Plats:'Testhallen',Ishall:'Lilla',Datum:today,Aktiv:true,Status:'Planerat','Antal lag':1,'Antal matcher':2,Perioder:1,Periodtid:15,Bytestid:60};
 const pools=[pool],rows=[],writes=[],requests=[],sessions=[];
 const configs=[1,2].map(n=>({id:30+n,Poolspel:[10],Lagnummer:1,Matchnummer:n,Starttid:n===1?'10:00':'10:35',Motståndare:'TEST lag '+n,Målvakt:[n===1?11:12],'Antal spelare':2,'Spelare på plan':n===1?[12,13]:[11,13]}));
 const player=(id,Namn)=>({id,Namn,Lag:[18]});
 const players=[player(11,'Test Alfa'),player(12,'Test Beta'),player(13,'Test Gamma')];
 for(let match=1;match<=2;match++)for(let shift=1;shift<=3;shift++)rows.push({id:100*match+shift,Poolspel:[10],Lagnummer:1,Matchnummer:match,Bytenummer:shift,Periodnummer:1,'Tid kvar':'0'+(9-shift)+':00','Spelare på plan':match===1?[12,13]:[11,13],Genomfört:false});
 const tables={lag:9001,spelare:9002,tranare:9003,poolspel:9004,matcher:9005,laguppstallningar:9006,bytesschema:9007,malvaktsstatistik:9008,spelaretranare:9009,matchkonfiguration:9010};
 const records=new Map([[9001,[{id:18,Namn:'NSK Team 18','Säsong':'2026'}]],[9002,players],[9003,[player(21,'Testledaren')]],[9004,pools],[9005,[]],[9006,[]],[9007,rows],[9008,[]],[9009,[]],[9010,configs]]);
 globalThis.fetch=async(input,init={})=>{
  const u=new URL(input),parts=u.pathname.split('/'),table=Number(parts[5]),id=Number(parts[6]);
  assert.equal(u.origin,'https://api.baserow.io','no external network is permitted by this test');
  assert.equal(new Headers(init.headers).get('authorization'),'Token synthetic');
  assert.ok(records.has(table),'unknown mock table '+table);
  const items=records.get(table);
  if(!id){assert.equal(init.method??'GET','GET');return Response.json({results:items,next:null});}
  const row=items.find(r=>r.id===id);
  if(!row)return new Response(null,{status:404});
  if(init.method==='PATCH'){
   assert.ok(table===tables.poolspel||table===tables.bytesschema);
   const patch=JSON.parse(init.body);writes.push({table,id,patch});Object.assign(row,patch);
  }else assert.equal(init.method??'GET','GET');
  return Response.json(row);
 };
 const env={...f.env,BASEROW_TABLE_IDS:JSON.stringify(tables),BASEROW_TOKEN:'synthetic',NSK_POOL_FLOW_ENABLED:'true',NSK_TRACK_POOL_PLAY_STATUS:'true',NSK_REQUIRE_PERSONAL_POOL_WRITES:'true',NSK_REQUIRE_PERSONAL_MATCH_WRITES:'true',NSK_ENABLE_SHARED_TRAINING:'true',NSK_REQUIRE_PERSONAL_COACH_SELECTION:'true',NSK_REQUIRE_SCOPED_ROSTER_READS:'true',NSK_REQUIRE_SCOPED_TEAM_READS:'true',NSK_REQUIRE_SCOPED_COLLECTION_READS:'true',NSK_TRAINERS:{get:async()=>({coach_ids:[21]})}};
 const locks=new Map();
 env.SHIFT_LOCK={idFromName:v=>v,get:key=>{
  if(!locks.has(key)){
   const map=new Map(),instance=new ShiftLock({storage:{get:async k=>structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v)),delete:async k=>map.delete(k)}},env);
   locks.set(key,{fetch:(u,init)=>instance.fetch(new Request(u,init))});
  }return locks.get(key);
 }};
 async function page(kind,actor='user',match=1,{allowError=false}={}){
  const dom=new JSDOM(readHtml(kind),{url:origin+'/'+kind+'/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,$=id=>w.document.getElementById(id);windows.push(w);
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  const state={online:true,lostReply:false},prompt=[],routes=[],timers=[];
  const token=f.tokens[actor];assert.ok(token);sessions.push(token);
  for(const [k,v] of [['nsk2_pool_id','10'],['nsk2_lag_nr','1'],['nsk2_match_no',String(match)]])w.sessionStorage.setItem(k,v);
  w.Auth={init:async()=>({}),getSession:()=>({user:{id:actor}}),getToken:()=>token,activeTeam:()=> 'NSK Team 18'};
  w.APP_CONFIG={API_URL:origin,POOL_FLOW_ENABLED:true,REQUIRE_PERSONAL_POOL_WRITES:true,REQUIRE_SCOPED_ROSTER_READS:true,REQUIRE_SCOPED_TEAM_READS:true,REQUIRE_SCOPED_COLLECTION_READS:true};
  w.setInterval=(cb,ms)=>{timers.push({cb,ms});return 0;};
  const warn=w.console.warn.bind(w.console);w.console.warn=(...args)=>{if(!state.online&&args[1]?.message==='simulerat nätavbrott')return;warn(...args);};
  w.confirm=message=>{prompt.push(message);return state.confirm!==false;};
  w.NSKNavigate=url=>routes.push(url);
  w.fetch=async(url,init={})=>{
   const u=new URL(url,origin);assert.equal(u.origin,origin);
   if(closing||!state.online)throw TypeError('simulerat nätavbrott');
   const {signal,...options}=init;
   // Node's Request does not accept a jsdom AbortSignal. This fixture simulates connectivity separately.
   const req=new Request(u,options);
   requests.push({actor,method:req.method,path:u.pathname});
   const task=worker.fetch(req,env);inFlight.add(task);
   let response;try{response=await task;}finally{inFlight.delete(task);}
   if(!response.ok&&response.status>=500)console.error(actor,req.method,u.pathname,response.status,await response.clone().text());
   if(state.lostReply&&req.method==='PATCH'&&u.pathname.endsWith('/done')){state.lostReply=false;throw TypeError('simulerat förlorat svar efter sparning');}
   return response;
  };
  w.eval(read('db.js'));
  if(kind==='startsida')w.eval(read('calendar-list.js'));
  w.eval(read('app.js'));await w.NSK2App.init();
  if(kind==='startsida')w.NSKCalendarList.render();
  if(!allowError)assert.equal($('appError').textContent,'',kind+' '+actor);
  const refresh=timers.findLast(x=>x.ms===5000)?.cb;
  return {w,$,state,prompt,routes,refresh,press:()=>$('nextShiftBtn').click(),close:()=>$('finishWholePool').onclick(),status:()=>$('matchConnectionStatus').textContent};
 }
 return {page,pool,pools,rows,configs,writes,requests,sessions,tables,db:f.db};
}
const shownStats=p=>[...p.w.document.querySelectorAll('#goalieStatsList tbody tr')].map(tr=>[...tr.cells].map(cell=>cell.textContent.trim()));
test('whole pool: two phones, lost reply and reconnect, both matches closed, one calendar record, exact statistics',async t=>{
 const x=await setup(t);
 const a=await x.page('matchvy','user'),b=await x.page('matchvy','delegate');
 const before=await x.page('startsida','delegate');
 assert.equal(before.$('upcomingActivitiesTitle').textContent,'Kommande (1)');
 assert.equal(before.$('pastActivitiesTitle').textContent,'Avslutade (0)');
 assert.notEqual(x.sessions[0],x.sessions[1]);
 a.press();await waitFor(()=>a.$('currentShiftMeta').textContent.includes('2 av 3'),'A did not advance after shift 1').catch(e=>{console.error({step:a.$('currentShiftMeta').textContent,error:a.$('appError').textContent,write:a.$('matchSaveStatus').textContent,disabled:a.$('nextShiftBtn').disabled,writes:x.writes,requests:x.requests.slice(-8)});throw e;});
 await b.refresh();assert.match(b.$('currentShiftMeta').textContent,/2 av 3/);
 b.state.online=false;await b.refresh();
 assert.match(b.status(),/Ingen kontakt/);assert.match(b.$('currentShiftMeta').textContent,/2 av 3/);
 a.state.lostReply=true;a.press();await waitFor(()=>a.$('currentShiftMeta').textContent.includes('3 av 3'),'A did not confirm the write after lost reply');
 assert.match(b.$('currentShiftMeta').textContent,/2 av 3/);
 b.state.online=true;await b.refresh();
 assert.equal(b.status(),'Synkad');assert.match(b.$('currentShiftMeta').textContent,/3 av 3/);
 assert.equal(x.requests.filter(r=>r.path==='/api/bytesschema/102/done'&&r.method==='PATCH').length,1);
 a.press();await waitFor(()=>!a.$('matchFinishedPanel').hidden,'match 1 did not finish');
 await b.refresh();assert.equal(b.$('matchFinishedPanel').hidden,false);
 assert.equal(x.pool.Aktiv,true);assert.equal(x.rows.filter(r=>r.Matchnummer===2&&r.Genomfört).length,0);
 a.$('prepareNextMatch').click();assert.equal(a.w.sessionStorage.getItem('nsk2_match_no'),'2');assert.equal(a.routes.at(-1),'../bytesschema/');
 const a2=await x.page('matchvy','user',2),b2=await x.page('matchvy','delegate',2);
 for(let shift=1;shift<=3;shift++){a2.press();await waitFor(()=>shift===3?!a2.$('matchFinishedPanel').hidden:a2.$('currentShiftMeta').textContent.includes((shift+1)+' av 3'),'match 2 shift '+shift+' did not advance');}
 await b2.refresh();assert.equal(b2.$('matchFinishedPanel').hidden,false);
 assert.deepEqual(x.writes.filter(w=>w.table===x.tables.bytesschema).map(w=>w.id),[101,102,103,201,202,203]);
 await a2.close();assert.match(a2.prompt.at(-1),/Räknas inte i statistiken \(0\)/);assert.equal(x.pool.Status,'Avslutat');
 assert.equal(a2.routes.at(-1),'../startsida/');
 const poolWrites=x.writes.filter(w=>w.table===x.tables.poolspel);
 assert.deepEqual(poolWrites,[{table:x.tables.poolspel,id:10,patch:{Status:'Avslutat',Aktiv:false}}]);
 await b2.refresh();assert.equal(b2.$('finishWholePool').hidden,true);
 const after=await x.page('startsida','delegate');
 assert.equal(after.$('upcomingActivitiesTitle').textContent,'Kommande (0)');
 assert.equal(after.$('pastActivitiesTitle').textContent,'Avslutade (1)');
 const shown=after.w.document.querySelectorAll('#activityList details[data-view-key="pool:10"]');
 assert.equal(shown.length,1);assert.equal(shown[0].dataset.poolFinished,'true');
 assert.equal(x.rows.length,6);
 const stats=await x.page('malvaktsstatistik','delegate');
 const table=shownStats(stats);
 assert.deepEqual(table,[['Test Gamma','2','2','0'],['Test Alfa','2','1','1'],['Test Beta','2','1','1']]);
 assert.equal(x.requests.filter(r=>r.actor==='delegate'&&r.method!=='GET').length,0);
});
test('forced pool close never adds an unplayed scheduled match to statistics',async t=>{
 const x=await setup(t);x.rows.filter(r=>r.Matchnummer===1).forEach(r=>r.Genomfört=true);
 const before=shownStats(await x.page('malvaktsstatistik','delegate'));
 const a=await x.page('matchvy','user');await a.close();
 assert.match(a.prompt.at(-1),/Räknas inte i statistiken \(1\):\nLag 1, match 2/);assert.equal(x.pool.Aktiv,false);
 const after=shownStats(await x.page('malvaktsstatistik','delegate'));
 assert.equal(x.rows.filter(r=>r.Matchnummer===2&&r.Genomfört).length,0);
 assert.deepEqual(after,before,'forcing pool closure must not add an unplayed match');
});

test('closing a new pool with no shift rows keeps zero played matches, without changing historical counts',async t=>{
 const x=await setup(t);
 x.rows.splice(0); // Nothing was generated or checked for either planned match.
 x.pools.push({...x.pool,id:20,Aktiv:false,Status:'Avslutat',Namn:'TEST äldre arkiv'});
 x.configs.push({...x.configs[0],id:41,Poolspel:[20]});
 const counters=async()=>shownStats(await x.page('malvaktsstatistik','delegate'));
 const expected=[['Test Beta','1','1','0'],['Test Gamma','1','1','0'],['Test Alfa','1','0','1']];
 assert.deepEqual(await counters(),expected);
 const unauthorized=await x.page('matchvy','delegate');await unauthorized.close();
 assert.match(unauthorized.$('appError').textContent,/Saknar behörighet/);
 assert.equal((await x.db.prepare('SELECT count(*) AS n FROM pool_play_tracking').first()).n,0);
 assert.equal(x.pool.Aktiv,true);

 const lead=await x.page('matchvy','user');await lead.close();
 assert.equal(lead.$('appError').textContent,'');assert.equal(x.pool.Aktiv,false);
 assert.match(lead.prompt.at(-1),/Räknas inte i statistiken \(2\):\nLag 1, match 1[^\n]*\nLag 1, match 2/);
 assert.deepEqual((await x.db.prepare('SELECT team_id,pool_id FROM pool_play_tracking').all()).results,[{team_id:18,pool_id:10}]);
 assert.deepEqual(await counters(),expected,'new closed fixtures with no shifts must not enter the statistics');
 const cached=await x.page('startsida','delegate');
 assert.equal(cached.$('pastActivitiesTitle').textContent,'Avslutade (2)');
 const scoped=await cached.w.DB.listPools({statsTracking:true});
 assert.deepEqual(JSON.parse(JSON.stringify(scoped.map(p=>[p.id,p.tracksPlay]))),[[10,true],[20,false]]);
 const normal=await cached.w.DB.listPools();
 assert.equal(normal.find(p=>p.id===10).tracksPlay,false,'calendar read should not depend on the tracking lookup');
 await lead.w.DB.updatePoolActive(20,false);  // Repeating the same status on a legacy row cannot mark it.
 await lead.w.DB.updatePoolActive(10,false);  // Repeating a new closure is idempotent.
 assert.deepEqual((await x.db.prepare('SELECT team_id,pool_id FROM pool_play_tracking').all()).results,[{team_id:18,pool_id:10}]);
 assert.deepEqual(await counters(),expected);
});

test('if zero-shift tracking fails, do not persist a newly closed but unmarked pool',async t=>{
 const x=await setup(t);
 x.rows.splice(0);
 await x.db.prepare('DROP TABLE pool_play_tracking').run();
 const lead=await x.page('matchvy','user');await lead.close();
 assert.match(lead.$('appError').textContent,/Poolspelet har inte avslutats/);
 assert.equal(x.pool.Aktiv,true);assert.equal(x.writes.length,0);
 const calendar=await x.page('startsida','delegate');
 assert.equal(calendar.$('upcomingActivitiesTitle').textContent,'Kommande (1)');
 const stats=await x.page('malvaktsstatistik','delegate',1,{allowError:true});
 assert.match(stats.$('appError').textContent,/503/);
 assert.deepEqual(shownStats(stats),[]);
});
