const max=245760; // 180 KiB decoded; applies to the large version only.
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const id=x=>typeof x==='string'&&/^[1-9][0-9]{0,14}$/.test(x);
export const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join('');
export function validFullPhoto(value){
 if(typeof value!=='string'||value.length>max||value.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 let b;try{b=Uint8Array.from(atob(value),c=>c.charCodeAt(0));}catch{return false;}
 if(b.length<16||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)return false;
 let i=2,found=false;
 while(i+3<b.length){
  if(b[i++]!==255)return false;while(b[i]===255)i++;
  const marker=b[i++];if(marker===218)return found;if(marker===217)return false;
  const n=(b[i]<<8)|b[i+1];if(n<2||i+n>b.length)return false;
  if([192,193,194].includes(marker)){
   if(n<8)return false;
   const h=(b[i+3]<<8)|b[i+4],w=(b[i+5]<<8)|b[i+6];
   if(!w||!h||w>1600||h>1600)return false;found=true;
  }
  i+=n;
 }
 return false;
}
async function body(req){
 const reader=req.body?.getReader();if(!reader)return null;
 let size=0,s='';const d=new TextDecoder();
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>247000){await reader.cancel();return null;}s+=d.decode(value,{stream:true});}
 try{return JSON.parse(s+d.decode());}catch{return null;}
}
const criteria='team_id=? AND kind=? AND person_id=?';
function readCurrent(env,k){return env.AUTH_DB.prepare('SELECT photo,coach_gallery,revision FROM person_photos WHERE '+criteria).bind(...k).first();}
function existing(row){
 if(!row)return [];
 const images=JSON.parse(row.coach_gallery||'[]');
 return [...(row.photo?[{id:'profile',photo:row.photo}]:[]),...images.filter(v=>typeof v.id==='string'&&typeof v.photo==='string')];
}
// Called only after the parent photo handler verified the current person's access.
export async function handleAuthorizedFullPhoto(req,env,k,canEdit){
 const p=new URL(req.url).searchParams;
 try{
  const row=await readCurrent(env,k);const photos=existing(row);
  if(req.method==='GET'){
   const image=p.get('image')||'profile';
   if((k[1]==='player'&&image!=='profile')||p.getAll('image').length>1)return reply(400,{ok:false,error:'Ogiltigt bildval'});
   const thumb=photos.find(x=>x.id===image);
   if(!thumb)return reply(200,{ok:true,photo:null});
   const hash=await digest(thumb.photo);
   const full=await env.AUTH_DB.prepare('SELECT photo FROM nsk_full_photos WHERE '+criteria+' AND digest=? AND EXISTS (SELECT 1 FROM person_photos WHERE '+criteria+' AND revision=?)').bind(...k,hash,...k,row.revision).first();
   return reply(200,{ok:true,photo:full?.photo||null});
  }
  if(canEdit!==true)return reply(403,{ok:false,error:'Saknar behörighet att ändra bilden'});
  const data=await body(req);
  if(!data||Object.keys(data).sort().join(',')!=='digest,photo'||!/^[a-f0-9]{64}$/.test(data.digest)||!validFullPhoto(data.photo))return reply(400,{ok:false,error:'Ogiltig helskärmsbild'});
  if(!photos.length)return reply(409,{ok:false,error:'Profilbilden har ändrats'});
  const hashes=await Promise.all(photos.map(x=>digest(x.photo)));
  if(!hashes.includes(data.digest))return reply(409,{ok:false,error:'Profilbilden har ändrats'});
  const query='INSERT INTO nsk_full_photos(team_id,kind,person_id,digest,photo) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM person_photos WHERE '+criteria+' AND revision=?) ON CONFLICT(team_id,kind,person_id,digest) DO UPDATE SET photo=excluded.photo';
  const wr=await env.AUTH_DB.prepare(query).bind(...k,data.digest,data.photo,...k,row.revision).run();
  if(wr.meta?.changes!==1)return reply(409,{ok:false,error:'Profilbilden har ändrats'});
  return reply(200,{ok:true});
 }catch{return reply(503,{ok:false,error:'Helskärmsbilden kunde inte hanteras'});}
}
export async function pruneFullPhotos(url,env){
 const p=url.searchParams,k=[p.get('team_id'),p.get('kind'),p.get('person_id')];
 if(!id(k[0])||!id(k[2])||!['coach','player'].includes(k[1]))return;
 const row=await readCurrent(env,k);if(!row)return;
 const hashes=await Promise.all(existing(row).map(x=>digest(x.photo)));
 const exclude=hashes.length?' AND digest NOT IN ('+hashes.map(()=>'?').join(',')+')':'';
 await env.AUTH_DB.prepare('DELETE FROM nsk_full_photos WHERE '+criteria+exclude+' AND EXISTS(SELECT 1 FROM person_photos WHERE '+criteria+' AND revision=?)').bind(...k,...hashes,...k,row.revision).run();
}
