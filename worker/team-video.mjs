// Isolated meeting signaling. Only the existing NSK auth service decides who is a team member.
const ORIGINS=new Set(['https://nsk18.pages.dev','https://zprcsv92cy-cmyk.github.io']);
const TEAM='NSK Team 18', CAPACITY=4, LEASE=150000, MAX_TIME=30*60000, TICKET=20000;
const SOCKET_ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const PROTOCOL=/^nsk\.([a-f0-9]{64})$/;
const methods=new Map([['/meeting','GET'],['/meeting/start','POST'],['/meeting/join','POST'],['/meeting/renew','POST'],['/meeting/socket','GET']]);
const deny=(status,error)=>Response.json({error},{status});
const ticketCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
function cors(res,origin,method){
 const headers=new Headers(res.headers);
 headers.set('Cache-Control','no-store');headers.set('Vary','Origin');headers.set('X-Content-Type-Options','nosniff');
 if(ORIGINS.has(origin)){headers.set('Access-Control-Allow-Origin',origin);headers.set('Access-Control-Allow-Methods',method+', OPTIONS');headers.set('Access-Control-Allow-Headers','Authorization, Content-Type');}
 return new Response(res.body,{status:res.status,headers});
}
async function actor(request,env){
 const authorization=request.headers.get('Authorization')||'';
 if(!/^Bearer [A-Za-z0-9_-]{32,256}$/.test(authorization))return deny(401,'Logga in för att använda videomöten.');
 try{
  const res=await env.AUTH_SERVICE.fetch('https://nsk-auth.peter-hasselberg.workers.dev/api/auth/me',{
   headers:{Authorization:authorization},redirect:'manual',signal:AbortSignal.timeout(6000),
  });
  if(res.status===401)return deny(401,'Logga in igen för att använda videomöten.');
  if(!res.ok)return deny(503,'Inloggningen gick inte att kontrollera.');
  const a=await res.json();
  if(!Array.isArray(a.memberships)||!a.memberships.some(m=>m?.team_id===TEAM)||!Array.isArray(a.permissions)||!a.permissions.includes('read')||typeof a.user?.id!=='string'||!a.user.id)
   return deny(403,'Videomöten är bara till för lagmedlemmar.');
  return {uid:a.user.id,name:String(a.user.name||'Lagmedlem').slice(0,80)};
 }catch{return deny(503,'Inloggningen gick inte att kontrollera.');}
}
async function renewalId(req){
 if(!req.body)return null;
 const reader=req.body.getReader(), d=new TextDecoder();
 let text='',size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>160){await reader.cancel();return null;}text+=d.decode(value,{stream:true});}
  const sid=JSON.parse(text+d.decode())?.sid;
  return typeof sid==='string'&&SOCKET_ID.test(sid)?sid:null;
 }catch{return null;}
}
export default {async fetch(request,env){
 const origin=request.headers.get('Origin');
 const url=new URL(request.url),path=url.pathname,method=methods.get(path);
 if(!method||url.search||!ORIGINS.has(origin))return cors(deny(404,'Sidan finns inte.'),origin,method||'GET');
 const websocket=path==='/meeting/socket';
 if(request.method==='OPTIONS'&&!websocket){
  const wanted=request.headers.get('Access-Control-Request-Method');
  const custom=(request.headers.get('Access-Control-Request-Headers')||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
  return cors(wanted===method&&custom.every(x=>['authorization','content-type'].includes(x))?new Response(null,{status:204}):deny(403,'Åtkomst nekad.'),origin,method);
 }
 if(request.method!==method)return cors(deny(405,'Metoden är inte tillåten.'),origin,method);
 if(websocket){
  const protocol=request.headers.get('Sec-WebSocket-Protocol')||'';
  if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket'||!PROTOCOL.test(protocol))return cors(deny(401,'Gå med i mötet igen.'),origin,method);
  return env.VIDEO_ROOM.getByName(TEAM).fetch(request);
 }
 const member=await actor(request,env);
 if(member instanceof Response)return cors(member,origin,method);
 const sid=path.endsWith('/renew')?await renewalId(request):null;
 if(path.endsWith('/renew')&&!sid)return cors(deny(400,'Ogiltig mötesanslutning.'),origin,method);
 try{
  const response=await env.VIDEO_ROOM.getByName(TEAM).fetch(new Request('https://room.internal'+path,{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...member,sid}),
  }));
  return cors(response,origin,method);
 }catch{return cors(deny(503,'Videomötet kunde inte nås. Försök igen.'),origin,method);}
}};
const send=(s,data)=>{try{s.send(JSON.stringify(data));}catch{}};
export class VideoRoom{
 constructor(ctx){
  this.ctx=ctx;this.sql=ctx.storage.sql;
  this.sql.exec('CREATE TABLE IF NOT EXISTS meeting (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, idle INTEGER NOT NULL)');
  this.sql.exec('CREATE TABLE IF NOT EXISTS ticket (code TEXT PRIMARY KEY, uid TEXT NOT NULL, name TEXT NOT NULL, room TEXT NOT NULL, expires INTEGER NOT NULL)');
 }
 activePeers(room,now=Date.now()){
  return this.ctx.getWebSockets().flatMap(ws=>{
   const a=ws.deserializeAttachment();return ws.readyState===1&&a?.room===room&&a.lease>now?[{ws,a}]:[];
  });
 }
 state(now=Date.now()){
  this.sql.exec('DELETE FROM ticket WHERE expires <= ?',now);
  const old=this.sql.exec('SELECT id,expires,idle FROM meeting LIMIT 1').toArray()[0];
  const peers=old&&old.expires>now?this.activePeers(old.id,now):[];
  if(old&&(old.expires<=now||(!peers.length&&old.idle<=now))){
   this.sql.exec('DELETE FROM meeting');this.sql.exec('DELETE FROM ticket');
   for(const ws of this.ctx.getWebSockets())if(ws.readyState===1)try{ws.close(4002,'Meeting ended');}catch{}
   return {old:null,peers:[]};
  }
  return {old,peers};
 }
 async schedule(room,peers){
  if(!room){await this.ctx.storage.deleteAlarm();return;}
  const soonest=Math.min(room.expires,...(peers.length?peers.map(p=>p.a.lease):[room.idle]));
  await this.ctx.storage.setAlarm(Math.max(Date.now()+1,soonest));
 }
 async fetch(request){
  const path=new URL(request.url).pathname;
  if(path==='/meeting/socket')return this.upgrade(request);
  if(new URL(request.url).hostname!=='room.internal'||request.method!=='POST')return deny(404,'Sidan finns inte.');
  const member=await request.json(),now=Date.now();
  let {old,peers}=this.state(now);
  if(path==='/meeting')return Response.json({active:!!old,count:peers.length,max:CAPACITY});
  if(path==='/meeting/renew'){
   const found=peers.find(({a})=>a.uid===member.uid&&a.id===member.sid);
   if(!found)return deny(403,'Du har inte längre tillgång till mötet.');
   found.a.lease=now+LEASE;found.ws.serializeAttachment(found.a);
   await this.schedule(old,peers);return new Response(null,{status:204});
  }
  if(path!=='/meeting/start'&&path!=='/meeting/join')return deny(404,'Sidan finns inte.');
  if(!old){
   if(path==='/meeting/join')return deny(409,'Mötet är inte längre aktivt.');
   old={id:crypto.randomUUID(),expires:now+MAX_TIME,idle:now+35000};
   this.sql.exec('INSERT INTO meeting (id,expires,idle) VALUES (?,?,?)',old.id,old.expires,old.idle);
  }
  if(peers.length>=CAPACITY)return deny(409,'Mötet är fullt (max fyra deltagare).');
  // Replace unused tickets from this member; tickets are consumed once and never stored client-side.
  this.sql.exec('DELETE FROM ticket WHERE uid = ?',member.uid);
  if(this.sql.exec('SELECT count(*) AS n FROM ticket').one().n>=64)return deny(429,'Många försöker ansluta just nu. Försök igen.');
  const code=ticketCode();
  this.sql.exec('INSERT INTO ticket (code,uid,name,room,expires) VALUES (?,?,?,?,?)',code,member.uid,member.name,old.id,now+TICKET);
  await this.schedule(old,peers);
  return Response.json({ticket:code});
 }
 async upgrade(request){
  const protocol=request.headers.get('Sec-WebSocket-Protocol')||'',code=PROTOCOL.exec(protocol)?.[1],now=Date.now();
  if(!code||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return deny(401,'Gå med i mötet igen.');
  const {old,peers}=this.state(now);
  const entry=this.sql.exec('DELETE FROM ticket WHERE code = ? RETURNING uid,name,room,expires',code).toArray()[0];
  if(!old||!entry||entry.room!==old.id||entry.expires<=now)return deny(401,'Gå med i mötet igen.');
  if(peers.length>=CAPACITY)return deny(409,'Mötet är fullt.');
  const pair=new WebSocketPair(),client=pair[0],server=pair[1];
  const ids=new Set(peers.map(({a})=>a.seat)),seat=[1,2,3,4].find(n=>!ids.has(n));
  const own={seat,id:crypto.randomUUID(),uid:entry.uid,name:entry.name,room:old.id,lease:now+LEASE,count:0,stamp:now};
  const pub=a=>({id:a.id,name:a.name,seat:a.seat});
  this.ctx.acceptWebSocket(server);server.serializeAttachment(own);
  send(server,{type:'welcome',self:pub(own),peers:peers.map(({a})=>pub(a))});
  for(const {ws} of peers)send(ws,{type:'peer',peer:pub(own)});
  await this.schedule(old,[...peers,{ws:server,a:own}]);
  return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':protocol}});
 }
 webSocketMessage(socket,message){
  if(typeof message!=='string'||message.length>24000){socket.close(1009,'Message too large');return;}
  const a=socket.deserializeAttachment(),now=Date.now();
  if(!a||a.lease<=now){socket.close(4001,'Session expired');return;}
  if(now-a.stamp>60000){a.stamp=now;a.count=0;}
  if(++a.count>300){socket.close(1008,'Rate limit');return;}
  socket.serializeAttachment(a);
  let p;try{p=JSON.parse(message);}catch{return;}
  if(typeof p?.to!=='string'||!SOCKET_ID.test(p.to)||p.to===a.id)return;
  const peer=this.activePeers(a.room,now).find(({a:target})=>target.id===p.to)?.ws;if(!peer)return;
  if((p.type==='offer'||p.type==='answer')&&typeof p.sdp==='string'&&p.sdp.length<23000){send(peer,{type:p.type,from:a.id,sdp:p.sdp});return;}
  if(p.type==='media'&&typeof p.video==='boolean'&&typeof p.audio==='boolean'){send(peer,{type:'media',from:a.id,video:p.video,audio:p.audio,screen:p.screen===true});return;}
  const ice=p.ice;
  if(p.type==='ice'&&typeof ice?.candidate==='string'&&ice.candidate.length<1800&&typeof ice.sdpMid==='string'&&ice.sdpMid.length<16){
   send(peer,{type:'ice',from:a.id,ice:{candidate:ice.candidate,sdpMid:ice.sdpMid}});
  }
 }
 async webSocketClose(socket,code){
  const a=socket.deserializeAttachment(),now=Date.now(),old=this.sql.exec('SELECT id,expires,idle FROM meeting LIMIT 1').toArray()[0];
  if(a&&old?.id===a.room){
   const peers=this.activePeers(a.room,now).filter(p=>p.ws!==socket);
   for(const {ws} of peers)send(ws,{type:'leave',id:a.id});
   if(!peers.length){old.idle=now+15000;this.sql.exec('UPDATE meeting SET idle = ? WHERE id = ?',old.idle,old.id);}
   await this.schedule(old,peers);
  }
  try{socket.close(code===1006?1011:code);}catch{}
 }
 webSocketError(socket){try{socket.close(1011);}catch{}}
 async alarm(){
  const now=Date.now();
  for(const ws of this.ctx.getWebSockets()){
   if(ws.readyState===1&&(ws.deserializeAttachment()?.lease||0)<=now)try{ws.close(4001,'Session expired');}catch{}
  }
  const {old,peers}=this.state(now);await this.schedule(old,peers);
 }
}
