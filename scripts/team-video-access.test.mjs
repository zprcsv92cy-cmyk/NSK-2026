import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/team-video.mjs';

const origin='https://nsk18.pages.dev', token='a'.repeat(43), mockUser={user:{id:'demo',name:'Testledare'},memberships:[{team_id:'NSK Team 18',role:'viewer'}],permissions:['read']};
function fixture(auth=()=>Response.json(mockUser)){
 const calls=[];
 const env={AUTH_SERVICE:{async fetch(url,options){calls.push(['auth',url,options.headers.Authorization,options.redirect]);return auth();}},
  VIDEO_ROOM:{getByName(name){assert.equal(name,'NSK Team 18');return {async fetch(r){calls.push(['room',new URL(r.url).pathname,r.method, r.method==='POST'?await r.json():null]);return Response.json({active:false});}};}}};
 const req=(path='/meeting',extra={})=>worker.fetch(new Request('https://video.test'+path,{...extra,headers:{Origin:origin,Authorization:'Bearer '+token,...extra.headers}}),env);
 return {req,calls};
}
test('meeting route admits authorized team members with exact browser-origin and server-verified name',async()=>{
 const f=fixture(),r=await f.req('/meeting/start',{method:'POST',body:'{"name":"Forged"}'});
 assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
 assert.equal(f.calls[0][1],'https://nsk-auth.peter-hasselberg.workers.dev/api/auth/me');
 assert.equal(f.calls[0][3],'manual');
 assert.deepEqual(f.calls[1],['room','/meeting/start','POST',{uid:'demo',name:'Testledare',sid:null}]);
});
test('anonymous sessions, expired sessions, missing grants and other teams never reach a room',async()=>{
 for(const [auth,headers,want] of [
  [undefined,{Authorization:''},401],
  [()=>new Response(null,{status:401}),{},401],
  [()=>Response.json({...mockUser,permissions:[]}),{},403],
  [()=>Response.json({...mockUser,memberships:[{team_id:'Annan förening'}]}),{},403],
  [()=>new Response(null,{status:302,headers:{Location:'https://unrelated.invalid'}}),{},503],
  [()=>{throw Error('offline');},{},503],
 ]){
  const f=fixture(auth);assert.equal((await f.req('/meeting/start',{method:'POST',headers})).status,want);
  assert(!f.calls.some(c=>c[0]==='room'));
 }
});
test('preflight is scoped, preview and lookalike origins are rejected',async()=>{
 const f=fixture();
 const headers={'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'};
 assert.equal((await f.req('/meeting/join',{method:'OPTIONS',headers})).status,204);
 assert.equal((await f.req('/meeting/join',{method:'OPTIONS',headers:{...headers,'Access-Control-Request-Method':'GET'}})).status,403);
 assert.equal((await f.req('/meeting/join',{method:'POST',headers:{Origin:'https://test.nsk18.pages.dev'}})).status,404);
 assert.equal((await f.req('/meeting/join',{method:'POST',headers:{Origin:'https://nsk18.pages.dev.evil.invalid'}})).status,404);
 assert.equal(f.calls.length,0);
});
test('renewal is validated before reaching the room, socket requires a separate short-lived ticket',async()=>{
 const f=fixture();
 assert.equal((await f.req('/meeting/renew',{method:'POST',body:'{"sid":"bad"}'})).status,400);
 assert.equal((await f.req('/meeting/renew',{method:'POST',body:' '.repeat(400)})).status,400);
 assert.equal((await f.req('/meeting/socket',{headers:{Upgrade:'websocket','Sec-WebSocket-Protocol':'nsk.'+token}})).status,401);
 const sid='11111111-2222-3333-4444-555555555555';
 assert.equal((await f.req('/meeting/renew',{method:'POST',body:JSON.stringify({sid})})).status,200);
 assert.deepEqual(f.calls.at(-1),['room','/meeting/renew','POST',{uid:'demo',name:'Testledare',sid}]);
});
