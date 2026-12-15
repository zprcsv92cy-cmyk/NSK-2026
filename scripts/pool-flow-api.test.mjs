import {poolSwapData} from './pool-swap-fixture.mjs';
import {withPagesOrigin} from '../worker/pages-migration.js';
import {lineupSnapshot} from '../concurrency-merge.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {fixture} from './helpers/auth-d1-fixture.mjs';import {withPoolFlow} from '../worker/pool-flow-api.js';
async function setup(t,hooks={}){const f=await fixture(t);await f.db.prepare('CREATE TABLE pool_calendar_imports(pool_id INTEGER PRIMARY KEY)').run();for(const sql of fs.readFileSync(new URL('../migrations/20261026_pool_flow.sql',import.meta.url),'utf8').split(';').filter(s=>s.trim()))await f.db.prepare(sql).run();
 for(const sql of fs.readFileSync(new URL('../migrations/20261029_pool_flow_operations.sql',import.meta.url),'utf8').split(';').filter(s=>s.trim()))await f.db.prepare(sql).run();
 await f.db.prepare(fs.readFileSync(new URL('../migrations/20261026_pool_material_staff.sql',import.meta.url),'utf8')).run();
 const data={lag:[{id:18,Namn:'NSK Team 18','Säsong':'2026'},{id:22,Namn:'Other','Säsong':'2026'}],poolspel:[{id:10,Lag:[18],Aktiv:true,'Antal lag':1,'Antal matcher':2},{id:20,Lag:[22],Aktiv:true}],matchkonfiguration:[{id:30,Poolspel:[10],Lagnummer:1,Matchnummer:1,'Antal spelare':1,Målvakt:[1],'Spelare på plan':[1,2]}],laguppstallningar:[{id:40,Poolspel:[10],Matchkonfiguration:[30],Persontyp:{value:'Spelare'},'Person-ID':2,Sorteringsordning:1}],bytesschema:[],matcher:[],malvaktsstatistik:[],tranare:[{id:70,Namn:'Coach',Lag:[18]},{id:71,Namn:'Other coach',Lag:[22]}]};const ids=Object.fromEntries(Object.keys(data).map((k,i)=>[k,i+1])),tables=Object.fromEntries(Object.entries(ids).map(([k,v])=>[v,k]));let failLineup=false,calls=[],origins=[];const kv=new Map();const started=new Set();const batches=[];
 const env={...f.env,NSK_POOL_FLOW_ENABLED:'true',SHIFT_LOCK:{idFromName:x=>x,get:key=>({fetch:async(_url,init)=>{const a=JSON.parse(init.body).action;if(a==='markStarted')started.add(key);return Response.json({ok:true,started:started.has(key)});}})},NSK_TRAINERS:{get:async k=>kv.has(k)?JSON.parse(kv.get(k)):null,put:async(k,v)=>kv.set(k,v),delete:async k=>kv.delete(k)}};
 const fetcher=async(input,init={})=>{const u=new URL(input),parts=u.pathname.split('/').filter(Boolean),table=tables[parts[4]],id=Number(parts[5]);assert.ok(table,input);if(parts[5]==='batch'&&init.method==='PATCH'){
 await hooks.batching?.();
 const {items}=JSON.parse(init.body);
 batches.push(items);
 return Response.json({items:items.map(x=>Object.assign(data[table].find(r=>r.id===x.id),x))});
 }if(init.method==='DELETE'){await hooks.deleting?.();calls.push([table,id]);data[table]=data[table].filter(r=>r.id!==id);return new Response(null,{status:204});}if(id&&init.method==='PATCH'){const target=data[table].find(r=>r.id===id);if(!target)return new Response(null,{status:404});Object.assign(target,JSON.parse(init.body));return Response.json(target);}if(id)return data[table].some(r=>r.id===id)?Response.json(data[table].find(r=>r.id===id)):new Response(null,{status:404});await hooks.listing?.(table);return Response.json({results:data[table],next:null});};
 const delegate=async req=>{const url=new URL(req.url);if(req.method==='GET')return Response.json({ok:true,results:data.poolspel});const b=await req.json();if(url.pathname.startsWith('/api/matchkonfiguration')){await hooks.saving?.(b);let r=data.matchkonfiguration.find(r=>r.id===Number(url.pathname.split('/').pop()));if(!r){r={id:31,Poolspel:[b.pool_id],Lagnummer:b.lag_no,Matchnummer:b.match_no};data.matchkonfiguration.push(r);}Object.assign(r,{Starttid:b.start_time,Motståndare:b.opponent,Plan:b.plan,'Antal spelare':b.player_count,Målvakt:b.goalie_player_id?[b.goalie_player_id]:[],'Spelare på plan':b.players_on_field});return Response.json({ok:true,row:r});}if(url.pathname.startsWith('/api/laguppstallningar'))return Response.json({ok:!failLineup},{status:failLineup?502:200});if(url.pathname==='/api/lagpersonal'){const r={id:'uuid',name:b.name,role:b.role};await env.NSK_TRAINERS.put('lagpersonal:team:18',JSON.stringify([r]));return Response.json({ok:true,row:r},{status:201});}return Response.json({ok:true});};
 const original=async req=>{if(!['GET','OPTIONS'].includes(req.method))origins.push(req.headers.get('Origin'));const result=await delegate(req);const headers=new Headers(result.headers);if(req.headers.get('Origin')==='https://zprcsv92cy-cmyk.github.io')headers.set('Access-Control-Allow-Origin',req.headers.get('Origin'));return new Response(result.body,{status:result.status,headers});};
 const handler=withPagesOrigin(withPoolFlow(original,{resolveTables:()=>ids,listTeams:async()=>{await hooks.authorizing?.();return data.lag;},verifyIdentity:async(e,token)=>token==='a'.repeat(43)?{id:'user',permissions:['read'],memberships:[{team_id:'NSK Team 18'}]}:null,authorize:(actor,team)=>({allowed:team==='NSK Team 18',status:403,reason:'Forbidden'}),fetcher}));
 const request=(path,method='POST',body={},token='a'.repeat(43),origin)=>handler(new Request('https://test'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(origin?{Origin:origin}:{}),'Content-Type':'application/json'},...(['GET','DELETE'].includes(method)?{}:{body:JSON.stringify(body)})}),env);
 const config={pool_id:10,lag_no:1,match_no:1,start_time:'10:00',opponent:'Away',plan:'Plan 1',player_count:1,goalie_player_id:1,players_on_field:[1,2]};
 return {request,data,env,f,calls,origins,config,batches,started,fail(value){failLineup=value;}};
}
test('closed pools reject writes, missing/foreign identity denied, reopen remains delegated',async t=>{const x=await setup(t);assert.equal((await x.request('/api/poolspel/10/lineup','POST',{},null)).status,401);assert.equal((await x.request('/api/poolspel/20/lineup','POST',{})).status,403);x.data.poolspel[0].Aktiv=false;assert.equal((await x.request('/api/poolspel/10/lineup','POST',{config:x.config,players:[2],coaches:[]})).status,409);assert.equal((await x.request('/api/poolspel/10/aktiv','PATCH',{active:true})).status,200);});
test('partial lineup save blocks play until explicit retry, concurrent lease denied',async t=>{const x=await setup(t),body={config:x.config,players:[2],coaches:[]};x.fail(true);assert.equal((await x.request('/api/poolspel/10/lineup','POST',body)).status,502);assert.equal((await x.request('/api/bytesschema/save','POST',{pool_id:10,lag_no:1,match_no:1,shifts:[]})).status,409);x.fail(false);assert.equal((await x.request('/api/poolspel/10/lineup','POST',body)).status,200);assert.equal((await x.request('/api/bytesschema/save','POST',{pool_id:10,lag_no:1,match_no:1,shifts:[]})).status,200);await x.f.db.prepare('UPDATE pool_flow_saves SET lease_until=?').bind(Date.now()+60000).run();assert.equal((await x.request('/api/poolspel/10/lineup','POST',body)).status,409);});
test('metadata preserved independently and player changes locked after first shift',async t=>{const x=await setup(t);x.data.bytesschema.push({id:50,Poolspel:[10],Lagnummer:1,Matchnummer:1,Genomfört:true});assert.equal((await x.request('/api/poolspel/10/lineup','POST',{config:x.config,players:[2],coaches:[]})).status,409);const r=await x.request('/api/poolspel/10/match-info','POST',{pool_id:10,lag_no:1,match_no:1,start_time:'11:00',opponent:'New',plan:'Plan 2'});assert.equal(r.status,200);assert.equal(x.data.matchkonfiguration[0].Starttid,'11:00');assert.deepEqual(x.data.matchkonfiguration[0]['Spelare på plan'],[1,2]);});
test('delete resumes in batches, deletes linked rows before parent and cannot touch another team',async t=>{const x=await setup(t);x.data.bytesschema=Array.from({length:18},(_,i)=>({id:100+i,Poolspel:[10]}));assert.equal((await x.request('/api/poolspel/20','DELETE')).status,403);let r=await x.request('/api/poolspel/10','DELETE');assert.equal((await r.json()).pending,true);assert.equal((await x.request('/api/poolspel/10/aktiv','PATCH',{active:true})).status,409);const listed=await (await x.request('/api/poolspel','GET')).json();assert.deepEqual(listed.results.map(r=>r.id),[10,20]);assert.equal(listed.results[0].nsk_deleting,true);r=await x.request('/api/poolspel/10','DELETE');assert.equal((await r.json()).deleted,true);assert.deepEqual(x.calls.at(-1),['poolspel',10]);assert.equal(x.data.laguppstallningar.length,0);assert.equal(x.data.poolspel[0].id,20);assert.equal((await (await x.request('/api/poolspel/10','DELETE')).json()).deleted,true);});
test('material duty selects trusted coach and retains coach identity without app grants',async t=>{const x=await setup(t);assert.equal((await x.request('/api/lagpersonal/coach?team_id=18','POST',{coach_id:71})).status,403);let r=await x.request('/api/lagpersonal/coach?team_id=18','POST',{coach_id:70});assert.equal(r.status,201);const body=await r.json();assert.equal(body.row.coach_id,70);assert.equal(body.row.role,'Materialförvaltare');r=await x.request('/api/lagpersonal/coach?team_id=18','POST',{coach_id:70});assert.equal(r.status,200);assert.equal((await x.env.NSK_TRAINERS.get('lagpersonal:team:18')).length,1);});

test('pool material uses only registered team equipment staff, supports multiple choices and checks revision',async t=>{const x=await setup(t);await x.env.NSK_TRAINERS.put('lagpersonal:team:18',JSON.stringify([{id:'material-a',name:'Material A',role:'Materialförvaltare'},{id:'material-b',name:'Material B',role:'equipment'},{id:'leader',name:'Leader',role:'Lagledare'}]));let r=await x.request('/api/poolspel/10/material','GET');const first=await r.json();assert.deepEqual(first.options.map(p=>p.name),['Material A','Material B']);assert.equal(first.revision,0);r=await x.request('/api/poolspel/10/material','PUT',{staff_ids:['material-a','material-b'],revision:0});assert.equal(r.status,200);assert.equal((await r.json()).revision,1);r=await x.request('/api/poolspel/10/material','GET');assert.equal((await r.json()).name,'Material A, Material B');assert.equal((await x.request('/api/poolspel/10/material','PUT',{staff_ids:[],revision:0})).status,409);for(const ids of [['leader'],['foreign'],['material-a','material-a']])assert((await x.request('/api/poolspel/10/material','PUT',{staff_ids:ids,revision:1})).status>=400);assert.equal((await x.request('/api/poolspel/10/material','PUT',{coach_id:70,revision:1})).status,403);x.data.poolspel[0].Aktiv=false;assert.equal((await x.request('/api/poolspel/10/material','PUT',{staff_ids:[],revision:1})).status,409);assert.equal((await x.request('/api/poolspel/10/material','GET')).status,200);});

test('legacy coach selection is preserved but never offered as an equipment option without registration',async t=>{const x=await setup(t);await x.f.db.prepare('INSERT INTO pool_flow_equipment VALUES(?,?,?)').bind(10,70,3).run();let data=await (await x.request('/api/poolspel/10/material','GET')).json();assert.equal(data.legacy_name,'Coach');assert.deepEqual(data.options,[]);assert.equal(data.revision,3);await x.env.NSK_TRAINERS.put('lagpersonal:team:18',JSON.stringify([{id:'registered',name:'Coach',coach_id:70,role:'Materialförvaltare'}]));data=await (await x.request('/api/poolspel/10/material','GET')).json();assert.deepEqual(data.staff_ids,['registered']);assert.equal(data.legacy_name,'');let r=await x.request('/api/poolspel/10/material','PUT',{staff_ids:[],revision:3});assert.equal(r.status,200);data=await (await x.request('/api/poolspel/10/material','GET')).json();assert.equal(data.revision,4);assert.deepEqual(data.staff_ids,[]);assert.equal(data.name,'');});

test('changing only shift duration is allowed after checked shifts; other structure stays protected; retime scoped and closed guarded',async t=>{
 const x=await setup(t);x.data.bytesschema.push({id:90,Poolspel:[10],Lagnummer:1,Matchnummer:1,Bytenummer:1,Genomfört:true});Object.assign(x.data.poolspel[0],{'Antal lag':1,'Antal matcher':2,'Spelare på plan':3,Perioder:1,Periodtid:15,Bytestid:90});
 assert.equal((await x.request('/api/poolspel/10','PATCH',{sub_time:120})).status,200);
 assert.equal((await x.request('/api/poolspel/10','PATCH',{period_time:20})).status,409);
 let received;x.env.SHIFT_LOCK.get=()=>({fetch:async(url,init)=>{received=JSON.parse(init.body);return Response.json({ok:true,updated:true});}});
 assert.equal((await x.request('/api/bytesschema/retime','POST',{pool_id:10,lag_no:1,match_no:1})).status,200);assert.deepEqual(received,{action:'save',retime:true,pool_id:10,lag_no:1,match_no:1});
 assert.equal((await x.request('/api/bytesschema/retime','POST',{pool_id:20,lag_no:1,match_no:1})).status,403);
 x.data.poolspel[0].Aktiv=false;assert.equal((await x.request('/api/bytesschema/retime','POST',{pool_id:10,lag_no:1,match_no:1})).status,409);
});


test('simultaneous lineup saves from the same base never silently overwrite each other',async t=>{
 const x=await setup(t);x.env.NSK_MULTIUSER_ENABLED='true';
 const base=lineupSnapshot(x.data.matchkonfiguration[0],x.data.laguppstallningar);
 const a={config:{...x.config,opponent:'Leader A'},players:[2],coaches:[],base};
 const b={config:{...x.config,opponent:'Leader B'},players:[2],coaches:[],base};
 const responses=await Promise.all([x.request('/api/poolspel/10/lineup','POST',a),x.request('/api/poolspel/10/lineup','POST',b)]);
 assert.deepEqual(responses.map(r=>r.status).sort((a,b)=>a-b),[200,409]);
 assert(['Leader A','Leader B'].includes(x.data.matchkonfiguration[0].Motståndare));
 assert.equal((await x.f.db.prepare('SELECT status FROM pool_flow_saves WHERE pool_id=10').first()).status,'ready');
});

test('conflicted lineup can be reviewed against a fresh base and saved without overwriting the first editor',async t=>{
 const x=await setup(t);x.env.NSK_MULTIUSER_ENABLED='true';
 const stale=lineupSnapshot(x.data.matchkonfiguration[0],x.data.laguppstallningar);
 const first=await x.request('/api/poolspel/10/lineup','POST',{config:{...x.config,opponent:'First editor'},players:[2],coaches:[],base:stale});
 assert.equal(first.status,200);
 const rejected=await x.request('/api/poolspel/10/lineup','POST',{config:{...x.config,opponent:'Second editor'},players:[2],coaches:[],base:stale});
 assert.equal(rejected.status,409);
 assert.equal(x.data.matchkonfiguration[0].Motståndare,'First editor');
 const fresh=lineupSnapshot(x.data.matchkonfiguration[0],x.data.laguppstallningar);
 const retried=await x.request('/api/poolspel/10/lineup','POST',{config:{...x.config,opponent:'Second editor'},players:[2],coaches:[],base:fresh});
 assert.equal(retried.status,200);
 assert.equal(x.data.matchkonfiguration[0].Motståndare,'Second editor');
 assert.equal((await x.f.db.prepare('SELECT status FROM pool_flow_saves WHERE pool_id=10').first()).status,'ready');
});

test('multiuser lineup rejects stale editors and missing bases without blocking the match or changing saved data',async t=>{
 const x=await setup(t);x.env.NSK_MULTIUSER_ENABLED='true';
 const base=lineupSnapshot(x.data.matchkonfiguration[0],x.data.laguppstallningar);
 const body={config:{...x.config,opponent:'Updated by A'},players:[2],coaches:[],base};
 const first=await x.request('/api/poolspel/10/lineup','POST',body);assert.equal(first.status,200);assert((await first.json()).base);
 const second=await x.request('/api/poolspel/10/lineup','POST',{...body,config:{...x.config,start_time:'11:00'}});assert.equal(second.status,409);
 assert.equal(x.data.matchkonfiguration[0].Motståndare,'Updated by A');
 assert.equal((await x.f.db.prepare('SELECT status FROM pool_flow_saves WHERE pool_id=10').first()).status,'ready');
 assert.equal((await x.request('/api/poolspel/10/lineup','POST',{config:x.config,players:[2],coaches:[]})).status,428);
 const fresh=lineupSnapshot(x.data.matchkonfiguration[0],x.data.laguppstallningar);
 assert.equal((await x.request('/api/poolspel/10/match-info','POST',{...x.config,start_time:'11:00',opponent:'Updated by A',base:fresh})).status,200);
 assert.equal((await x.request('/api/poolspel/10/match-info','POST',{...x.config,base:fresh})).status,409);
 assert.equal(x.data.matchkonfiguration[0].Starttid,'11:00');
 assert.equal((await x.request('/api/matchkonfiguration/30','PATCH',x.config)).status,428);
});

test('delegated match saves preserve allowed origin on success and on partial failure',async t=>{
 for(const origin of ['https://zprcsv92cy-cmyk.github.io','https://nsk18.pages.dev']){
  const x=await setup(t);x.env.NSK_PAGES_MIGRATION_ENABLED='true';
  let r=await x.request('/api/poolspel/10/match-info','POST',{pool_id:10,lag_no:1,match_no:1,start_time:'12:00'},'a'.repeat(43),origin);
  assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);assert.equal(x.data.matchkonfiguration[0].Starttid,'12:00');
  x.fail(true);r=await x.request('/api/poolspel/10/lineup','POST',{config:x.config,players:[2],coaches:[]},'a'.repeat(43),origin);
  assert.equal(r.status,502);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);assert(x.origins.every(o=>o==='https://zprcsv92cy-cmyk.github.io'));
 }
});
test('untrusted origins remain rejected before any delegated save',async t=>{
 const x=await setup(t);x.env.NSK_PAGES_MIGRATION_ENABLED='true';
 const r=await x.request('/api/poolspel/10/match-info','POST',{pool_id:10,lag_no:1,match_no:1,start_time:'12:00'},'a'.repeat(43),'https://evil.test');
 assert.equal(r.status,403);assert.equal(r.headers.get('Access-Control-Allow-Origin'),null);assert.equal(x.origins.length,0);assert.equal(x.data.matchkonfiguration[0].Starttid,undefined);
});

const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
test('deletion waits for an active match save and then includes the new child row',async t=>{
 const started=deferred(),release=deferred();const x=await setup(t,{saving:async()=>{started.resolve();await release.promise;}});x.env.NSK_MULTIUSER_ENABLED='true';
 const saving=x.request('/api/poolspel/10/lineup','POST',{config:{...x.config,match_no:2},players:[2],coaches:[],base:lineupSnapshot(null,[])});
 try{await started.promise;assert.equal((await x.request('/api/poolspel/10','DELETE')).status,409);assert.equal(x.calls.length,0);release.resolve();assert.equal((await saving).status,200);let r=await x.request('/api/poolspel/10','DELETE');while((await r.clone().json()).pending)r=await x.request('/api/poolspel/10','DELETE');assert.equal((await r.json()).deleted,true);assert.equal(x.data.matchkonfiguration.filter(r=>r.Poolspel.includes(10)).length,0);assert.equal(x.data.poolspel.some(r=>r.id===10),false);assert.equal((await x.f.db.prepare('SELECT COUNT(*) AS n FROM pool_flow_operations').first()).n,0);}finally{release.resolve();await saving;}
});
test('a writer authorized before deletion cannot register after the deletion marker is created',async t=>{
 const started=deferred(),releaseWriter=deferred(),planning=deferred(),releasePlan=deferred();let first=true;
 const x=await setup(t,{authorizing:async()=>{if(first){first=false;started.resolve();await releaseWriter.promise;}},listing:async table=>{if(table==='matchkonfiguration'){planning.resolve();await releasePlan.promise;}}});
 const saving=x.request('/api/poolspel/10/lineup','POST',{config:{...x.config,match_no:2},players:[2],coaches:[]});let deleting;
 try{await started.promise;deleting=x.request('/api/poolspel/10','DELETE');await planning.promise;const listed=await(await x.request('/api/poolspel','GET')).json();assert.equal(listed.results.find(r=>r.id===10).nsk_deleting,true);releaseWriter.resolve();assert.equal((await saving).status,409);releasePlan.resolve();assert.equal((await(await deleting).json()).deleted,true);assert.equal(x.data.matchkonfiguration.length,0);}finally{releaseWriter.resolve();releasePlan.resolve();await saving;if(deleting)await deleting;}
});
test('failed deletion planning removes its marker and permits a later ordinary save',async t=>{
 const x=await setup(t);x.data.laguppstallningar.push({id:41,Poolspel:[10,20],Matchkonfiguration:[30]});assert.equal((await x.request('/api/poolspel/10','DELETE')).status,409);assert.equal(x.calls.length,0);assert.equal((await x.f.db.prepare('SELECT COUNT(*) AS n FROM pool_flow_deletions').first()).n,0);assert.equal((await x.request('/api/poolspel/10/match-info','POST',{pool_id:10,lag_no:1,match_no:1,start_time:'11:00'})).status,200);assert.equal((await x.f.db.prepare('SELECT COUNT(*) AS n FROM pool_flow_operations').first()).n,0);
});
test('the deletion gate preserves concurrent saves to independent matches',async t=>{
 const started=deferred(),release=deferred();const x=await setup(t,{saving:async body=>{if(body.match_no===1){started.resolve();await release.promise;}}});const first=x.request('/api/poolspel/10/lineup','POST',{config:x.config,players:[2],coaches:[]});
 try{await started.promise;assert.equal((await x.request('/api/poolspel/10/lineup','POST',{config:{...x.config,match_no:2},players:[2],coaches:[]})).status,200);release.resolve();assert.equal((await first).status,200);assert.equal((await x.f.db.prepare('SELECT COUNT(*) AS n FROM pool_flow_operations').first()).n,0);}finally{release.resolve();await first;}
});

test('a verified unchanged lineup save performs no delegated write and stale bases still fail',async t=>{
 let writes=0;const x=await setup(t,{saving:async()=>writes++});x.env.NSK_MULTIUSER_ENABLED='true';
 Object.assign(x.data.matchkonfiguration[0],{Starttid:'10:00',Motståndare:'Away',Plan:'Plan 1'});
 const base=lineupSnapshot(x.data.matchkonfiguration[0],x.data.laguppstallningar);
 const body={config:x.config,players:[2],coaches:[],base};let r=await x.request('/api/poolspel/10/lineup','POST',body);
 assert.equal(r.status,200);assert.equal((await r.json()).unchanged,true);assert.equal(writes,0);
 x.data.matchkonfiguration[0].Motståndare='Changed remotely';r=await x.request('/api/poolspel/10/lineup','POST',body);assert.equal(r.status,409);assert.equal(writes,0);
 x.data.matchkonfiguration[0].Motståndare='Away';await x.f.db.prepare("UPDATE pool_flow_saves SET status='pending' WHERE pool_id=10").run();r=await x.request('/api/poolspel/10/lineup','POST',body);assert.equal(r.status,200);assert.notEqual((await r.json()).unchanged,true);assert.equal(writes,1,'a pending save must finish its writes even when the requested values match');
});

test('match-info edits legacy incomplete lineup without changing player fields',async t=>{
 const x=await setup(t),row=x.data.matchkonfiguration[0];
 row['Antal spelare']=null;row.Målvakt=[1];row['Spelare på plan']=[1,2];
 const before={count:row['Antal spelare'],goalie:[...row.Målvakt],players:[...row['Spelare på plan']]};
 const response=await x.request('/api/poolspel/10/match-info','POST',{pool_id:10,lag_no:1,match_no:1,start_time:'12:30',opponent:'New opponent',plan:'Plan 2'});
 assert.equal(response.status,200,await response.text());
 assert.equal(row.Starttid,'12:30');assert.equal(row.Motståndare,'New opponent');assert.equal(row.Plan,'Plan 2');
 assert.equal(row['Antal spelare'],before.count);assert.deepEqual(row.Målvakt,before.goalie);assert.deepEqual(row['Spelare på plan'],before.players);
});

test('match-info does not validate populated but inconsistent legacy player fields',async t=>{
 const x=await setup(t),row=x.data.matchkonfiguration[0];
 row['Antal spelare']=4;row.Målvakt=[1];row['Spelare på plan']=[2,3];
 const before={count:row['Antal spelare'],goalie:[...row.Målvakt],players:[...row['Spelare på plan']]};
 const response=await x.request('/api/poolspel/10/match-info','POST',{pool_id:10,lag_no:1,match_no:1,start_time:'12:30',opponent:'Järna SK Svart',plan:'Plan 2'});
 assert.equal(response.status,200,await response.text());
 assert.equal(row.Starttid,'12:30');assert.equal(row.Motståndare,'Järna SK Svart');
 assert.equal(row['Antal spelare'],before.count);assert.deepEqual(row.Målvakt,before.goalie);assert.deepEqual(row['Spelare på plan'],before.players);
});

const newSwapFixture=async(t,hooks)=>{
 const x=await setup(t,hooks),mock=poolSwapData();
 x.data.poolspel[0]=mock.pool;
 x.data.matchkonfiguration=mock.configs;
 x.data.bytesschema=mock.shifts;
 x.env.NSK_PAGES_MIGRATION_ENABLED='true';
 const origin='https://nsk18.pages.dev', token='a'.repeat(43);
 const call=(body,path='/api/poolspel/10/shift-swap',user=token)=>x.request(path,'POST',{lag_no:1,...body},user,origin);
 return {...x,call};
};
test('swap preview does not write; save patches only selected matches in one batch and rejects stale preview',async t=>{
 const x=await newSwapFixture(t), first=await x.call({mode:'inspect'});
 assert.equal(first.status,200);assert.equal(first.headers.get('Access-Control-Allow-Origin'),'https://nsk18.pages.dev');
 const {revision,matches}=await first.json();
 assert.deepEqual(matches,[{no:2,lock:''},{no:3,lock:''},{no:4,lock:''}]);
 const before=structuredClone(x.data.bytesschema);
 const body={revision,players:[1,4],matches:[2,3]};
 const preview=await (await x.call({mode:'preview',...body})).json();
 assert.equal(preview.equal,true);assert.equal(preview.changes,6);assert.deepEqual(x.data.bytesschema,before);
 assert.equal((await x.call({mode:'save',...body,matches:[2]})).status,409);
 assert.equal(x.batches.length,0);
 assert.equal((await x.call({mode:'save',...body},undefined,null)).status,401);
 assert.equal((await x.call({mode:'save',...body})).status,200);
 assert.equal(x.batches.length,1);assert.deepEqual(x.batches[0].map(r=>r.id),[200,201,202,300,301,302]);
 for(const old of before.filter(r=>r.Lagnummer!==1||![2,3].includes(r.Matchnummer)))assert.deepEqual(x.data.bytesschema.find(r=>r.id===old.id),old);
 assert.equal((await x.call({mode:'save',...body})).status,409);
});
test('match starts and pool writes cannot slip into a multi-match swap',async t=>{
 const inBatch=deferred(),free=deferred();
 const x=await newSwapFixture(t,{batching:async()=>{inBatch.resolve();await free.promise;}});
 const {revision}=await (await x.call({mode:'inspect'})).json();
 const body={mode:'save',revision,players:[1,4],matches:[2,3]};
 const saving=x.call(body);
 try {
  await Promise.race([inBatch.promise,saving.then(r=>{throw Error('Saving failed: '+r.status);})]);
  assert.equal((await x.call({match_no:3},'/api/poolspel/10/match-start')).status,409);
  assert.equal((await x.request('/api/poolspel/10','DELETE')).status,409);
 } finally {free.resolve();}
 assert.equal((await saving).status,200);
 assert.equal((await x.call({match_no:3},'/api/poolspel/10/match-start')).status,200);
 assert(x.started.has('10:1:3'));
 const reloaded=await (await x.call({mode:'inspect'})).json();
 assert.equal(reloaded.matches.find(m=>m.no===3).lock,'Startad');
 assert.equal((await x.call({...body,revision:reloaded.revision})).status,409);
 assert.equal(x.batches.length,1);
});

test('unfinished match 4 does not block generating match 1–3, but match 4 and whole-pool operations stay guarded',async t=>{
 const x=await setup(t);
 x.data.poolspel[0]['Antal matcher']=4;
 const calls=[];
 x.env.SHIFT_LOCK.get=key=>({fetch:async(_url,init)=>{calls.push([key,JSON.parse(init.body).action]);return Response.json({ok:true});}});
 await x.f.db.prepare("INSERT INTO pool_flow_saves(pool_id,lag_no,match_no,status) VALUES(10,1,4,'pending')").run();
 for(const match_no of [1,2,3])assert.equal((await x.request('/api/bytesschema/save','POST',{pool_id:10,lag_no:1,match_no,shifts:[]})).status,200);
 const blocked=await x.request('/api/bytesschema/save','POST',{pool_id:10,lag_no:1,match_no:4,shifts:[]});
 assert.equal(blocked.status,409);
 assert.match((await blocked.json()).error,/den här matchen/);
 assert.equal((await x.request('/api/poolspel/10/shift-swap','POST',{mode:'inspect',lag_no:1})).status,409);
 assert.equal((await x.request('/api/bytesschema/retime','POST',{pool_id:10,lag_no:1,match_no:1})).status,409);
 assert.deepEqual(calls,[[ '10:1:1','save'],['10:1:2','save'],['10:1:3','save']]);
});
