const ttl=14*24*60*60;
const cookieName='__Host-nsk-remember';
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const reply=(body,status=200,cookie)=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...(cookie?{'Set-Cookie':cookie}:{})
}});
const cookie=(value,age)=>cookieName+'='+value+'; Max-Age='+age+'; Path=/; Secure; HttpOnly; SameSite=Strict';
const readCookie=request=>{
 const values=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName+'='));
 const value=values.length===1?values[0].slice(cookieName.length+1):'';
 return tokenPattern.test(value)?value:null;
};
const activeDevice=`d.revoked_at IS NULL AND d.expires_at>datetime('now')
 AND d.last_used_at>datetime('now','-7 days') AND a.revoked_at IS NULL AND u.disabled=0`;
const deviceJoin=`FROM auth_remembered_devices d JOIN auth_sessions a ON a.token_hash=d.anchor_hash
 JOIN auth_users u ON u.id=d.user_id`;
async function revoke(db,id,userId,preserveAnchor=''){
 const sameOwner=userId?' AND user_id=?':'';
 const args=userId?[id,userId]:[id];
 await db.batch([
  db.prepare("UPDATE auth_remembered_devices SET revoked_at=COALESCE(revoked_at,datetime('now')) WHERE id=?"+sameOwner).bind(...args),
  db.prepare(`UPDATE auth_sessions SET revoked_at=datetime('now') WHERE revoked_at IS NULL AND token_hash IN (
   SELECT x.token_hash FROM auth_remembered_access x JOIN auth_remembered_devices ON auth_remembered_devices.id=x.device_id
   WHERE auth_remembered_devices.id=?${sameOwner})`).bind(...args),
  db.prepare(`UPDATE auth_sessions SET revoked_at=datetime('now') WHERE revoked_at IS NULL AND token_hash<>? AND token_hash IN (
   SELECT anchor_hash FROM auth_remembered_devices WHERE id=?${sameOwner})`).bind(preserveAnchor,...args)
 ]);
}
const deviceLabel=ua=>/iPhone/.test(ua)?'iPhone':/iPad/.test(ua)?'iPad':/Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'Mac':'Annan enhet';
export async function rememberedAccess(db,hash){
 return Boolean(hash&&await db.prepare('SELECT 1 AS remembered FROM auth_remembered_access WHERE token_hash=?').bind(hash).first());
}
export async function handleRememberedDevice(request,env,{bearer,sha256,newToken,identity}){
 if(env.NSK_REMEMBER_DEVICE!=='true')return reply({available:false},404);
 const db=env.AUTH_DB;
 if(request.method==='GET')return reply({available:true});
 if(request.method!=='POST')return reply({error:'Metoden stöds inte'},405);
 let data;
 try{data=await request.json();}catch{return reply({error:'Ogiltig begäran'},400);}
 const action=data?.action;
 const credential=readCookie(request),hash=credential?await sha256(credential):null;
 if(action==='restore'||action==='logout'){
  const device=hash&&await db.prepare(`SELECT d.id,d.user_id,d.anchor_hash FROM auth_remembered_devices d WHERE d.token_hash=?`).bind(hash).first();
  if(action==='logout'){
   if(device)await revoke(db,device.id);
   return reply({ok:true},200,cookie('',0));
  }
  if(!device)return reply({error:'Logga in igen'},401,cookie('',0));
  const access=newToken(),accessHash=await sha256(access);
  // A concurrent revoke invalidates old access and prevents minting new access.
  const result=await db.batch([
   db.prepare(`INSERT INTO auth_sessions(token_hash,user_id,expires_at)
    SELECT ?,d.user_id,MIN(datetime('now','+2 hours'),d.expires_at) ${deviceJoin} WHERE d.id=? AND ${activeDevice}
    AND (SELECT count(*) FROM auth_remembered_access x JOIN auth_sessions s ON s.token_hash=x.token_hash
      WHERE x.device_id=d.id AND s.created_at>datetime('now','-1 minute'))<12`).bind(accessHash,device.id),
   db.prepare(`INSERT INTO auth_remembered_access(token_hash,device_id)
    SELECT token_hash,? FROM auth_sessions WHERE token_hash=?`).bind(device.id,accessHash),
   db.prepare("UPDATE auth_remembered_devices SET last_used_at=datetime('now') WHERE id=? AND EXISTS(SELECT 1 FROM auth_sessions WHERE token_hash=?)").bind(device.id,accessHash)
  ]);
  if(!result[0]?.meta?.changes){
   const stillActive=await db.prepare(`SELECT 1 AS active ${deviceJoin} WHERE d.id=? AND ${activeDevice}`).bind(device.id).first();
   if(stillActive)return reply({error:'Vänta en minut och försök igen'},429);
   return reply({error:'Logga in igen'},401,cookie('',0));
  }
  return reply({token:access});
 }
 const actor=await identity(db,request);
 if(!actor)return reply({error:'Inte inloggad'},401);
 if(action==='enroll'){
  const accessHash=await sha256(bearer(request));
  const current=await db.prepare(`SELECT 1 AS fresh FROM auth_sessions s WHERE s.token_hash=? AND s.user_id=?
   AND s.created_at>=datetime('now','-5 minutes') AND s.expires_at>datetime('now') AND s.revoked_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM auth_remembered_access x WHERE x.token_hash=s.token_hash)`).bind(accessHash,actor.user.id).first();
  if(!current)return reply({error:'Logga in med lösenord först'},403);
  const old=hash&&await db.prepare('SELECT d.id FROM auth_remembered_devices d WHERE d.token_hash=?').bind(hash).first();
  if(old)await revoke(db,old.id,null,accessHash);
  const credential=newToken(),id=crypto.randomUUID();
  await db.prepare(`INSERT INTO auth_remembered_devices(id,token_hash,user_id,anchor_hash,label,expires_at)
   VALUES(?,?,?,?,?,datetime('now','+14 days'))`).bind(id,await sha256(credential),actor.user.id,accessHash,deviceLabel(request.headers.get('User-Agent')||'')).run();
  return reply({ok:true},200,cookie(credential,ttl));
 }
 if(action==='list'){
  const rows=await db.prepare(`SELECT d.id, d.label, d.last_used_at,d.expires_at,d.token_hash
   ${deviceJoin} WHERE d.user_id=? AND ${activeDevice} ORDER BY d.last_used_at DESC LIMIT 50`).bind(actor.user.id).all();
  return reply({devices:rows.results.map(({token_hash,...item})=>({...item,current:token_hash===hash}))});
 }
 if(action==='revoke'){
  if(typeof data.id!=='string'||!/^[a-f0-9-]{36}$/.test(data.id))return reply({error:'Ogiltig enhet'},400);
  const match=await db.prepare('SELECT token_hash FROM auth_remembered_devices WHERE id=? AND user_id=?').bind(data.id,actor.user.id).first();
  if(!match)return reply({error:'Enheten finns inte'},404);
  await revoke(db,data.id,actor.user.id);
  return reply({ok:true,current:match.token_hash===hash},200,match.token_hash===hash?cookie('',0):null);
 }
 return reply({error:'Ogiltig begäran'},400);
}
