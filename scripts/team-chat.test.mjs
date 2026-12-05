import test from 'node:test';
import assert from 'node:assert/strict';
import {hkdfSync,createDecipheriv} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fixture} from './helpers/auth-d1-fixture.mjs';
import auth from '../worker/production-entry.js';
async function setup(t){
 const f=await fixture(t);const env={...f.env,NSK_PAGES_MIGRATION_ENABLED:'true'};
 for(const sql of readFileSync(new URL('../migrations/20261202_team_chat.sql',import.meta.url),'utf8').split(';').filter(s=>s.trim()))await f.db.prepare(sql).run();
 await f.db.prepare(readFileSync(new URL('../migrations/20261205_team_chat_seen.sql',import.meta.url),'utf8').trim()).run();
 const call=(method,token,body,search='',origin='https://nsk18.pages.dev')=>auth.fetch(new Request('https://auth.test/api/auth/team-chat'+search,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),Origin:origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
 return {...f,call};
}
test('inloggade Team 18 members including viewer accounts share only team messages',async t=>{
 const f=await setup(t);
 assert.equal((await f.call('GET',null)).status,401);
 const write=await f.call('POST',f.tokens.user,{text:'  Träning kl. 17.\nKom i tid.  ',client_id:crypto.randomUUID(),team_id:'Annat lag',author:'Inte avsändaren'});
 assert.equal(write.status,200);assert.equal(write.headers.get('access-control-allow-origin'),'https://nsk18.pages.dev');
 const item=(await write.json()).message;assert.deepEqual(Object.keys(item).sort(),['author','id','mine','sent_at','text']);
 assert.equal(item.author,'User');assert.equal(item.mine,true);
 const own=(await(await f.call('GET',f.tokens.user)).json()).messages;
 const other=(await(await f.call('GET',f.tokens.root)).json()).messages;
 assert.equal(own.length,1);assert.equal(other[0].mine,false);assert.equal(item.text,'Träning kl. 17.\nKom i tid.');
 await f.db.prepare('DELETE FROM auth_team_memberships WHERE user_id=?').bind(f.user).run();
 await f.db.prepare('INSERT INTO auth_team_memberships VALUES(?,?,?)').bind(f.user,'Annat lag','team_admin').run();
 assert.equal((await f.call('GET',f.tokens.user)).status,403);
 assert.equal((await f.call('POST',f.tokens.user,{text:'Wrong team',client_id:crypto.randomUUID()})).status,403);
});
test('unknown origin, revoked sessions and users without a read permission are rejected',async t=>{
 const f=await setup(t);
 assert.equal((await f.call('GET',f.tokens.root,null,'','https://other.invalid')).status,403);
 await f.db.prepare('DELETE FROM auth_user_permissions WHERE user_id=? AND permission=?').bind(f.user,'read').run();
 assert.equal((await f.call('GET',f.tokens.user)).status,403);
 await f.db.prepare("UPDATE auth_sessions SET revoked_at=datetime('now') WHERE user_id=?").bind(f.root).run();
 assert.equal((await f.call('GET',f.tokens.root)).status,401);
});
test('a lost confirmation can be retried safely with the same message identifier',async t=>{
 const f=await setup(t),client_id=crypto.randomUUID(),body={text:'Samma meddelande',client_id};
 const a=await f.call('POST',f.tokens.root,body),b=await f.call('POST',f.tokens.root,body);
 assert.equal(a.status,200);assert.equal(b.status,200);
 assert.equal((await a.json()).message.id,(await b.json()).message.id);
 assert.equal((await f.call('POST',f.tokens.root,{text:'Annan text',client_id})).status,409);
 assert.equal((await(await f.call('GET',f.tokens.root)).json()).messages.length,1);
});
test('validates input, honors rate limiting and returns only older rows before a cursor',async t=>{
 const f=await setup(t);
 for(const text of [' ','x'.repeat(1201),'a\x00b'])assert.equal((await f.call('POST',f.tokens.user,{text,client_id:crypto.randomUUID()})).status,400);
 assert.equal((await f.call('GET',f.tokens.user,null,'?before=-1')).status,400);
 for(let i=0;i<12;i++)await f.db.prepare('INSERT INTO auth_team_chat_messages(team_id,author_id,client_id,text) VALUES(?,?,?,?)').bind('NSK Team 18',f.user,crypto.randomUUID(),'Test '+i).run();
 assert.equal((await f.call('POST',f.tokens.user,{text:'Rate limited',client_id:crypto.randomUUID()})).status,429);
 const latest=(await (await f.call('GET',f.tokens.user)).json()).messages;
 assert.equal(latest.length,12);
 const previous=(await (await f.call('GET',f.tokens.user,null,'?before='+latest.at(-1).id)).json()).messages;
 assert.equal(previous.length,11);
});
test('private PDF attachments work for the team only and non-documents are rejected',async t=>{
 const f=await setup(t);
 const bytes=Buffer.from('%PDF-1.6\nFiktivt testdokument\n%%EOF','utf8');
 const body={text:'',client_id:crypto.randomUUID(),attachment:{name:'Planering.pdf',kind:'file',base64:bytes.toString('base64')}};
 const sent=await f.call('POST',f.tokens.user,body);assert.equal(sent.status,200);
 const message=(await sent.json()).message;assert.deepEqual(message.attachment,{name:'Planering.pdf',kind:'file'});
 assert(!JSON.stringify(message).includes(bytes.toString('base64')));
 const q='?attachment='+message.id;
 assert.equal((await f.call('GET',null,null,q)).status,401);
 const download=await f.call('GET',f.tokens.root,null,q);
 assert.equal(download.status,200);assert.match(download.headers.get('content-disposition'),/attachment/);
 assert.equal(Buffer.from(await download.arrayBuffer()).compare(bytes),0);
 await f.db.prepare('DELETE FROM auth_team_memberships WHERE user_id=?').bind(f.root).run();
 assert.equal((await f.call('GET',f.tokens.root,null,q)).status,403);
 assert.equal((await f.call('POST',f.tokens.user,{...body,client_id:crypto.randomUUID(),attachment:{...body.attachment,name:'program.exe'}})).status,400);
});
test('unread count excludes the signed-in member’s own messages',async t=>{
 const f=await setup(t);
 const send=token=>f.call('POST',token,{text:'Test',client_id:crypto.randomUUID()});
 assert.equal((await send(f.tokens.root)).status,200);assert.equal((await send(f.tokens.user)).status,200);
 assert.equal((await(await f.call('GET',f.tokens.user,null,'?unread_after=0')).json()).unread,1);
});
test('push subscriptions are opt-in, scoped to approved push providers, and removed on explicit logout',async t=>{
 const f=await setup(t);
 const env={...f.env,NSK_PAGES_MIGRATION_ENABLED:'true',NSK_CHAT_PUSH_PUBLIC_KEY:'synthetic',NSK_CHAT_PUSH_PRIVATE_KEY:'synthetic'};
 const call=(path,method,token,body)=>auth.fetch(new Request('https://auth.test/api/auth/'+path,{method,headers:{Authorization:'Bearer '+token,Origin:'https://nsk18.pages.dev','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
 const keys={p256dh:'A'.repeat(87),auth:'A'.repeat(22)};
 assert.equal((await call('team-chat-push','POST',f.tokens.user,{endpoint:'https://internal.invalid/anything',keys})).status,400);
 const endpoint='https://web.push.apple.com/synthetic-not-delivered';
 const saved=await call('team-chat-push','POST',f.tokens.user,{endpoint,keys});assert.equal(saved.status,200);
 const row=await f.db.prepare('SELECT * FROM auth_team_chat_push WHERE endpoint=?').bind(endpoint).first();
 assert.equal(row.show_text,0);assert.equal(row.user_id,f.user);
 await call('logout','POST',f.tokens.root,{chat_push_endpoint:endpoint});
 assert(await f.db.prepare('SELECT endpoint FROM auth_team_chat_push WHERE endpoint=?').bind(endpoint).first());
 await call('logout','POST',f.tokens.user,{chat_push_endpoint:endpoint});
 assert.equal(await f.db.prepare('SELECT endpoint FROM auth_team_chat_push WHERE endpoint=?').bind(endpoint).first(),null);
});
test('push delivery encrypts the opted-in device payload and never uses an unauthorized destination',async t=>{
 const f=await setup(t);
 const {sendTeamChatPush}=await import('../worker/team-chat-push.js');
 const userKeys=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',keys.privateKey);
 const publicKey=Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)).toString('base64url');
 const p256dh=Buffer.from(await crypto.subtle.exportKey('raw',userKeys.publicKey)).toString('base64url');
 const endpoint='https://web.push.apple.com/synthetic-encryption-test';
 const auth=Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
 for(const [uri,id] of [[endpoint,f.user],['https://arbitrary.invalid/',f.user],['https://web.push.apple.com/test-sender',f.root]]){
  await f.db.prepare('INSERT INTO auth_team_chat_push(endpoint,user_id,p256dh,auth,show_text) VALUES(?,?,?,?,?)').bind(uri,id,p256dh,auth,1).run();
 }
 const mine={text:'Eget meddelande',client_id:crypto.randomUUID()};
 const incoming={text:'Från annan ledare',client_id:crypto.randomUUID()};
 assert.equal((await f.call('POST',f.tokens.user,mine)).status,200);
 assert.equal((await f.call('POST',f.tokens.root,incoming)).status,200);
 const requests=[];await sendTeamChatPush({...f.env,NSK_CHAT_PUSH_PUBLIC_KEY:publicKey,NSK_CHAT_PUSH_PRIVATE_KEY:jwk.d},f.root,{text:'Privat testtext'},async(url,params)=>{
  requests.push(url);const headers=new Headers(params.headers);
  assert.equal(headers.get('content-encoding'),'aes128gcm');
  assert.equal(params.redirect,'manual');
  assert.equal(params.method,'POST');
  assert.match(headers.get('authorization'),/^vapid /);
  assert(!Buffer.from(params.body).includes(Buffer.from('Privat testtext')));
  const wire=Buffer.from(params.body),offset=21+wire[20],peerBytes=wire.subarray(21,offset),salt=wire.subarray(0,16);
  const peer=await crypto.subtle.importKey('raw',peerBytes,{name:'ECDH',namedCurve:'P-256'},false,[]);
  const dh=await crypto.subtle.deriveBits({name:'ECDH',public:peer},userKeys.privateKey,256);
  const ikm=hkdfSync('sha256',dh,Buffer.from(auth,'base64url'),Buffer.concat([Buffer.from('WebPush: info\0'),Buffer.from(p256dh,'base64url'),peerBytes]),32);
  const key=hkdfSync('sha256',ikm,salt,'Content-Encoding: aes128gcm\0',16);
  const nonce=hkdfSync('sha256',ikm,salt,'Content-Encoding: nonce\0',12);
  const dec=createDecipheriv('aes-128-gcm',Buffer.from(key),Buffer.from(nonce));dec.setAuthTag(wire.subarray(-16));
  const plain=Buffer.concat([dec.update(wire.subarray(offset,-16)),dec.final()]);let end=plain.length-1;while(plain[end]===0)end--;
  const decoded=JSON.parse(plain.subarray(0,end));
  assert.equal(plain[end],2);
  assert.equal(decoded.body,'Privat testtext');
  assert.deepEqual(decoded.badge,{account:f.user,seen:0,latest:2,count:1});
  return new Response(null,{status:201});
 });
 assert.deepEqual(requests,[endpoint]);
});
test('badge and chat share an account-scoped, monotonic read receipt',async t=>{
 const f=await setup(t);
 const send=token=>f.call('POST',token,{text:'Testmeddelande',client_id:crypto.randomUUID()});
 assert.equal((await send(f.tokens.user)).status,200);
 const first=(await(await send(f.tokens.root)).json()).message.id;
 const last=(await(await send(f.tokens.root)).json()).message.id;
 const get=async token=>(await(await f.call('GET',token,null,'?badge=1')).json()).badge;
 const read=async n=>(await(await f.call('POST',f.tokens.user,{seen:n},'?badge=1')).json()).badge;
 assert.equal((await f.call('GET',null,null,'?badge=1')).status,401);
 assert.equal((await get(f.tokens.user)).count,2);
 assert.equal((await get(f.tokens.root)).count,1);
 assert.equal((await read(last)).count,0);
 assert.equal((await read(first)).seen,last);
 await send(f.tokens.root);
 assert.equal((await get(f.tokens.user)).count,1);
});
