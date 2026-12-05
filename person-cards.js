// Person cards and sharpening orders share the team's material board and revision.
(() => {
 const {profileGroups,profileDescription}=window.SkateFields;
 const base=()=>String(window.APP_CONFIG?.API_URL||'https://nsk-api.peter-hasselberg.workers.dev').replace(/\/$/,'');
 const mergeRoot=typeof document!=='undefined'&&document.currentScript?.src?new URL('./',document.currentScript.src):null;
 const concurrency=()=>import(new URL('concurrency-merge.mjs?v='+encodeURIComponent(window.NSK_VERSION||'1'),mergeRoot));
 async function request(path,team,payload){
  const expectedToken=Auth.getToken();
  try{
   const signal=typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'?AbortSignal.timeout(15000):undefined;
   const response=await fetch(base()+path+(path.includes('?')?'&':'?')+'team_id='+encodeURIComponent(team),{method:payload?'PUT':'GET',headers:{Authorization:'Bearer '+expectedToken,...(payload?{'Content-Type':'application/json'}:{})},body:payload?JSON.stringify(payload):undefined,cache:'no-store',...(signal?{signal}:{})});
   let data;
   try{data=await response.json();}
   catch(error){
    if(['AbortError','TimeoutError'].includes(error.name))throw error;
    if(response.ok)throw Error('Svaret kunde inte läsas. Åtgärden kan inte bekräftas. Läs om kortet innan du försöker igen.');
    data={};
   }
   if(Auth.getToken()!==expectedToken)throw Error('Inloggningen ändrades. Öppna kortet igen.');
   if(!response.ok){const error=Error(data?.error||'Kortet kunde inte hämtas eller sparas.');error.status=response.status;throw error;}
   const cardResponse=path.startsWith('/api/person-card?');
   if(data?.ok!==true||!Number.isSafeInteger(data.revision)||data.revision<(payload?1:0)||cardResponse&&(!data.card||typeof data.card!=='object'||Array.isArray(data.card)))throw Error('Åtgärden kan inte bekräftas. Läs om kortet innan du försöker igen.');
   if(payload){window.NSKViewCache?.clear();try{sessionStorage.removeItem('nsk_view_cache_v1');}catch{}}
   return data;
  }catch(error){
   if(['AbortError','TimeoutError'].includes(error.name))error=Error('Anropet tog för lång tid. Läs om kortet innan du försöker igen.');
   if(payload&&!error.status)error.uncertain=true;
   throw error;
  }
 }
 const path=(kind,id)=>'/api/person-card?kind='+encodeURIComponent(kind)+'&person_id='+encodeURIComponent(id);
 const summaries=new Map();
 const summaryKey=(team,kind,id)=>JSON.stringify([Auth.getToken(),team,kind,String(id)]);
 function remember(team,kind,id,data){
  if(data.card){summaries.set(summaryKey(team,kind,id),{...data.card});if(window.dispatchEvent&&typeof CustomEvent==='function')window.dispatchEvent(new CustomEvent('nsk:person-card',{detail:{team,kind,id:String(id)}}));}
  return data;
 }
 const summary=(team,kind,id)=>summaries.get(summaryKey(team,kind,id));
 const get=async(team,kind,id)=>remember(team,kind,id,await request(path(kind,id),team));
 const save=async(team,kind,id,card,revision,baseCard)=>remember(team,kind,id,await request(path(kind,id),team,{card,revision,...(baseCard===undefined?{}:{base:{card:baseCard}})}));
 async function sharpening(team,kind,id,name,note='',pair='regular'){
  const board=await request('/api/equipment',team);
  const keys=pair==='both'?['regular','goalie']:[pair],needed=keys.filter(key=>!board.requests.some(r=>r.kind===kind&&r.personId===String(id)&&(r.pair||'regular')===key&&!r.done));if(!needed.length)throw Error('Det finns redan ett väntande slipönskemål.');
  return request('/api/equipment',team,{base:{requests:board.requests,checklists:board.checklists},revision:board.revision,requests:[...board.requests,...needed.map(key=>({id:crypto.randomUUID(),kind,personId:String(id),pair:key,name,note,done:false}))],checklists:board.checklists});
 }
 window.PersonCards={get,save,sharpening,profileDescription,summary};
 if(!document.getElementById('playersList'))return;
 const dialog=document.createElement('dialog');dialog.className='person-card-dialog';dialog.setAttribute('aria-labelledby','personCardTitle');
 dialog.innerHTML=`<div class="person-card-header"><h2 id="personCardTitle">Spelarkort</h2><button type="button" id="personCardClose" aria-label="Stäng kort">×</button></div><p id="personCardStatus" role="status" aria-live="polite"></p><div id="personCardContent" hidden><div class="person-card-identity"><button type="button" id="personCardAvatar" aria-label="Visa profilbild i helskärm" aria-haspopup="dialog"><img src="../icon-192.png" alt="NSK:s klubbmärke" width="92" height="92"></button><div><h3 id="personCardName"></h3><p id="personCardTeam" class="person-card-team"></p><span id="personCardRole" class="person-card-badge"></span><section id="personCardIdentityFacts" class="person-card-identity-facts"><h3 id="personCardDetailsTitle">Spelaruppgifter</h3><dl id="personCardDetails" class="person-card-facts"></dl></section></div></div><div id="personCardOverview"><section class="person-card-section"><h3>Skridskor</h3><div class="person-card-pair"><h4 id="personCardRegularTitle">Ordinarie skridskor</h4><dl id="personCardSkates" class="person-card-facts"></dl><details id="personCardProfileInfo" class="person-card-profile-info" hidden><summary>Om profileringen</summary><p id="personCardProfileDescription" class="person-card-note"></p></details><p id="personCardNotes" class="person-card-note" hidden></p></div><div id="personCardGoalieOverview" class="person-card-pair" hidden><h4 id="personCardGoalieTitle">Målvaktsskridskor</h4><dl id="personCardGoalieFacts" class="person-card-facts"></dl><details id="personCardGoalieProfileInfo" class="person-card-profile-info" hidden><summary>Om profileringen</summary><p id="personCardGoalieProfileDescription" class="person-card-note"></p></details><p id="personCardGoalieNote" class="person-card-note" hidden></p></div></section></div><form id="personCardForm" hidden><h3 id="personCardEditTitle">Redigera spelarkort</h3><div class="person-card-fields"><label id="personCardNumberField">Tröjnummer (valfritt)<input name="number" inputmode="numeric" maxlength="3" pattern="[0-9]{0,3}" autocomplete="off"></label><label><span id="personCardPositionLabel">Position (valfritt)</span><input name="position" maxlength="60" placeholder="Ange position"></label><label>Right / Left<select name="hand"><option value="">Ej angivet</option><option value="Right">Right</option><option value="Left">Left</option></select></label></div><h3>Skridskor</h3><div class="person-card-fields"><label>Skridskomodell<input name="model" maxlength="100" placeholder="Märke och modell"></label><label>Skålradie<select name="hollow" aria-label="Skålradie"></select></label><label class="person-card-profile-field">Profilering<select name="profile" aria-label="Profilering" aria-describedby="personCardProfileHelp"></select><small id="personCardProfileHelp"></small></label><input type="hidden" name="radius"></div><label class="person-card-notes">Övriga skridskouppgifter<textarea name="notes" rows="3" maxlength="500" placeholder="Exempelvis skenmodell eller särskilda önskemål"></textarea></label><label id="personCardGoalieLabel"><input id="personCardGoalieEnabled" type="checkbox"> Har även målvaktsskridskor</label><section id="personCardGoalieFields" hidden><h3>Målvaktsskridskor</h3><div id="personCardGoalieEditor" class="person-card-fields"></div></section><div class="person-card-edit-actions"><button type="submit" id="personCardSave" class="nsk-action nsk-action--save">Spara kort</button><button type="button" id="personCardCancel">Avbryt</button></div></form><p class="person-card-hint">Skålradie och profilering följer med nya slipönskemål.</p><div class="person-card-actions"><label id="personCardPairLabel">Önska slipning för<select id="personCardSharpenPair" aria-label="Skridskopar"><option value="regular">Ordinarie skridskor</option><option value="goalie">Målvaktsskridskor</option><option value="both">Båda paren</option></select></label><button type="button" id="personCardSharpen" class="nsk-action nsk-action--save">Önska slipning</button><button type="button" id="personCardEdit">Redigera kort</button><button type="button" id="personCardDismiss">Stäng</button></div></div>`;
 const pairStyle=document.createElement('style');pairStyle.textContent='#personCardGoalieEnabled{width:22px;min-height:22px;height:22px;margin-right:8px}#personCardGoalieLabel{display:flex;align-items:center;margin:16px 0}#personCardGoalieEditor label{display:grid;gap:6px}.goalie-card-facts{grid-column:1/-1;font-size:.85rem;line-height:1.5}';document.head.append(pairStyle);
 document.body.append(dialog);
 const $=id=>dialog.querySelector('#'+id),form=$('personCardForm');
 const photoActions=document.createElement('div');photoActions.className='person-card-photo-actions';photoActions.innerHTML='<button type="button" id="personPhotoLibrary">Välj bild</button><button type="button" id="personPhotoCamera">Kamera</button><button type="button" id="personPhotoRemove">Ta bort bild</button><input type="file" id="personPhotoLibraryInput" accept="image/*" hidden><input type="file" id="personPhotoCameraInput" accept="image/*" capture="environment" hidden>';$('personCardAvatar').closest('.person-card-identity').after(photoActions);
 const coachGallery=document.createElement('section');coachGallery.className='coach-photo-gallery';coachGallery.hidden=true;
 coachGallery.innerHTML='<h3>Bilder</h3><div class="coach-photo-grid"></div><p class="coach-photo-status" role="status"></p><button type="button" class="coach-photo-reload" hidden>Hämta bilder igen</button>';
 photoActions.after(coachGallery);
 const galleryGrid=coachGallery.querySelector('.coach-photo-grid'),galleryStatus=coachGallery.querySelector('.coach-photo-status'),galleryReload=coachGallery.querySelector('.coach-photo-reload');
 const galleryUrls=[];
 function clearGallery(){galleryGrid.replaceChildren();for(const url of galleryUrls.splice(0))URL.revokeObjectURL(url);galleryStatus.textContent='';galleryReload.hidden=true;coachGallery.hidden=true;}
 const photoViewer=document.createElement('dialog');photoViewer.className='person-photo-viewer';photoViewer.setAttribute('aria-labelledby','personPhotoViewerTitle');
 photoViewer.innerHTML='<header class="person-photo-viewer-header"><h2 id="personPhotoViewerTitle"></h2><button type="button" class="person-photo-close" aria-label="Stäng bilden">×</button></header><div class="person-photo-viewer-image" tabindex="0" role="region" aria-label="Bildyta. Nyp eller dubbeltryck för att zooma. Använd plus, minus och piltangenter på tangentbord."></div>';
 document.body.append(photoViewer);
 const photoArea=photoViewer.querySelector('.person-photo-viewer-image');
 const exitPhoto=photoViewer.querySelector('.person-photo-close');
 let photoImage=null,photoOpener=null,photoScale=1,photoX=0,photoY=0,lastTap=null;
 const points=new Map();
 let fullUrl=null,releaseThumb=null;
 async function upgradePhoto(image,target,key='profile'){
  if(!window.PersonPhotos?.fetchFull||!photoViewer.open||photoImage!==image)return;
  let url;
  try{
   url=await window.PersonPhotos.fetchFull(target.team,target.kind,target.id,key);
   if(!url)return;
   const pending=new Image();pending.src=url;await pending.decode();
   if(photoImage!==image||!photoViewer.open)return;
   if(fullUrl)URL.revokeObjectURL(fullUrl);
   fullUrl=url;url=null;image.src=fullUrl;
  }catch{}finally{if(url)URL.revokeObjectURL(url);}
 }
 async function keepExtra(target,upload,expected){
  if(!upload||target!==current||Auth.getToken()!==expected)return '';
  try{
   const result=await PersonPhotos.storeFull(target.team,target.kind,target.id,upload);
   if(result.original)return ' Originalkvalitet sparad för helskärm.';
   if(result.full)return ' En komprimerad helskärmsversion används. Originalkvalitet kräver JPEG eller PNG på högst 5 MB.';
   return ' Miniatyren sparades, men ingen separat originalversion.';
  }catch{return ' Miniatyren sparades, men originalversionen kunde inte sparas.';}
 }
 let ownsFullscreen=false;
 function setPhotoFullscreen(on){
  if(on){
   if(!document.body.classList.contains('app-fullscreen')){
    document.body.classList.add('app-fullscreen');ownsFullscreen=true;
   }
  }else if(ownsFullscreen){
   document.body.classList.remove('app-fullscreen');ownsFullscreen=false;
  }
  window.NSKShellHost?.fullscreen?.(window,document.body.matches('.rink-fullscreen,.app-fullscreen'));
 }
 const bound=(v,min,max)=>Math.min(max,Math.max(min,v));
 function paintPhoto(){
  if(!photoImage)return;
  const {clientWidth:w,clientHeight:h}=photoArea,iw=photoImage.naturalWidth,ih=photoImage.naturalHeight;
  const fit=iw&&ih&&w&&h?Math.min(w/iw,h/ih):0;
  const maxX=Math.max(0,((fit?iw*fit:w)*photoScale-w)/2),maxY=Math.max(0,((fit?ih*fit:h)*photoScale-h)/2);
  photoX=bound(photoX,-maxX,maxX);photoY=bound(photoY,-maxY,maxY);
  photoImage.style.transform='translate('+photoX+'px,'+photoY+'px) scale('+photoScale+')';
  photoArea.dataset.zoomed=String(photoScale>1);
 }
 function zoomPhoto(scale,x=photoArea.clientWidth/2,y=photoArea.clientHeight/2){
  const next=bound(scale,1,4),factor=next/photoScale;
  if(next===1){photoX=photoY=0;}
  else{
   const a=x-photoArea.clientWidth/2,b=y-photoArea.clientHeight/2;
   photoX=a-(a-photoX)*factor;photoY=b-(b-photoY)*factor;
  }
  photoScale=next;paintPhoto();
 }
 function closePhotoViewer(){
  if(photoViewer.open)photoViewer.close();
  if(ownsFullscreen)setPhotoFullscreen(false);
  if(fullUrl){URL.revokeObjectURL(fullUrl);fullUrl=null;}
  releaseThumb?.();releaseThumb=null;
  photoImage=null;points.clear();lastTap=null;photoArea.replaceChildren();photoViewer.querySelector('h2').textContent='';
  const opener=photoOpener;photoOpener=null;
  if(opener?.isConnected)opener.focus({preventScroll:true});
 }
 function displayPhoto(image,title,opener){
  points.clear();lastTap=null;photoOrientation=null;photoScale=1;photoX=photoY=0;photoImage=image;photoOpener=opener;
  image.draggable=false;image.addEventListener('load',()=>{if(photoImage===image)paintPhoto();});
  photoViewer.querySelector('h2').textContent=title;photoArea.replaceChildren(image);
  if(!photoViewer.open){
   if(window.NSKShellActive===false){closePhotoViewer();return;}
   setPhotoFullscreen(true);
   try{photoViewer.showModal();}catch(error){closePhotoViewer();return;}
  }
  fitPhotoToViewport();exitPhoto.focus();
 }
 exitPhoto.onclick=closePhotoViewer;
 photoViewer.addEventListener('cancel',event=>{event.preventDefault();closePhotoViewer();});
 photoViewer.addEventListener('close',()=>{if(!photoViewer.open&&photoImage)closePhotoViewer();});
 photoViewer.addEventListener('keydown',event=>{
  if(event.key==='+'||event.key==='='){event.preventDefault();zoomPhoto(photoScale+.5);}
  else if(event.key==='-'){event.preventDefault();zoomPhoto(photoScale-.5);}
  else if(event.key==='0'){event.preventDefault();zoomPhoto(1);}
  else if(event.target===photoArea&&photoScale>1){
   const moves={ArrowLeft:[34,0],ArrowRight:[-34,0],ArrowUp:[0,34],ArrowDown:[0,-34]};
   const delta=moves[event.key];if(delta){event.preventDefault();photoX+=delta[0];photoY+=delta[1];paintPhoto();}
  }
 });
 const local=(x,y)=>{const rect=photoArea.getBoundingClientRect();return [x-rect.left,y-rect.top];};
 photoArea.addEventListener('wheel',event=>{event.preventDefault();zoomPhoto(photoScale*Math.exp(-bound(event.deltaY,-150,150)/350),...local(event.clientX,event.clientY));},{passive:false});
 photoArea.addEventListener('dblclick',event=>{if(event.sourceCapabilities?.firesTouchEvents)return;zoomPhoto(photoScale>1?1:2,...local(event.clientX,event.clientY));});
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 photoArea.addEventListener('pointerdown',event=>{
  if((event.pointerType==='mouse'&&event.button!==0)||points.size>=2)return;
  const p={x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,touch:event.pointerType==='touch',multiple:points.size>0};
  if(points.size){for(const other of points.values())other.multiple=true;lastTap=null;}
  points.set(event.pointerId,p);try{photoArea.setPointerCapture?.(event.pointerId);}catch{}
 });
 photoArea.addEventListener('pointermove',event=>{
  const p=points.get(event.pointerId);if(!p)return;
  const dx=event.clientX-p.x,dy=event.clientY-p.y;
  if(points.size===2){
   const other=[...points.values()].find(x=>x!==p),old=distance(p,other);
   const cx=(p.x+other.x)/2,cy=(p.y+other.y)/2;
   p.x=event.clientX;p.y=event.clientY;
   if(old>6){zoomPhoto(photoScale*distance(p,other)/old,...local(cx,cy));photoX+=dx/2;photoY+=dy/2;paintPhoto();}
  }else{
   p.x=event.clientX;p.y=event.clientY;
   if(photoScale>1){photoX+=dx;photoY+=dy;paintPhoto();}
  }
 });
 photoArea.addEventListener('pointerup',event=>{
  const p=points.get(event.pointerId);points.delete(event.pointerId);
  if(!p?.touch||p.multiple||Math.hypot(event.clientX-p.startX,event.clientY-p.startY)>13)return;
  const now=Date.now();
  if(lastTap&&now-lastTap.at<320&&Math.hypot(event.clientX-lastTap.x,event.clientY-lastTap.y)<36){
   lastTap=null;zoomPhoto(photoScale>1?1:2,...local(event.clientX,event.clientY));
  }else lastTap={x:event.clientX,y:event.clientY,at:now};
 });
 for(const type of ['pointercancel','lostpointercapture'])photoArea.addEventListener(type,event=>points.delete(event.pointerId));
 let photoOrientation=null;
 function fitPhotoToViewport(){
  if(!photoImage||!photoViewer.open||!photoArea.clientWidth||!photoArea.clientHeight)return;
  const orientation=photoArea.clientWidth>=photoArea.clientHeight?'landscape':'portrait';
  if(photoOrientation&&photoOrientation!==orientation){
   photoScale=1;photoX=photoY=0;points.clear();lastTap=null;
  }
  photoOrientation=orientation;paintPhoto();
 }
 window.addEventListener('resize',fitPhotoToViewport);
 if(typeof ResizeObserver==='function')new ResizeObserver(fitPhotoToViewport).observe(photoArea);
 window.addEventListener('pagehide',closePhotoViewer);
 window.addEventListener('nsk:page-hide',closePhotoViewer);
 function clearPrivatePhotos(){
  closePhotoViewer();clearGallery();if(current?.kind==='coach'){current.gallery=null;controls();}
 }
 window.addEventListener('nsk:session-changed',clearPrivatePhotos);window.addEventListener('nsk:team-changed',clearPrivatePhotos);
 $('personCardAvatar').onclick=()=>{
  if(!current)return;
  const opener=$('personCardAvatar'),image=document.createElement('img');image.src=opener.querySelector('img')?.src||'../icon-192.png';image.alt='Profilbild för '+current.name;
  displayPhoto(image,current.name,opener);
  const thumb=opener.querySelector('img');
  const refreshThumb=()=>{if(photoImage===image&&!fullUrl&&thumb?.src)image.src=thumb.src;};
  thumb?.addEventListener('load',refreshThumb);releaseThumb=()=>thumb?.removeEventListener('load',refreshThumb);
  void upgradePhoto(image,current);
 };
 const recovery=document.createElement('button');recovery.type='button';recovery.hidden=true;form.after(recovery);
 const skateIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h5l1 7 7 3v4H4V9h1zM3 21h17l2-2M7 17v4m10-4v4M7 6h3m-3 3h4"/></svg>';
 for(const id of ['personCardRegularTitle','personCardGoalieTitle','personCardSharpen'])$(id).insertAdjacentHTML('afterbegin',skateIcon);
 $('personCardEdit').insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4M4 16l4 4"/></svg>');

 let current=null,pending=false,version=0,conflicted=false,editing=false,goalieEditor=null;
 const status=text=>{$('personCardStatus').textContent=text;};
 const flatValues=()=>Object.fromEntries([...form.elements].filter(e=>e.name&&(e.name!=='radius'||Object.hasOwn(current.card,'radius'))).map(e=>[e.name,e.value.trim()]));
 const values=()=>({...flatValues(),goalieEnabled:$('personCardGoalieEnabled').checked,goalie:{radius:current.card.goalie?.radius||'',...goalieEditor.get()}});
 const dirty=()=>editing&&current&&JSON.stringify(values())!==JSON.stringify({...current.card,goalieEnabled:current.card.goalieEnabled??false,goalie:{radius:'',model:'',hollow:'17 mm',profile:'',notes:'',...current.card.goalie}});
 function selectionOptions(card=current.card){
  const hollow=form.elements.hollow,profile=form.elements.profile;
  hollow.replaceChildren(new Option('Ej angivet',''));
  for(let mm=15;mm<=25;mm++)hollow.append(new Option(mm+' mm',mm+' mm'));
  profile.replaceChildren(new Option('Ej angivet',''));
  for(const [label,items] of profileGroups){const group=document.createElement('optgroup');group.label=label;for(const [name,description] of items){const option=new Option(name,name);option.title=description;group.append(option);}profile.append(group);}
  // Retain values saved before these lists existed; never silently replace them.
  for(const field of [hollow,profile]){const value=card[field.name]||'';if(value&&![...field.options].some(o=>o.value===value))field.prepend(new Option('Tidigare värde: '+value,value));}
 }
 function showProfileHelp(){
  const description=profileDescription(form.elements.profile.value);
  $('personCardProfileHelp').textContent=description;$('personCardProfileHelp').hidden=!description;
 }
 function fillForm(card=current.card){goalieEditor=SkateFields.editor($('personCardGoalieEditor'),card.goalie||{hollow:'17 mm'});$('personCardGoalieEnabled').checked=!!card.goalieEnabled;$('personCardGoalieFields').hidden=!card.goalieEnabled;selectionOptions(card);for(const field of [...form.elements].filter(e=>e.name))field.value=card[field.name]||'';showProfileHelp();}
 $('personCardGoalieEnabled').onchange=()=>{$('personCardGoalieFields').hidden=!$('personCardGoalieEnabled').checked;};
 form.elements.profile.addEventListener('change',showProfileHelp);
 function facts(target,rows){
  target.replaceChildren();
  for(const [label,value] of rows){const item=document.createElement('div'),term=document.createElement('dt'),detail=document.createElement('dd');term.textContent=label;detail.textContent=value||'Ej angivet';item.append(term,detail);target.append(item);}
 }
 function render(){
  const player=current.kind==='player',card=current.card;
  $('personCardName').textContent=current.name;$('personCardRole').textContent=player&&card.number?'#'+card.number:player?'Spelare':'Tränare';
  $('personCardTeam').textContent=window.Auth?.activeTeam?.()||'';
  const avatar=$('personCardAvatar');
  avatar.replaceChildren();const image=document.createElement('img');image.src='../icon-192.png';image.alt='Profilbild för '+current.name;image.width=image.height=124;avatar.append(image);window.PersonPhotos?.mount(image,current.team,current.kind,current.id);
  $('personCardDetailsTitle').textContent=player?'Spelaruppgifter':'Tränaruppgifter';
  facts($('personCardDetails'),player?[['Position',card.position],['Fattning',card.hand]]:[['Tränarroll / ansvar',card.position],['Klubbfattning',card.hand]]);
  facts($('personCardSkates'),[['Skålradie',card.hollow],['Profilering',card.profile],['Skridskomodell',card.model]]);
  const description=profileDescription(card.profile);$('personCardProfileDescription').textContent=description;$('personCardProfileInfo').hidden=!description;
  $('personCardNotes').textContent=card.notes;$('personCardNotes').hidden=!card.notes;
  $('personCardNumberField').hidden=!player;$('personCardGoalieLabel').hidden=!player;
  $('personCardGoalieOverview').hidden=!card.goalieEnabled;
  if(card.goalieEnabled){facts($('personCardGoalieFacts'),[['Skålradie',card.goalie?.hollow],['Profilering',card.goalie?.profile],['Skridskomodell',card.goalie?.model]]);const description=profileDescription(card.goalie?.profile);$('personCardGoalieProfileDescription').textContent=description;$('personCardGoalieProfileInfo').hidden=!description;$('personCardGoalieNote').textContent=card.goalie?.notes||'';$('personCardGoalieNote').hidden=!card.goalie?.notes;}
  $('personCardPositionLabel').textContent=player?'Position (valfritt)':'Tränarroll / ansvar (valfritt)';
  form.elements.position.placeholder=player?'Ange position':'Exempelvis huvudtränare eller målvaktstränare';
  $('personCardEditTitle').textContent=player?'Redigera spelarkort':'Redigera tränarkort';
  $('personCardIdentityFacts').hidden=editing;$('personCardOverview').hidden=editing;form.hidden=!editing;controls();
 }
 function controls(){
  recovery.hidden=!conflicted;recovery.disabled=pending;recovery.textContent=editing?'Hämta senaste och granska mina ändringar':'Läs om kortet';
  for(const field of [...form.elements].filter(e=>e.name))field.disabled=pending||conflicted||!current||(['number','position','hand'].includes(field.name)?!current.canEditProfile:!current.canEditSkates);
  $('personCardSave').disabled=pending||conflicted;
  const coach=current?.kind==='coach';
  photoActions.hidden=coach?!current.gallery?.canEdit:!current?.canEditPhoto;
  $('personPhotoLibrary').textContent=coach?'Lägg till bild':'Välj bild';
  $('personPhotoRemove').hidden=coach;
  const full=coach&&current.gallery?.images.length+Number(!!current.gallery?.photo)>=current.gallery?.limit;
  for(const button of photoActions.querySelectorAll('button'))button.disabled=pending||conflicted||full;
  for(const button of galleryGrid.querySelectorAll('button[data-gallery-action]'))button.disabled=pending||conflicted;
  galleryReload.disabled=pending;
  $('personCardEdit').hidden=editing||!current?.canEditSkates;$('personCardEdit').disabled=pending||conflicted;
  $('personCardSharpenPair').disabled=pending||conflicted||!current?.canRequest;$('personCardSharpenPair').hidden=editing||!current?.canRequest||!current.card.goalieEnabled;$('personCardPairLabel').hidden=$('personCardSharpenPair').hidden;for(const field of dialog.querySelectorAll('#personCardGoalieFields input,#personCardGoalieFields select,#personCardGoalieFields textarea,#personCardGoalieEnabled'))field.disabled=pending||conflicted||!current?.canEditSkates;
  $('personCardSharpen').hidden=editing||!current?.canRequest;$('personCardSharpen').disabled=pending||conflicted;
  for(const id of ['personCardClose','personCardDismiss','personCardCancel'])$(id).disabled=pending;
 }
 function close(){if(pending)return;if(dirty()&&!confirm('Stäng kortet utan att spara ändringarna?'))return;version++;closePhotoViewer();clearGallery();dialog.close();current=null;}
 $('personCardClose').onclick=close;$('personCardDismiss').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 $('personCardEdit').onclick=()=>{if(!current||pending||conflicted)return;editing=true;fillForm();render();form.querySelector('input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')?.focus();};
 $('personCardCancel').onclick=()=>{if(pending)return;fillForm();editing=false;render();status('');};
 async function open(target){
  if(pending)return;
  const [kind,id]=target.dataset.rosterName.split(':'),team=target.dataset.rosterTeam;

  for(const id of ['personCardProfileInfo','personCardGoalieProfileInfo'])$(id).open=false;
  const generation=++version;clearGallery();current=null;conflicted=false;editing=false;$('personCardContent').hidden=true;status('Hämtar kort…');
  $('personCardTitle').textContent=kind==='player'?'Spelarkort':'Tränarkort';dialog.showModal();
  try{
   const data=await get(team,kind,id);if(generation!==version)return;
   current={...data,team,kind,id};fillForm();render();$('personCardContent').hidden=false;
   status(data.canEditSkates?'':'Du har läsbehörighet.');
   if(kind==='coach')void fetchGallery(current);
  }catch(error){if(generation===version)status(error.message);}
 }
 document.addEventListener('click',event=>{const target=event.target.closest('[data-roster-name][data-roster-team]');if(!target)return;event.preventDefault();void open(target);});
 async function recoverConflict(){
  if(!current||pending||!conflicted)return;
  const previous=current,expectedToken=Auth.getToken(),generation=version,draft=editing?values():null;
  pending=true;controls();status('Hämtar senaste kortet…');
  try{
   const latest=await get(previous.team,previous.kind,previous.id);
   let proposed=latest.card;
   if(draft){
    if(!latest.canEditSkates||!latest.canEditProfile&&['number','position','hand'].some(k=>draft[k]!==previous.card[k]))throw Error('Din behörighet att ändra kortet har ändrats. Utkastet är inte sparat.');
    const {mergeConcurrent}=await concurrency();
    proposed=mergeConcurrent(previous.card,draft,latest.card,true);
   }
   if(current!==previous||version!==generation||Auth.getToken()!==expectedToken)throw Error('Inloggningen eller kortet ändrades. Öppna kortet igen.');
   current={...previous,...latest};conflicted=false;fillForm(proposed);render();
   status(draft?'Senaste kortet är hämtat. Dina ändringar finns kvar i formuläret. Granska och tryck Spara kort.':'Senaste kortet är hämtat.');
  }catch(error){status(error.message+' Inga ändringar har sparats.');}
  finally{pending=false;controls();}
 }
 recovery.onclick=()=>void recoverConflict();
 async function perform(action){
  if(!current||pending||conflicted)return;pending=true;controls();
  try{await action();}catch(error){if(error.status===409||error.uncertain){conflicted=true;status(error.message+' Läs om kortet med knappen nedan.');}else status(error.message+' Ändringen har inte bekräftats som sparad.');}
  finally{pending=false;controls();}
 }
 form.onsubmit=event=>{event.preventDefault();void perform(async()=>{
  status('Sparar kort…');const result=await save(current.team,current.kind,current.id,values(),current.revision,current.card);
  current.card=result.card;current.revision=result.revision;editing=false;fillForm();render();status('Kortet är sparat.');
 });};
 function drawGallery(target){
  closePhotoViewer();clearGallery();coachGallery.hidden=false;
  const data=target.gallery;if(!data)return;
  const entries=[...(data.photo?[{id:'profile',photo:data.photo}]:[]),...data.images];
  galleryStatus.textContent=entries.length?entries.length+' av '+data.limit+' bilder.':'Inga bilder ännu.';
  for(const [index,entry] of entries.entries()){
   const primary=entry.id==='profile',label=primary?'Profilbild':'Bild '+(index+1),item=document.createElement('div');
   item.className='coach-photo-item';
   const preview=document.createElement('button'),image=document.createElement('img'),caption=document.createElement('span');
   preview.type='button';preview.className='coach-photo-preview';preview.setAttribute('aria-haspopup','dialog');preview.setAttribute('aria-label','Visa '+label.toLowerCase());
   const src=PersonPhotos.blobUrl(entry.photo);galleryUrls.push(src);image.src=src;image.alt='';image.width=image.height=96;caption.textContent=label;
   preview.append(image,caption);item.append(preview);galleryGrid.append(item);
   preview.onclick=()=>{
    if(current!==target||target.gallery!==data)return;
    const large=document.createElement('img');large.src=src;large.alt=label+' för '+target.name;
    displayPhoto(large,target.name+' · '+label,preview);
    void upgradePhoto(large,target,entry.id);
   };
   if(!data.canEdit)continue;
   const action=(kind,title)=>{
    const button=document.createElement('button');button.type='button';button.dataset.galleryAction=kind;button.textContent=title;
    button.setAttribute('aria-label',kind==='select'?'Använd '+label.toLowerCase()+' som profilbild':'Ta bort '+label.toLowerCase());item.append(button);
    button.onclick=()=>{if(kind==='remove'&&!confirm('Ta bort '+label.toLowerCase()+'?'))return;void changeGallery({action:kind,id:entry.id});};
   };
   if(!primary)action('select','Gör till profilbild');
   if(!primary||entries.length===1)action('remove','Ta bort');
  }
  if(data.canEdit&&entries.length>1&&data.photo)galleryStatus.textContent+=' Vill du ta bort profilbilden? Välj en annan först.';
  controls();
 }
 async function fetchGallery(target){
  if(!target||target!==current||target.kind!=='coach')return;
  const generation=version,expected=Auth.getToken(),team=Auth.activeTeam?.();
  const valid=()=>target===current&&generation===version&&Auth.getToken()===expected&&Auth.activeTeam?.()===team;
  coachGallery.hidden=false;galleryReload.hidden=true;galleryStatus.textContent='Hämtar bilder…';
  try{const data=await PersonPhotos.gallery(target.team,target.id);if(!valid())return;target.gallery=data;drawGallery(target);}
  catch(error){if(!valid())return;target.gallery=null;clearGallery();coachGallery.hidden=false;galleryStatus.textContent=error.message;galleryReload.hidden=false;controls();}
 }
 galleryReload.onclick=()=>void fetchGallery(current);
 async function changeGallery(change,file){
  const target=current;if(!target?.gallery?.canEdit)return;
  await perform(async()=>{
   try{
    status(change.action==='add'?'Förbereder bilden…':'Sparar bildändringen…');
    const expected=Auth.getToken(),upload=file?await PersonPhotos.prepareFullUpload(file):null;
    if(Auth.getToken()!==expected)return;
    const data=upload?{...change,photo:upload.photo}:change;
    if(target!==current||!target.gallery?.canEdit)throw Error('Inloggningen eller kortet ändrades. Öppna kortet igen.');
    const saved=await PersonPhotos.gallery(target.team,target.id,{...data,revision:target.gallery.revision});
    if(target!==current||!target.gallery?.canEdit)return;
    target.gallery=saved;drawGallery(target);const note=await keepExtra(target,upload,expected);
    if(target===current)status((change.action==='select'?'Profilbilden är uppdaterad.':change.action==='remove'?'Bilden är borttagen.':'Bilden är sparad.')+note);
   }catch(error){
    if(error.status!==409)throw error;
    if(target===current){await fetchGallery(target);status('Bilderna ändrades av någon annan. Kontrollera galleriet och försök igen.');}
   }
  });
 }
 async function changePhoto(file,remove=false){if(!current?.canEditPhoto||!window.PersonPhotos)return;await perform(async()=>{status(remove?'Tar bort profilbild…':'Förbereder profilbild…');const target=current,expected=Auth.getToken(),upload=remove?null:await PersonPhotos.prepareFullUpload(file),photo=upload?.photo||null;if(target!==current||Auth.getToken()!==expected)return;const latest=await PersonPhotos.get(target.team,target.kind,target.id);if(!latest.canEdit)throw Error('Din behörighet att ändra bilden har ändrats.');await PersonPhotos.save(target.team,target.kind,target.id,photo,latest.revision);const note=await keepExtra(target,upload,expected);if(target!==current)return;render();status((remove?'Profilbilden är borttagen. NSK-loggan visas.':'Profilbilden är sparad och synkas med Truppen.')+note);});}
 $('personPhotoLibrary').onclick=()=>$('personPhotoLibraryInput').click();$('personPhotoCamera').onclick=()=>$('personPhotoCameraInput').click();
 for(const id of ['personPhotoLibraryInput','personPhotoCameraInput'])$(id).onchange=event=>{const file=event.target.files?.[0];event.target.value='';if(file){if(current?.kind==='coach')void changeGallery({action:'add'},file);else void changePhoto(file);}};
 $('personPhotoRemove').onclick=()=>void changePhoto(null,true);
 $('personCardSharpen').onclick=()=>void perform(async()=>{
  status('Skapar slipönskemål…');
  if(!current.card.hollow&&!confirm('Skålradie saknas. Skicka önskemålet ändå med uppmaning till materialförvaltaren att kontrollera skålradien?')){status('Ange skålradie innan du skickar önskemålet.');return;}
  const result=await sharpening(current.team,current.kind,current.id,current.name,'',current.card.goalieEnabled?$('personCardSharpenPair').value:'regular');
  current.revision=result.revision;status('Slipönskemålet är sparat hos Materialförvaltare med kortets skridskouppgifter.');
 });
})();
