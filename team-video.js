// NSK lagchatt: no recording, no media capture before an explicit control click.
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const endpoint=window.APP_CONFIG?.VIDEO_URL;
const card=$('meetingCard');
if(!card||!endpoint)return;
let ws=null,self=null,preview=null,passTimer=0,joinTimer=0,ready=false,joining=false;
let activeMeeting=false,checking=false,callToken=null,nextRefresh=0;
const supported=typeof RTCPeerConnection==='function'&&!!navigator.mediaDevices?.getUserMedia;
const eligible=()=>window.Auth?.getToken()&&Auth.activeTeam()==='NSK Team 18'&&Auth.getSession()?.permissions?.includes('read');
const visible=()=>!document.hidden&&window.NSKShellActive!==false;
const pollDelay=18000;
const peers=new Map(),output={audio:null,video:null,screen:null},busy={audio:false,video:false,screen:false};
const kinds=['audio','video','screen'];
const canShare=typeof navigator.mediaDevices?.getDisplayMedia==='function';
const meeting=$('meetingCard'),full=$('fullscreen');
let inlineFull=false,meetingClock=0,meetingStart=0,pinnedId=null;
const tiles=$('tiles'),meta=$('meetingMeta'),clock=$('meetingClock');
function controlsLabel(button,name,label){
 button.setAttribute('aria-label',name);button.title=name;
 const text=button.querySelector('[data-control-label]');if(label&&text)text.textContent=label;
}
function tickClock(){
 const seconds=Math.max(0,Math.floor((Date.now()-meetingStart)/1000));
 clock.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
function pinLayout(){
 let selected=false;
 for(const tile of tiles.children){
  const pinned=tile.dataset.id===pinnedId,button=tile.querySelector('.meeting-pin');
  tile.classList.toggle('is-pinned',pinned);selected||=pinned;
  if(button){
   button.setAttribute('aria-pressed',String(pinned));
   controlsLabel(button,(pinned?'Lossa ':'Fäst ')+tile.dataset.name);
  }
 }
 if(!selected)pinnedId=null;
 tiles.classList.toggle('has-pinned',selected);
 tiles.dataset.count=String(tiles.children.length);
}
function meetingIcon(paths){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 for(const [key,value] of Object.entries({'aria-hidden':'true',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round'}))svg.setAttribute(key,value);
 path.setAttribute('d',paths);svg.append(path);return svg;
}
function displayMic(view,active){view.tile.classList.toggle('is-muted',!active);view.mic.hidden=active;}

const inFullscreen=()=>inlineFull||document.fullscreenElement===meeting;
function paintFull(){
 const active=inFullscreen();full.setAttribute('aria-pressed',String(active));controlsLabel(full,active?'Avsluta helskärm':'Helskärm',active?'Minimera':'Helskärm');
}
function setInlineFull(active){
 inlineFull=active;meeting.classList.toggle('is-app-fullscreen',active);document.body.classList.toggle('app-fullscreen',active);
 for(const sibling of [document.querySelector('.home-hero'),document.querySelector('.chat-notification-settings'),document.querySelector('.team-chat-card')]){
  if(sibling)sibling.inert=active;
 }
 window.NSKShellHost?.fullscreen?.(window,active);
 paintFull();
}
async function toggleFull(){
 if(!self)return;
 if(inFullscreen()){
  if(inlineFull)setInlineFull(false);
  else if(document.fullscreenElement===meeting)await document.exitFullscreen().catch(()=>{});
  return;
 }
 if(document.fullscreenEnabled&&meeting.requestFullscreen){
  try{await meeting.requestFullscreen();if(document.fullscreenElement===meeting){paintFull();return;}}catch{}
 }
 if(self)setInlineFull(true);
}
full.onclick=()=>void toggleFull();
document.addEventListener('fullscreenchange',paintFull);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&inlineFull){setInlineFull(false);full.focus();}});
$('shareHelp').textContent=canShare
 ?'Dela ett fönster, en flik eller hela skärmen. Kameran kan vara på samtidigt.'
 :'Du kan se andras skärmar här. Dela din egen från en dator.';
let localScreen=null;
let generation=0;
const status=v=>{$('status').textContent=v;};
async function api(path='',method='GET',body){
 const token=eligible()&&Auth.getToken();
 if(!token||(callToken&&callToken!==token))throw Object.assign(Error('Logga in igen för att delta i videomötet.'),{status:401});
 const r=await fetch(endpoint+'/meeting'+path,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'omit',cache:'no-store',signal:AbortSignal.timeout?.(8000)});
 if(Auth.getToken()!==token)throw Object.assign(Error('Inloggningen har ändrats.'),{status:401});
 if(r.status===204)return null;
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(Error(data.error||'Videomötet kunde inte nås.'),{status:r.status});
 return data;
}
function paintLobby(){
 $('heading').textContent=activeMeeting?'Ett videomöte pågår':'Videomöte i lagchatten';
 $('join').textContent=activeMeeting?'Gå med':'Starta videomöte';
 $('join').disabled=!ready||joining||!supported;
}
async function refresh(force=false,resetStatus=false){
 if(!eligible()||checking||ws||joining||(!force&&!visible())||(!force&&Date.now()<nextRefresh))return;
 card.hidden=false;if(!supported){status('Öppna lagchatten i en webbläsare med videostöd.');return;}
 checking=true;nextRefresh=Date.now()+pollDelay;
 try{
  const data=await api();
  activeMeeting=data.active===true;ready=true;paintLobby();
  if(resetStatus||!$('status').textContent||$('status').dataset.lobby==='true'){
   status(activeMeeting?(data.count===1?'1 deltagare i mötet.':data.count>1?data.count+' deltagare i mötet.':'Mötet är öppet.'): 'Kamera och mikrofon är av när du går med.');
   $('status').dataset.lobby='true';
  }
 }catch(e){if(!ready||[401,403].includes(e.status)){if([401,403].includes(e.status))ready=false;status(e.message);paintLobby();}}
 finally{checking=false;}
}
function send(p){if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(p));}
function statusForConnections(){
 if(!self)return;
 const list=[...peers.values()],n=list.filter(p=>p.pc.connectionState==='connected').length;
 if(!list.length){status('Du är först i mötet. Andra lagmedlemmar kan ansluta från lagchatten.');return;}
 if(list.some(p=>['failed','disconnected'].includes(p.pc.connectionState)||(p.timedOut&&p.pc.connectionState!=='connected'))){
  status('Ljud och bild kan inte ansluta stabilt. Prova samma wifi och gå med igen vid behov.');return;
 }
 status(n===list.length?'Ansluten · '+(n+1)+' deltagare':'Ansluter ljud och bild…');
}
function videoTile(person,mine){
 const tile=document.createElement('div'),avatar=document.createElement('span'),tag=document.createElement('p'),v=document.createElement('video');
 tile.className='tile is-muted';tile.dataset.participant=person.seat;tile.dataset.id=person.id;tile.dataset.name=person.name||'Lagmedlem';
 avatar.className='avatar';
 avatar.textContent=tile.dataset.name.trim().split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]||'').join('').toLocaleUpperCase('sv-SE')||'?';avatar.setAttribute('aria-hidden','true');
 const fullName=tile.dataset.name+(mine?' (du)':'');
 tag.className='tag';
 const name=document.createElement('span'),mic=document.createElement('span');
 name.className='meeting-person-name';name.textContent=fullName;name.title=fullName;
 mic.className='meeting-muted';mic.setAttribute('role','img');mic.setAttribute('aria-label','Mikrofon av');mic.title='Mikrofon av';
 mic.append(meetingIcon('M12 15a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v7a3 3 0 0 0 3 3Zm-7-3a7 7 0 0 0 14 0m-7 7v3M3 3l18 18'));
 tag.append(name,mic);
 v.autoplay=true;v.playsInline=true;v.setAttribute('playsinline','');
 if(mine){v.muted=true;v.classList.add('self');}
 v.setAttribute('aria-label',fullName);
 const pin=document.createElement('button');pin.type='button';pin.className='meeting-pin';
 pin.append(meetingIcon('m16 3 5 5-3 1-3 4v3l-2 2-3-3-5 5m5-5-4-4 2-2h3l4-3 1-3Z'));
 pin.addEventListener('click',()=>{pinnedId=pinnedId===person.id?null:person.id;pinLayout();});
 tile.append(avatar,v,tag,pin);tiles.append(tile);pinLayout();
 return {tile,v,tag,mic};
}
function play(tile){
 if(!tile?.v.srcObject)return;
 tile.v.play().catch(()=>{if(self)$('play').hidden=false;});
}
function screenTile(person,mine){
 const tile=document.createElement('div'),avatar=document.createElement('span'),tag=document.createElement('p'),v=document.createElement('video');
 tile.className='tile';tile.dataset.presentation=person.seat;tile.hidden=true;
 avatar.className='avatar';avatar.textContent='Ansluter till skärmen…';
 tag.className='tag';tag.textContent=mine?'Du delar skärm':(person.name||'Lagmedlem')+' delar skärm';
 v.autoplay=true;v.playsInline=true;v.setAttribute('playsinline','');v.muted=true;
 v.setAttribute('aria-label',tag.textContent);
 const showFirstFrame=()=>{if(!tile.hidden&&v.readyState>=2&&v.videoWidth>0)v.classList.add('playing');};
 v.addEventListener('loadeddata',showFirstFrame);v.addEventListener('playing',showFirstFrame);
 tile.append(avatar,v,tag);$('screens').append(tile);return {tile,v,tag};
}
function syncStage(){
 const shown=Boolean($('screens').querySelector('.tile:not([hidden])'));
 $('presentation').hidden=!shown;meeting.classList.toggle('is-presenting',shown);
 $('screens').dataset.count=String($('screens').querySelectorAll('.tile:not([hidden])').length);
}
function paintScreen(view,on){
 if(!view)return;
 view.tile.hidden=!on;view.v.classList.toggle('playing',!!on&&!!view.v.srcObject&&view.v.readyState>=2&&view.v.videoWidth>0);
 if(on&&view.v.srcObject)play(view);syncStage();
}
function buttonState(kind){
 if(kind==='screen'){
  const b=$('share');controlsLabel(b,output.screen?'Sluta dela':'Dela skärm',output.screen?'Sluta dela':'Dela');
  b.setAttribute('aria-pressed',String(!!output.screen));b.disabled=!canShare||busy.screen;return;
 }
 const b=$(kind==='audio'?'mic':'cam'),word=kind==='audio'?'mikrofon':'kamera';
 controlsLabel(b,(output[kind]?'Stäng av ':'Slå på ')+word);
 b.setAttribute('aria-pressed',String(!!output[kind]));b.disabled=busy[kind];
}
function announce(id){send({type:'media',to:id,audio:!!output.audio,video:!!output.video,screen:!!output.screen});}
async function setTrack(kind,track){
 output[kind]=track;
 if(preview&&kind==='audio')displayMic(preview,!!track);
 if(kind==='screen'&&localScreen){
  localScreen.v.srcObject=track?new MediaStream([track]):null;paintScreen(localScreen,!!track);
 }
 if(preview&&kind==='video'){
  preview.v.srcObject=track?new MediaStream([track]):null;
  preview.v.classList.toggle('playing',!!track);if(track)play(preview);
 }
 for(const p of peers.values()){
  p.senders[kind]?.replaceTrack(track).catch(()=>status('Kunde inte dela '+(kind==='screen'?'skärmen.':kind==='video'?'kameran.':'mikrofonen.')));
  announce(p.id);
 }
 buttonState(kind);
}
async function toggle(kind){
 if(!self||busy[kind]||(kind==='screen'&&!canShare))return;
 if(output[kind]){output[kind].stop();await setTrack(kind,null);return;}
 const started=generation;busy[kind]=true;buttonState(kind);
 let stream;
 try{
  stream=kind==='screen'?await navigator.mediaDevices.getDisplayMedia({video:{width:{ideal:1600},height:{ideal:900},frameRate:{ideal:15,max:24}},audio:false}):await navigator.mediaDevices.getUserMedia(kind==='audio'?{audio:true}:{video:{width:{ideal:640},height:{ideal:360},frameRate:{ideal:20,max:24},facingMode:'user'}});
  if(started!==generation||!self){for(const t of stream.getTracks())t.stop();return;}
  const track=stream.getTracks()[0];if(!track)throw Error('Ingen källa.');
  track.addEventListener('ended',()=>{if(output[kind]===track)void setTrack(kind,null);});
  await setTrack(kind,track);statusForConnections();
 }catch{if(started===generation)status(kind==='screen'?'Skärmdelningen startades inte. Tryck Dela skärm för att försöka igen.':'Ge NSK behörighet till '+(kind==='audio'?'mikrofonen':'kameran')+' i webbläsaren och försök igen.');}
 finally{if(started===generation){busy[kind]=false;buttonState(kind);}}
}
function removePeer(id){
 const p=peers.get(id);if(!p)return;
 peers.delete(id);clearTimeout(p.timer);p.pc.close();p.view.v.srcObject=null;p.view.tile.remove();pinLayout();p.screenView.v.srcObject=null;p.screenView.tile.remove();syncStage();statusForConnections();
}
function enqueue(p,job){
 p.chain=p.chain.then(()=>peers.get(p.id)===p?job():undefined).catch(()=>{
  if(peers.get(p.id)===p)status('En deltagare kunde inte ansluta. Prova samma wifi och gå med på nytt.');
 });
}
function linkPeer(person){
 if(!self||person.id===self.id||peers.has(person.id))return;
 const view=videoTile(person,false),screenView=screenTile(person,false),stream=new MediaStream();
 const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]});
 const p={id:person.id,view,screenView,screenOn:false,pc,stream,senders:{},ice:[],chain:Promise.resolve()};
 peers.set(p.id,p);
 p.timer=setTimeout(()=>{p.timedOut=true;statusForConnections();},16000);
 pc.onicecandidate=e=>{if(e.candidate)send({type:'ice',to:p.id,ice:e.candidate.toJSON()});};
 pc.onconnectionstatechange=statusForConnections;
 pc.ontrack=({track,transceiver})=>{
  if(pc.getTransceivers().indexOf(transceiver)===2||transceiver.mid==='2'){
   screenView.v.srcObject=new MediaStream([track]);paintScreen(screenView,p.screenOn);return;
  }
  if(!stream.getTracks().includes(track))stream.addTrack(track);
  if(!view.v.srcObject)view.v.srcObject=stream;
  play(view);
 };
 announce(p.id);
 if(self.id<p.id)enqueue(p,async()=>{
  for(const kind of kinds){
   const tx=pc.addTransceiver(kind==='screen'?'video':kind,{direction:'sendrecv'});p.senders[kind]=tx.sender;await tx.sender.replaceTrack(output[kind]);
  }
  await pc.setLocalDescription(await pc.createOffer());
  send({type:'offer',to:p.id,sdp:pc.localDescription.sdp});
 });
 statusForConnections();
}
function onSignal(data){
 if(data.type==='welcome'){
  clearTimeout(joinTimer);self=data.self;
  joining=false;$('heading').textContent='Videomöte';$('join').hidden=true;$('call').hidden=false;
  meta.hidden=false;meeting.classList.add('is-in-call');
  meetingStart=Date.now();tickClock();meetingClock=setInterval(tickClock,1000);
  preview=videoTile(self,true);localScreen=screenTile(self,true);buttonState('screen');statusForConnections();
  for(const person of data.peers)linkPeer(person);
  passTimer=setInterval(async()=>{
   const socket=ws;if(!socket||!self)return;
   try{await api('/renew','POST',{sid:self.id});}catch(e){if(ws===socket&&[401,403].includes(e.status))end(e.message);}
  },55000);return;
 }
 if(data.type==='peer'){linkPeer(data.peer);return;}
 if(data.type==='leave'){removePeer(data.id);return;}
 const p=peers.get(data.from);if(!p)return;
 if(data.type==='media'){
  p.view.v.classList.toggle('playing',data.video===true);displayMic(p.view,data.audio===true);if(data.audio||data.video)play(p.view);p.screenOn=data.screen===true;paintScreen(p.screenView,p.screenOn);return;
 }
 const pc=p.pc;
 enqueue(p,async()=>{
  if(data.type==='ice'){
   if(!pc.remoteDescription)p.ice.push(data.ice);else await pc.addIceCandidate(data.ice).catch(()=>{});
   return;
  }
  if(!['offer','answer'].includes(data.type))return;
  await pc.setRemoteDescription({type:data.type,sdp:data.sdp});
  for(const c of p.ice.splice(0))await pc.addIceCandidate(c).catch(()=>{});
  if(data.type==='offer'){
   for(const [i,tx] of pc.getTransceivers().entries()){
    const kind=i===2?'screen':tx.receiver.track.kind;p.senders[kind]=tx.sender;tx.direction='sendrecv';
    await tx.sender.replaceTrack(output[kind]);
   }
   await pc.setLocalDescription(await pc.createAnswer());
   send({type:'answer',to:p.id,sdp:pc.localDescription.sdp});
  }
 });
}
function end(note){
 const live=ws;ws=null;self=null;callToken=null;joining=false;generation++;
 clearInterval(passTimer);clearInterval(meetingClock);clearTimeout(joinTimer);
 if(live){try{live.close(1000);}catch{}}
 for(const id of [...peers.keys()])removePeer(id);
 for(const kind of kinds){output[kind]?.stop();output[kind]=null;busy[kind]=false;buttonState(kind);}
 if(preview)preview.v.srcObject=null;preview=null;pinnedId=null;tiles.replaceChildren();pinLayout();$('play').hidden=true;
 if(localScreen)localScreen.v.srcObject=null;localScreen=null;$('screens').replaceChildren();syncStage();
 if(inlineFull)setInlineFull(false);
 if(document.fullscreenElement===meeting)void document.exitFullscreen().catch(()=>{});
 $('call').hidden=true;meta.hidden=true;meeting.classList.remove('is-in-call');$('join').hidden=false;
 paintLobby();status(note);$('status').dataset.lobby='false';
 if(visible())void refresh(true);
}
async function join(){
 if(ws||!ready||joining||!visible()||!eligible())return;
 joining=true;paintLobby();status('Ansluter till videomötet…');const turn=++generation;
 callToken=Auth.getToken();
 try{
  const data=await api(activeMeeting?'/join':'/start','POST');
  if(generation!==turn)return;
  if(!/^[a-f0-9]{64}$/.test(data.ticket))throw Error('Mötet kunde inte verifieras.');
  if(!visible()||!eligible()){end('Mötet öppnades inte.');return;}
  const socket=new WebSocket(endpoint.replace(/^https:/,'wss:')+'/meeting/socket','nsk.'+data.ticket);ws=socket;
  joinTimer=setTimeout(()=>{if(ws===socket&&!self)end('Videomötet kunde inte nås. Försök igen.');},10000);
  socket.onmessage=e=>{if(ws!==socket)return;let p;try{p=JSON.parse(e.data);}catch{return;}onSignal(p);};
  socket.onclose=e=>{
   if(ws!==socket)return;
   const msg=e.code===4001?'Inloggningen till mötet gick ut.':e.code===4002?'Videomötet avslutades.':'Anslutningen stängdes. Gå med igen för att fortsätta.';
   end(msg);
  };
 }catch(e){if(generation===turn)end(e.message||'Videomötet kunde inte öppnas.');}
}
$('join').onclick=join;$('leave').onclick=()=>end('Du har lämnat videomötet.');
$('mic').onclick=()=>void toggle('audio');$('cam').onclick=()=>void toggle('video');$('share').onclick=()=>void toggle('screen');
$('play').onclick=()=>{$('play').hidden=true;for(const p of peers.values()){play(p.view);if(p.screenOn)play(p.screenView);}};
const suspend=()=>{if(ws||joining)end('Du har lämnat videomötet.');};
window.addEventListener('pagehide',suspend);
window.addEventListener('nsk:page-hide',suspend);
window.addEventListener('nsk:session-changed',()=>{if(!eligible()||(callToken&&Auth.getToken()!==callToken)){suspend();card.hidden=true;ready=false;}else void refresh(true,true);});
document.addEventListener('nsk:page-show',()=>void refresh(true,true));
document.addEventListener('visibilitychange',()=>{if(visible())void refresh(true);});
window.addEventListener('focus',()=>void refresh());
window.addEventListener('online',()=>void refresh(true,true));
(async()=>{
 try{await window.Auth?.init();}catch{return;}
 if(!eligible())return;
 await refresh(true,true);setInterval(()=>void refresh(),pollDelay);
})();
})();
