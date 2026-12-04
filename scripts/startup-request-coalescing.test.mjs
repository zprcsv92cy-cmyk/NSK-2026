import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,readdirSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=file=>readFileSync(new URL(file,root),'utf8');

test('each protected page loads config once before the gate, including versioned formerly duplicated copies',()=>{
 const formerlyDuplicated=new Set(['bytesschema','lag','laguppstallning','malvaktsstatistik','matchvy','mittkonto','skapapoolspel','startsida','truppen']);
 const protectedPages=[];
 for(const entry of readdirSync(root,{withFileTypes:true})){
  if(!entry.isDirectory())continue;
  let html;try{html=read(entry.name+'/index.html');}catch{continue;}
  const gate=html.indexOf('login-gate.js');if(gate<0)continue;
  protectedPages.push(entry.name);
  assert.equal((html.match(/config\.js/g)||[]).length,1,entry.name);
  const config=html.indexOf('config.js');assert(config>=0&&config<gate,entry.name);
  if(formerlyDuplicated.has(entry.name)){
    const version=html.match(/version\.js\?v=(\d+)/)?.[1];
    assert(version,entry.name);
    assert.equal(html.match(/config\.js\?v=(\d+)/)?.[1],version,entry.name);
    assert(config<html.indexOf('version.js'),entry.name+' should not wait for version.js before checking login');
  }
 }
 assert.equal(protectedPages.length,19); // 18 views plus the app shell
 assert(protectedPages.includes('mer'));
 assert(protectedPages.includes('chatt'));
});
const good=()=>Response.json({user:{id:'synthetic'},memberships:[{team_id:'NSK Team 18',role:'owner'}],permissions:['read']});
function fixture(token='synthetic-initial'){
 const requests=[],redirects=[],events=[],session=new Map(token?[['nsk_user_token',token]]:[]),style={};
 const sessionStorage={getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)};
 const window={APP_CONFIG:{AUTH_URL:'https://auth.example.invalid/'}};
 const sandbox={window,sessionStorage,localStorage:sessionStorage,URL,AbortSignal,document:{readyState:'loading',addEventListener:event=>events.push(event),documentElement:{style},currentScript:{src:'https://nsk.test/login-gate.js'}},
  location:{pathname:'/matchvy/',search:'?x=1',replace:url=>redirects.push(url)},fetch:(url,opts)=>new Promise((resolve,reject)=>requests.push({url,opts,resolve,reject}))};
 vm.createContext(sandbox);
 const gate=()=>vm.runInContext(read('login-gate.js'),sandbox);
 const loadAuth=()=>{vm.runInContext(read('auth.js'),sandbox);return window.Auth;};
 return {requests,redirects,events,session,style,window,gate,loadAuth};
}

test('overlapping gate and auth initialization make one server read, and a later check stays fresh',async()=>{
 const x=fixture();x.gate();const auth=x.loadAuth(),p=auth.init();
 assert.equal(auth.init(),p);
 assert.equal(x.requests.length,1);
 assert.equal(x.style.visibility,'hidden');
 assert.equal(x.requests[0].opts.cache,'no-store');
 assert.equal(x.requests[0].opts.credentials,'omit');
 x.requests[0].resolve(good());
 assert.equal((await p).user.id,'synthetic');
 assert.equal(x.style.visibility,'');
 assert.equal(x.window.NSKPendingPageIdentity,undefined);
 assert.equal(auth.activeTeam(),'NSK Team 18');
 assert.deepEqual(x.redirects,[]);
 const fresh=auth.init();assert.equal(x.requests.length,2);
 x.requests[1].resolve(good());await fresh;
});

for(const mode of ['denied','unavailable','server-error','invalid']){
 test('shared check keeps the page hidden when session verification is '+mode,async()=>{
  const x=fixture();x.gate();const auth=x.loadAuth(),p=auth.init();
  if(mode==='denied')x.requests[0].resolve(Response.json({}, {status:401}));
  if(mode==='unavailable')x.requests[0].reject(Error('Offline'));
  if(mode==='server-error')x.requests[0].resolve(Response.json({}, {status:503}));
  if(mode==='invalid')x.requests[0].resolve(Response.json({user:{id:'not-a-valid-response'}}));
  assert.equal(await p,null);
  await Promise.resolve();
  assert.equal(x.style.visibility,'hidden');
  if(mode==='unavailable'||mode==='server-error'){
   assert.deepEqual(x.redirects,[]);
   assert.deepEqual(x.events,['DOMContentLoaded']);
   assert.equal(x.session.get('nsk_user_token'),'synthetic-initial');
  }else assert.match(x.redirects[0],/\/startsida\/login\/\?next=/);
  assert.equal(x.requests.length,1);
 });
}
test('a different token never gets the pending identity or reveals the gate',async()=>{
 const x=fixture();x.gate();x.session.set('nsk_user_token','synthetic-next');const p=x.loadAuth().init();
 assert.equal(x.requests.length,2);
 assert.equal(x.requests[1].opts.headers.Authorization,'Bearer synthetic-next');
 x.requests[0].resolve(good());
 x.requests[1].resolve(good());
 await p;
 assert.equal(x.style.visibility,'hidden');
 assert.equal(x.window.NSKPendingPageIdentity,undefined);
});
test('a page with no token checks no server identity and redirects as before',()=>{
 const x=fixture(null);x.gate();assert.equal(x.requests.length,0);assert.equal(x.style.visibility,'hidden');assert.equal(x.redirects.length,1);
});
test('overlapping version checks use one request and later checks still query the server',async()=>{
 const requests=[];
 const source=read('app.js').split('// Installerad app:')[0];
 const window={NSK_VERSION:'1000',NSK_APP_VERSION:'1.0'};
 const ctx={window,document:{querySelector:()=>null,getElementById:()=>null},location:{href:'https://nsk.test/startsida/'},URL,console,
 fetch:(url,options)=>new Promise(resolve=>requests.push({url,options,resolve}))};
 const check=vm.runInNewContext(source+'\ncheckAppVersion',ctx);
 const first=check();assert.equal(check(),first);assert.equal(requests.length,1);
 requests[0].resolve(Response.json({version:'1000'}));await first;
 window.NSKShellActive=false;
 await check();assert.equal(requests.length,1);
 window.NSKShellActive=true;
 const later=check();assert.equal(requests.length,2);requests[1].resolve(Response.json({version:'1000'}));await later;
});
