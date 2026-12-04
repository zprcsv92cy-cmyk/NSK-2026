import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import worker from '../worker/production-entry.js';
import {onRequest} from '../functions/api/remember-session.js';
import {fixture} from './helpers/auth-d1-fixture.mjs';
import {tokenDigest} from '../worker/account-recovery.js';

const schema=readFileSync(new URL('../migrations/20261204_remembered_devices.sql',import.meta.url),'utf8');
const mobile='Mozilla/5.0 (iPhone; CPU iPhone OS)';
const app='https://nsk18.pages.dev';
const sessionPath='/api/remember-session';
function webRequest(action,token,cookie,origin=app){
 return new Request(app+sessionPath,{
  method:action?'POST':'GET',
  headers:{Origin:origin,'X-NSK-Device':'1','Content-Type':'application/json','User-Agent':mobile,...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{Cookie:cookie}:{})},
  ...(action?{body:JSON.stringify(action)}:{})
 });
}
async function setup(t){
 const f=await fixture(t);
 for(const sql of schema.split(';').map(s=>s.trim()).filter(Boolean))await f.db.prepare(sql).run();
 f.env.NSK_REMEMBER_DEVICE='true';
 t.mock.method(globalThis,'fetch',(url,options)=>{
  assert.equal(new URL(url).pathname,'/api/auth/remember-session');
  if(options.body)options={...options,duplex:'half'};
  return worker.fetch(new Request(url,options),f.env);
 });
 const web=(action,access,cookie,origin)=>onRequest({request:webRequest(action,access,cookie,origin),env:{}});
 const auth=async(path,token,method='GET',body)=>worker.fetch(new Request('https://auth.test/api/auth/'+path,{
  method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})
 }),f.env);
 return {...f,web,auth};
}
const cookiePair=res=>res.headers.get('Set-Cookie')?.split(';')[0];
test('trusted device cookie restores after the normal session expires; sensitive writes require password and device can be signed out remotely',async t=>{
 const f=await setup(t);
 assert.equal((await f.web(null)).status,200);
 assert.equal((await f.web({action:'restore'},null,null,'https://different.example')).status,403);
 assert.equal((await onRequest({request:new Request(app+sessionPath,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),env:{}})).status,403);
 assert.equal((await onRequest({request:new Request(app+sessionPath,{method:'OPTIONS'}),env:{}})).status,405);
 assert.equal((await f.web({action:'enroll'})).status,401);
 let res=await f.web({action:'enroll'},f.tokens.root);
 assert.equal(res.status,200);
 const cookie=cookiePair(res);
 assert.match(res.headers.get('Set-Cookie'),/^__Host-nsk-remember=[\w-]{43}; Max-Age=1209600; Path=\/; Secure; HttpOnly; SameSite=Strict$/);
 assert.equal(res.headers.get('Cache-Control'),'no-store');
 assert.deepEqual(await res.json(),{ok:true});
 const row=await f.db.prepare('SELECT * FROM auth_remembered_devices').first();
 assert.notEqual(row.token_hash,cookie.split('=')[1]);
 assert.equal(row.label,'iPhone');
 await f.db.prepare("UPDATE auth_sessions SET expires_at=datetime('now','-1 minute') WHERE token_hash=?").bind(await tokenDigest(f.tokens.root)).run();
 assert.equal((await f.auth('me',f.tokens.root)).status,401);
 res=await f.web({action:'restore'},null,cookie);
 assert.equal(res.status,200);
 const {token}=await res.json();
 assert.equal((await f.auth('me',token)).status,200);
 assert.equal((await f.web({action:'enroll'},token,cookie)).status,403);
 const dangerous=await f.auth('users/'+f.user+'/permissions',token,'PUT',{permissions:['read','users:manage']});
 assert.equal(dangerous.status,403);
 assert.equal((await dangerous.json()).code,'reauth_required');
 assert.equal((await f.web({action:'revoke',id:row.id},f.tokens.user)).status,404);
 const list=await (await f.web({action:'list'},token,cookie)).json();
 assert.equal(list.devices.length,1);assert.equal(list.devices[0].current,true);
 assert.equal('token_hash' in list.devices[0],false);
 const other=await f.auth('login',null,'POST',{email:'root@example.invalid',password:f.password});
 const otherToken=(await other.json()).token;
 assert.equal((await f.web({action:'revoke',id:row.id},otherToken)).status,200);
 assert.equal((await f.auth('me',token)).status,401);
 assert.equal((await f.web({action:'restore'},null,cookie)).status,401);
 assert.equal((await f.auth('me',otherToken)).status,200);
});

test('password change and device expiry prevent restoration; opting out does not enroll',async t=>{
 const f=await setup(t);
 assert.equal((await f.auth('login',null,'POST',{email:'user@example.invalid',password:f.password})).status,200);
 assert.equal((await f.db.prepare('SELECT count(*) AS total FROM auth_remembered_devices').first()).total,0);
 const cookie=cookiePair(await f.web({action:'enroll'},f.tokens.user));
 await f.db.prepare("UPDATE auth_remembered_devices SET expires_at=datetime('now','-1 minute')").run();
 assert.equal((await f.web({action:'restore'},null,cookie)).status,401);
 const next=cookiePair(await f.web({action:'enroll'},f.tokens.user,cookie));
 assert.ok(next);
 assert.equal((await f.auth('change-password',f.tokens.user,'POST',{current_password:f.password,password:'Changed synthetic password 2026!'})).status,200);
 assert.equal((await f.web({action:'restore'},null,next)).status,401);
 f.env.NSK_REMEMBER_DEVICE='false';
 assert.equal((await f.web(null)).status,404);
});
test('reopening with empty tab storage uses only a short-lived access token and offline logout disables silent restore',async()=>{
 const code=readFileSync(new URL('../auth.js',import.meta.url),'utf8');
 const storage=map=>({getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)});
 const persistent=new Map(),api=[];
 let offline=false;
 const fetch=async(url,options)=>{
  api.push([url,options?.method,options?.body]);
  if(url===sessionPath&&options.method==='POST'){
   if(offline)throw Error('offline');
   return Response.json({token:'synthetic-short-lived'});
  }
  if(url===sessionPath)return Response.json({available:true});
  if(url.endsWith('/me'))return Response.json({user:{id:'synthetic'},memberships:[],permissions:[]});
  return Response.json({ok:true});
 };
 const start=()=>{
  const window={APP_CONFIG:{AUTH_URL:'https://auth.test'}},short=new Map();
  runInNewContext(code,{window,location:{origin:app},sessionStorage:storage(short),localStorage:storage(persistent),fetch,Response,AbortSignal});
  return {Auth:window.Auth,short};
 };
 let page=start();assert.ok(await page.Auth.init());assert.ok(page.short.has('nsk_user_token'));assert.equal(persistent.has('nsk_user_token'),false);
 offline=true;await page.Auth.logout();
 offline=false;const calls=api.length;
 page=start();assert.equal(await page.Auth.init(),null);assert.equal(api.length,calls);
});
