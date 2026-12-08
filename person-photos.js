// Private profile photos: authenticated reads, in-memory object URLs, shared across cards and roster.
(() => {
 const logo='../icon-192.png',mounted=new Set(),metadata=new Map(),loads=new Map(),urls=new Map();let session=null,generation=0;
 const base=()=>String(window.APP_CONFIG?.API_URL||'https://nsk-api.peter-hasselberg.workers.dev').replace(/\/$/,'');
 const token=()=>window.Auth?.getToken?.()||null;
 function reset(){generation++;for(const url of urls.values())URL.revokeObjectURL(url);urls.clear();loads.clear();metadata.clear();session=token();for(const image of mounted)fallback(image);}
 function ensureSession(){if(session!==token())reset();return session;}
 function fallback(image){image.classList.remove('has-profile-photo');if(image.getAttribute('src')!==logo)image.src=logo;}
 async function request(path,team,payload){const expected=ensureSession(),epoch=generation;if(!expected)throw Error('Logga in först.');const response=await fetch(base()+path+(path.includes('?')?'&':'?')+'team_id='+encodeURIComponent(team),{method:payload===undefined?'GET':'PUT',headers:{Authorization:'Bearer '+expected,...(payload===undefined?{}:{'Content-Type':'application/json'})},body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(15000)});const data=await response.json();if(token()!==expected||generation!==epoch)throw Error('Inloggningen eller laget ändrades. Öppna kortet igen.');if(!response.ok||data.ok!==true){const error=Error(data.error||'Profilbilden kunde inte hämtas eller sparas.');error.status=response.status;throw error;}return data;}
 const path=(kind,id)=>'/api/person-photo?kind='+encodeURIComponent(kind)+'&person_id='+encodeURIComponent(id);
 const personKey=(team,kind,id)=>JSON.stringify([team,kind,String(id)]);
 async function refresh(team,force=false){ensureSession();if(!session)return;let state=metadata.get(team);if(!state){state={rows:[],checked:0,pending:null};metadata.set(team,state);}if(state.pending){await state.pending;if(!force)return;}
  if(!force&&Date.now()-state.checked<1000)return;
  const expected=session;state.pending=(async()=>{const data=await request('/api/person-photos',team);if(session!==expected)return;if(!Array.isArray(data.photos))throw Error('Ogiltigt bildsvar.');const rows=new Map(state.rows.map(r=>[r.kind+':'+r.personId,r]));for(const row of data.photos){const key=row.kind+':'+row.personId;if(!rows.has(key)||row.revision>=rows.get(key).revision)rows.set(key,row);}state.rows=[...rows.values()];state.checked=Date.now();await paint(team);})();try{await state.pending;}finally{state.pending=null;}
 }
 async function imageUrl(team,kind,id,revision){const key=personKey(team,kind,id)+':'+revision;if(urls.has(key))return urls.get(key);if(loads.has(key))return loads.get(key);const expected=session;
  const pending=(async()=>{const data=await request(path(kind,id),team);if(!data.photo||data.revision!==revision||expected!==token())return null;const bytes=Uint8Array.from(atob(data.photo),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));if(expected!==token()){URL.revokeObjectURL(url);return null;}urls.set(key,url);return url;})();loads.set(key,pending);try{return await pending;}finally{loads.delete(key);}
 }
 async function paint(team){const state=metadata.get(team);if(!state)return;const tasks=[];for(const image of mounted){if(image.isConnected===false){mounted.delete(image);continue;}const [imageTeam,kind,id]=JSON.parse(image.dataset.personPhoto);if(imageTeam!==team)continue;const row=state.rows.find(r=>r.kind===kind&&String(r.personId)===id);if(!row?.hasPhoto){fallback(image);continue;}const identity=image.dataset.personPhoto,expected=session;tasks.push(imageUrl(team,kind,id,row.revision).then(url=>{if(image.dataset.personPhoto!==identity||expected!==token()||metadata.get(team)?.rows.find(r=>r.kind===kind&&String(r.personId)===id)?.revision!==row.revision)return;if(url){image.src=url;image.classList.add('has-profile-photo');}else fallback(image);}).catch(()=>fallback(image)));}await Promise.all(tasks);
  // Revoke only versions no longer referenced by an image or the current manifest.
  const active=new Set([...mounted].map(image=>image.getAttribute('src')));for(const [key,url] of urls)if(!active.has(url)){URL.revokeObjectURL(url);urls.delete(key);}
 }
 function mount(image,team,kind,id){ensureSession();const identity=personKey(team,kind,id);if(image.dataset.personPhoto===identity&&mounted.has(image))return;image.dataset.personPhoto=identity;image.classList.add('person-profile-photo');image.onerror=()=>fallback(image);fallback(image);mounted.add(image);void refresh(team).then(()=>paint(team)).catch(()=>fallback(image));}
 async function get(team,kind,id){const data=await request(path(kind,id),team);if(!Number.isSafeInteger(data.revision)||data.revision<0)throw Error('Ogiltigt bildsvar.');return data;}
 const blobUrl=photo=>URL.createObjectURL(new Blob([Uint8Array.from(atob(photo),c=>c.charCodeAt(0))],{type:'image/jpeg'}));
 async function publish(team,kind,id,photo,data,revision){
  if(!Number.isSafeInteger(data.revision)||data.revision!==revision+1)throw Error('Bildändringen kunde inte bekräftas. Läs om kortet.');
  const expected=session,key=personKey(team,kind,id)+':'+data.revision;
  if(photo&&!urls.has(key))urls.set(key,blobUrl(photo));
  let state=metadata.get(team);if(!state){state={rows:[],checked:0,pending:null};metadata.set(team,state);}
  const row=state.rows.find(r=>r.kind===kind&&String(r.personId)===String(id));
  if(!row||row.revision<=data.revision){
   state.rows=state.rows.filter(r=>r!==row);state.rows.push({kind,personId:String(id),revision:data.revision,hasPhoto:photo!==null});
  }
  if(expected===token())await paint(team);
  void refresh(team,true).catch(()=>{});
  window.dispatchEvent(new CustomEvent('nsk:person-photo',{detail:{team,kind,id:String(id)}}));return data;
 }
 async function save(team,kind,id,photo,revision){const data=await request(path(kind,id),team,{photo,revision});return publish(team,kind,id,photo,data,revision);}
 async function gallery(team,id,change){
  const data=await request(path('coach',id)+'&gallery=1',team,change);
  if(!Array.isArray(data.images)||!Number.isSafeInteger(data.revision)||data.revision<0||!Number.isSafeInteger(data.limit))throw Error('Tränarens bildgalleri är inte tillgängligt.');
  return change?publish(team,'coach',id,data.photo,data,change.revision):data;
 }
 async function compress(file){
  if(!file||!file.type.startsWith('image/')||file.size>25*1024*1024)throw Error('Välj en bild på högst 25 MB.');
  const url=URL.createObjectURL(file);
  try{
   const image=new Image();image.src=url;await image.decode();
   const w=image.naturalWidth,h=image.naturalHeight,longest=Math.max(w,h);
   if(!w||!h)throw Error();
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
   if(!ctx)throw Error();
   let lastSize=0;
   // Use the existing JPEG storage limit. Retain the framing and do not invent pixels.
   for(const maxEdge of [512,448,384]){
    const edge=Math.min(longest,maxEdge);
    if(edge===lastSize)continue;
    lastSize=edge;
    canvas.width=Math.max(1,Math.round(w*edge/longest));
    canvas.height=Math.max(1,Math.round(h*edge/longest));
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of edge<=384?[.9,.8,.69,.58,.46,.34]:[.9,.8,.69,.58]){
     const data=canvas.toDataURL('image/jpeg',quality);
     if(!data.startsWith('data:image/jpeg;base64,'))continue;
     const encoded=data.split(',')[1];
     if(encoded&&encoded.length<=131072)return encoded;
    }
   }
   throw Error('Bilden kunde inte komprimeras tillräckligt.');
  }catch(error){throw Error(error.message?.includes('komprimeras')?error.message:'Bilden kunde inte öppnas. Prova en JPEG- eller PNG-bild.');}
  finally{URL.revokeObjectURL(url);}
 }
 async function prepareFullUpload(file){
  const photo=await compress(file);
  const original=file.size<=5*1024*1024&&/^(?:image\/jpeg|image\/png)$/i.test(file.type)?file:null;
  const url=URL.createObjectURL(file);
  try{
   const img=new Image();img.src=url;await img.decode();
   const w=img.naturalWidth,h=img.naturalHeight,longest=Math.max(w,h);
   if(longest<=384)return {photo,full:null,original};
   const cvs=document.createElement('canvas'),ctx=cvs.getContext('2d',{alpha:false});
   if(!ctx)return {photo,full:null,original};
   let previous=0;
   for(const maxEdge of [1600,1440,1280,1024,800]){
    const edge=Math.min(longest,maxEdge);
    if(edge===previous)continue;previous=edge;
    cvs.width=Math.max(1,Math.round(w*edge/longest));cvs.height=Math.max(1,Math.round(h*edge/longest));
    ctx.fillStyle='#fff';ctx.fillRect(0,0,cvs.width,cvs.height);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,0,0,cvs.width,cvs.height);
    for(const q of [.9,.82,.74,.66,.58,.5]){
     const data=cvs.toDataURL('image/jpeg',q);
     const full=data.startsWith('data:image/jpeg;base64,')?data.slice(23):null;
     if(full&&full.length<=245760)return {photo,full,original};
    }
   }
   return {photo,full:null,original};
  }catch{return {photo,full:null,original};}
  finally{URL.revokeObjectURL(url);}
 }
 const fullPath=(kind,id)=>'/api/person-photo-full?kind='+encodeURIComponent(kind)+'&person_id='+encodeURIComponent(id);
 const originalPath=(kind,id)=>'/api/person-photo-original?kind='+encodeURIComponent(kind)+'&person_id='+encodeURIComponent(id);
 async function storeFull(team,kind,id,prepared){
  if(!prepared?.full&&!prepared?.original)return {original:false,full:false};
  const before=ensureSession(),epoch=generation;
  const sha=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prepared.photo));
  if(before!==token()||epoch!==generation||!before)return {original:false,full:false};
  const digest=Array.from(new Uint8Array(sha),c=>c.toString(16).padStart(2,'0')).join('');
  const hd=prepared.full?request(fullPath(kind,id),team,{digest,photo:prepared.full}).then(()=>true,()=>false):Promise.resolve(false);
  const raw=prepared.original?fetch(base()+originalPath(kind,id)+'&team_id='+encodeURIComponent(team)+'&digest='+digest,{
   method:'PUT',headers:{Authorization:'Bearer '+before,'Content-Type':prepared.original.type},body:prepared.original,cache:'no-store',signal:AbortSignal.timeout(35000)
  }).then(r=>r.ok,()=>false):Promise.resolve(false);
  const [full,original]=await Promise.all([hd,raw]);
  return before===token()&&epoch===generation?{original,full}:{original:false,full:false};
 }
 async function fetchFull(team,kind,id,image='profile'){
  const before=ensureSession(),epoch=generation;
  if(!before)return null;
  const r=await fetch(base()+originalPath(kind,id)+'&team_id='+encodeURIComponent(team)+'&image='+encodeURIComponent(image),{
    headers:{Authorization:'Bearer '+before},cache:'no-store',signal:AbortSignal.timeout(30000)
  });
  if(!r.ok||r.status===204||before!==token()||epoch!==generation)return null;
  const blob=await r.blob();
  if(!['image/jpeg','image/png'].includes(blob.type)||!blob.size||blob.size>5*1024*1024||before!==token()||epoch!==generation)return null;
  return URL.createObjectURL(blob);
 }
 window.PersonPhotos={mount,get,save,gallery,blobUrl,refresh,compress,prepareFullUpload,storeFull,fetchFull,reset};
 window.addEventListener('nsk:session-changed',reset);window.addEventListener('nsk:team-changed',reset);
 const refreshMounted=()=>{ensureSession();if(document.hidden||!session)return;const teams=new Set([...mounted].map(image=>JSON.parse(image.dataset.personPhoto)[0]));for(const team of teams)void refresh(team,true).catch(()=>{});};
 window.addEventListener('focus',refreshMounted);document.addEventListener('visibilitychange',refreshMounted);
 setInterval(refreshMounted,30000);
})();
