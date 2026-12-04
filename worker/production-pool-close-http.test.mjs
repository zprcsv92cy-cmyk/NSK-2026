import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture} from '../scripts/helpers/auth-d1-fixture.mjs';

test('actual Worker close route verifies grants, ownership, database persistence and test-table mapping',async t=>{
 const f=await fixture(t);
 await f.db.prepare('CREATE TABLE pool_calendar_imports(pool_id INTEGER PRIMARY KEY)').run();
 for(const filename of ['20261026_pool_flow.sql','20261029_pool_flow_operations.sql']){
  for(const sql of readFileSync(new URL('../migrations/'+filename,import.meta.url),'utf8').split(';').filter(s=>s.trim()))await f.db.prepare(sql).run();
 }
 await f.db.prepare('INSERT INTO auth_team_memberships VALUES(?,?,?)').bind(f.delegate,'NSK Testlag 2','coach').run();
 await f.db.prepare('DELETE FROM auth_team_memberships WHERE user_id=? AND team_id=?').bind(f.delegate,'NSK Team 18').run();
 for(const actor of [f.user,f.delegate])await f.db.prepare('INSERT INTO auth_user_permissions VALUES(?,?)').bind(actor,'pool:finish').run();
 await f.db.prepare("UPDATE auth_team_memberships SET role='coach' WHERE user_id=?").bind(f.user).run();
 const teams=[{id:18,Namn:'NSK Team 18','Säsong':'2026'},{id:19,Namn:'NSK Testlag 2','Säsong':'2026'}];
 const rows=new Map([[10,{id:10,Lag:[{id:18}],Aktiv:true,Status:'Planerat'}],[20,{id:20,Lag:[{id:19}],Aktiv:true,Status:'Planerat'}]]);
 const writes=[],duringVerification=new Set();
 const tableIds={lag:9001,spelare:9002,tranare:9003,poolspel:9004,matcher:9005,laguppstallningar:9006,bytesschema:9007,malvaktsstatistik:9008,spelaretranare:9009,matchkonfiguration:9010};
 const tablesSeen=new Set();let failVerification=false,failWrite=false,changeOwnerOnRead=0,ownerReads=0;
 const fetchBefore=globalThis.fetch;
 globalThis.fetch=async(input,init={})=>{
  const u=new URL(input),parts=u.pathname.split('/'),table=Number(parts[5]),id=Number(parts[6]);
  assert.equal(u.origin,'https://api.baserow.io');
  assert.equal(init.headers.Authorization,'Token synthetic');
  tablesSeen.add(table);
  if([tableIds.lag,1255083].includes(table)){assert.ok(!id);return Response.json({results:teams,next:null});}
  if(![tableIds.poolspel,1255101].includes(table))throw Error('Unexpected mocked table: '+table);
  if(!id)return Response.json({results:[...rows.values()],next:null});
  if(!rows.has(id))return new Response(null,{status:404});
  const row=rows.get(id);
  if(id===20&&init.method!=='PATCH'&&changeOwnerOnRead&&++ownerReads===changeOwnerOnRead)row.Lag=[{id:18}];
  if(init.method==='PATCH'){
   if(failWrite)return new Response(null,{status:500});
   const patch=JSON.parse(init.body);writes.push({table,id,patch});Object.assign(row,patch);duringVerification.add(id);
  }else if(duringVerification.has(id)&&failVerification)return new Response(null,{status:502});
  else duringVerification.delete(id);
  return Response.json(row);
 };
 t.after(()=>{globalThis.fetch=fetchBefore;});
 const {default:worker}=await import('./production-api-v42-reference.js');
 const env={...f.env,BASEROW_TABLE_IDS:tableIds,BASEROW_TOKEN:'synthetic',NSK_POOL_FLOW_ENABLED:'true',NSK_REQUIRE_PERSONAL_POOL_WRITES:'true'};
 const request=(id,token,active=false)=>worker.fetch(new Request('https://isolated-api.example.test/api/poolspel/'+id+'/aktiv',{
  method:'PATCH',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify({active})
 }),env,{});
 let r=await request(10,null);assert.equal(r.status,401);
 r=await request(20,f.tokens.user);assert.equal(r.status,403);
 r=await request(20,f.tokens.delegate,true);assert.equal(r.status,403);
 assert.deepEqual(writes,[]);
 r=await request(20,f.tokens.delegate);assert.equal(r.status,200,JSON.stringify(await r.clone().json()));
 assert.deepEqual((await r.json()).row,{id:20,Lag:[{id:19}],Aktiv:false,Status:'Avslutat'});
 assert.equal(rows.get(10).Aktiv,true);
 assert.deepEqual(writes,[{table:tableIds.poolspel,id:20,patch:{Status:'Avslutat',Aktiv:false}}]);
 const reloaded=await worker.fetch(new Request('https://isolated-api.example.test/api/poolspel?team_id=19',{
  headers:{Authorization:'Bearer '+f.tokens.delegate}
 }),env,{});
 assert.equal(reloaded.status,200,JSON.stringify(await reloaded.clone().json()));
 assert.deepEqual((await reloaded.json()).results.map(({id,Aktiv,Status})=>({id,Aktiv,Status})),[{id:20,Aktiv:false,Status:'Avslutat'}]);
 assert.deepEqual([...tablesSeen].sort(),[tableIds.lag,tableIds.poolspel]);
 changeOwnerOnRead=3;ownerReads=0;
 r=await request(20,f.tokens.delegate);assert.equal(r.status,403);
 assert.equal(writes.length,1,'must re-check ownership immediately before writing');
 changeOwnerOnRead=0;
 failWrite=true;r=await request(10,f.tokens.user);assert.equal(r.status,502);assert.equal(rows.get(10).Aktiv,true);
 failWrite=false;failVerification=true;r=await request(10,f.tokens.user);assert.equal(r.status,502);
 assert.match((await r.json()).error,/sparade status kunde inte kontrolleras/);
 assert.equal(rows.get(10).Aktiv,false,'write may have committed; failure does not certify unchanged data');
});
