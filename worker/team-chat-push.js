import {buildPushPayload} from './vendor/chat-web-push.mjs';
import {chatBadgeState} from './team-chat-badge.js';
const TEAM='NSK Team 18';
const valid=actor=>actor?.permissions?.includes('read')&&actor.memberships?.some(m=>m.team_id===TEAM);
function pushEndpoint(raw){
 try{
   if(typeof raw!=='string'||raw.length>1100)return null;
   const u=new URL(raw);
   if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash)return null;
   const host=u.hostname;
   // Do not fetch arbitrary URLs from user-supplied subscriptions.
   if(host==='fcm.googleapis.com'&&u.pathname.startsWith('/fcm/send/'))return u.href;
   if(host==='web.push.apple.com'||host.endsWith('.push.apple.com'))return u.href;
   if(host==='updates.push.services.mozilla.com'||host.endsWith('.push.services.mozilla.com'))return u.href;
   return null;
 }catch{return null;}
}
const key=(value,size)=>typeof value==='string'&&value.length===size&&/^[A-Za-z0-9_-]+$/.test(value);
export async function handleTeamChatPush(request,env,actor,json){
 if(!actor)return json({error:'Inte inloggad'},401);
 if(!valid(actor))return json({error:'Du har inte tillgång till lagchatten.'},403);
 const db=env.AUTH_DB;
 if(request.method==='GET'){
  const endpoint=new URL(request.url).searchParams.get('endpoint');
  const row=endpoint&&pushEndpoint(endpoint)?await db.prepare('SELECT show_text FROM auth_team_chat_push WHERE endpoint=? AND user_id=?').bind(endpoint,actor.user.id).first():null;
  return json({ok:true,public_key:env.NSK_CHAT_PUSH_PUBLIC_KEY||'',subscribed:!!row,show_text:!!row?.show_text});
 }
 let body;try{body=await request.json();}catch{return json({error:'Ogiltig notisprenumeration.'},400);}
 const endpoint=pushEndpoint(body?.endpoint);
 if(!endpoint)return json({error:'Den här webbläsarens notistjänst stöds inte.'},400);
 if(request.method==='DELETE'){
  await db.prepare('DELETE FROM auth_team_chat_push WHERE endpoint=? AND user_id=?').bind(endpoint,actor.user.id).run();
  return json({ok:true});
 }
 if(request.method!=='POST')return json({error:'Otillåten metod.'},405);
 if(!env.NSK_CHAT_PUSH_PUBLIC_KEY||!env.NSK_CHAT_PUSH_PRIVATE_KEY)return json({error:'Pushnotiser är inte aktiverade ännu.'},503);
 if(!key(body.keys?.p256dh,87)||!key(body.keys?.auth,22))return json({error:'Ogiltig notisprenumeration.'},400);
 await db.prepare(`INSERT INTO auth_team_chat_push(endpoint,user_id,p256dh,auth,show_text) VALUES(?,?,?,?,?)
  ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,show_text=excluded.show_text,updated_at=CURRENT_TIMESTAMP`)
  .bind(endpoint,actor.user.id,body.keys.p256dh,body.keys.auth,body.show_text===true?1:0).run();
 return json({ok:true});
}
export async function sendTeamChatPush(env,sender,message,transport=fetch){
 const publicKey=env.NSK_CHAT_PUSH_PUBLIC_KEY,privateKey=env.NSK_CHAT_PUSH_PRIVATE_KEY;
 if(!publicKey||!privateKey)return;
 const rows=(await env.AUTH_DB.prepare(`SELECT p.endpoint,p.p256dh,p.auth,p.show_text,p.user_id
  FROM auth_team_chat_push p JOIN auth_users u ON u.id=p.user_id AND u.disabled=0
  JOIN auth_team_memberships m ON m.user_id=p.user_id AND m.team_id=?
  JOIN auth_user_permissions run ON run.user_id=p.user_id AND run.permission='read'
  WHERE p.user_id<>? ORDER BY p.updated_at DESC`).bind(TEAM,sender).all()).results||[];
 for(let i=0;i<rows.length;i+=8){
  await Promise.allSettled(rows.slice(i,i+8).map(async row=>{
   const endpoint=pushEndpoint(row.endpoint);if(!endpoint)return;
   const title='NSK · Lagchatt',body=row.show_text&&message.text
     ?[...message.text.replace(/\s+/g,' ').trim()].slice(0,125).join(''):'Nytt meddelande i lagchatten.';
   const badge=await chatBadgeState(env.AUTH_DB,row.user_id).catch(()=>null);
   const payload=await buildPushPayload({data:JSON.stringify({title,body,...(badge?{badge}:{})}),options:{ttl:300}},
      {endpoint,keys:{auth:row.auth,p256dh:row.p256dh},expirationTime:null},
      {subject:'https://nsk18.pages.dev',publicKey,privateKey});
   // The existing Workers runtime does not support redirect:"error". Never follow redirects.
   const headers=new Headers(payload.headers);
   headers.delete('Content-Length');
   const response=await transport(endpoint,{method:'POST',headers,body:payload.body,redirect:'manual',signal:AbortSignal.timeout(6000)});
   if(response.status===404||response.status===410)await env.AUTH_DB.prepare('DELETE FROM auth_team_chat_push WHERE endpoint=? AND auth=?').bind(endpoint,row.auth).run();
  }));
 }
}
