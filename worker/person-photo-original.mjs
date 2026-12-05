import {keepPixelsWithoutPrivateMetadata} from './lossless-photo.mjs';
import {digest} from './person-photo-full.mjs';
const HEADER={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const reply=(status,data)=>Response.json(data,{status,headers:HEADER});
const missing=()=>new Response(null,{status:204,headers:HEADER});
const id=x=>typeof x==='string'&&/^[1-9][0-9]{0,14}$/.test(x);
const scope='team_id=? AND kind=? AND person_id=?';
const max=5*1024*1024;
const stride=384*1024;
const gateRevision='EXISTS(SELECT 1 FROM person_photos WHERE '+scope+' AND revision=?)';
function readCurrent(env,k){return env.AUTH_DB.prepare('SELECT photo,coach_gallery,revision FROM person_photos WHERE '+scope).bind(...k).first();}
function existing(row){
 if(!row)return [];
 const images=JSON.parse(row.coach_gallery||'[]');
 return [...(row.photo?[{id:'profile',photo:row.photo}]:[]),...images.filter(v=>typeof v.id==='string'&&typeof v.photo==='string')];
}
function key(url){
 const p=url.searchParams,k=[p.get('team_id'),p.get('kind'),p.get('person_id')];
 return id(k[0])&&id(k[2])&&['coach','player'].includes(k[1])&&['team_id','kind','person_id'].every(n=>p.getAll(n).length===1)?k:null;
}
async function boundedBody(req){
 const n=Number(req.headers.get('Content-Length')||0);if(n>max)return null;
 const r=req.body?.getReader();if(!r)return null;
 let size=0;const buffers=[];
 for(;;){const {done,value}=await r.read();if(done)break;size+=value.length;if(size>max){await r.cancel();return null;}buffers.push(value);}
 const bytes=new Uint8Array(size);let offset=0;
 for(const p of buffers){bytes.set(p,offset);offset+=p.length;}
 return bytes;
}
function encode(p){let s='';for(let i=0;i<p.length;i+=8192)s+=String.fromCharCode(...p.subarray(i,i+8192));return btoa(s);}
const bytes=v=>Uint8Array.from(atob(v),c=>c.charCodeAt(0));
function picture(data,mime){
 return new Response(data,{headers:{...HEADER,'Content-Type':mime,'Content-Disposition':'inline','Content-Security-Policy':"default-src 'none'; sandbox"}});}
// The common person-photo handler has verified team, person, and edit access first.
export async function handleAuthorizedOriginalPhoto(req,env,k,canEdit){
 const p=new URL(req.url).searchParams;
 try{
  const row=await readCurrent(env,k);const photos=existing(row);
  if(req.method==='GET'){
   const image=p.get('image')||'profile';
   if((k[1]==='player'&&image!=='profile')||p.getAll('image').length>1)return reply(400,{ok:false,error:'Ogiltigt bildval'});
   const thumb=photos.find(x=>x.id===image);if(!thumb)return missing();
   const hash=await digest(thumb.photo);
   const {results}=await env.AUTH_DB.prepare('SELECT seq,mime,bytes FROM nsk_original_photo_chunks WHERE '+scope+' AND digest=? AND '+gateRevision+' ORDER BY seq').bind(...k,hash,...k,row.revision).all();
   if(results?.length&&results.every((part,i)=>part.seq===i&&part.mime===results[0].mime)){
    const stream=new ReadableStream({start(controller){for(const x of results)controller.enqueue(bytes(x.bytes));controller.close();}});
    return picture(stream,results[0].mime);
   }
   const full=await env.AUTH_DB.prepare('SELECT photo FROM nsk_full_photos WHERE '+scope+' AND digest=? AND '+gateRevision).bind(...k,hash,...k,row.revision).first();
   return full?.photo?picture(bytes(full.photo),'image/jpeg'):missing();
  }
  if(canEdit!==true)return reply(403,{ok:false,error:'Saknar behörighet att ändra bilden'});
  const hash=p.get('digest'),mime=(req.headers.get('Content-Type')||'').toLowerCase();
  if(p.getAll('digest').length!==1||!/^[a-f0-9]{64}$/.test(hash||'')||!['image/jpeg','image/png'].includes(mime))return reply(400,{ok:false,error:'Välj JPEG eller PNG'});
  const hashes=await Promise.all(photos.map(x=>digest(x.photo)));
  if(!hashes.includes(hash))return reply(409,{ok:false,error:'Profilbilden har ändrats'});
  const bytesIn=await boundedBody(req);if(!bytesIn)return reply(413,{ok:false,error:'Originalbilden får vara högst 5 MB'});
  const pixels=keepPixelsWithoutPrivateMetadata(bytesIn,mime);if(!pixels)return reply(400,{ok:false,error:'Originalbilden kunde inte verifieras'});
  const update='INSERT INTO nsk_original_photo_chunks(team_id,kind,person_id,digest,seq,mime,bytes) SELECT ?,?,?,?,?,?,? WHERE '+gateRevision;
  const plan=[env.AUTH_DB.prepare('DELETE FROM nsk_original_photo_chunks WHERE '+scope+' AND digest=? AND '+gateRevision).bind(...k,hash,...k,row.revision)];
  for(let i=0,seq=0;i<pixels.length;i+=stride,seq++)plan.push(env.AUTH_DB.prepare(update).bind(...k,hash,seq,mime,encode(pixels.subarray(i,i+stride)),...k,row.revision));
  const result=await env.AUTH_DB.batch(plan);
  if(!result[1]||result.slice(1).some(x=>x.meta?.changes!==1))return reply(409,{ok:false,error:'Profilbilden har ändrats'});
  return reply(200,{ok:true});
 }catch{return reply(503,{ok:false,error:'Originalbilden kunde inte hanteras'});}
}
export async function pruneOriginalPhoto(url,env){
 const k=key(url);if(!k)return;
 const row=await readCurrent(env,k);if(!row)return;
 const hashes=await Promise.all(existing(row).map(x=>digest(x.photo)));
 const exclude=hashes.length?' AND digest NOT IN ('+hashes.map(()=>'?').join(',')+')':'';
 await env.AUTH_DB.prepare('DELETE FROM nsk_original_photo_chunks WHERE '+scope+exclude+' AND '+gateRevision).bind(...k,...hashes,...k,row.revision).run();
}
