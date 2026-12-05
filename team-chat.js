(() => {
 const byId=id=>document.getElementById(id);
 document.addEventListener('DOMContentLoaded',async()=>{
  const form=byId('chatForm');if(!form)return;
  const text=byId('chatText'),send=byId('chatSend'),feed=byId('chatFeed'),messages=byId('chatMessages'),older=byId('chatOlder'),status=byId('chatStatus'),empty=byId('chatEmpty');
  const endpoint=String(window.APP_CONFIG?.AUTH_URL||'').replace(/\/$/,'')+'/api/auth/team-chat';
  let token,loaded=false,inFlight=false,sending=false,denied=false,attempt=null,unconfirmed=false,hasOlder=false,writeVersion=0;
  const preview=byId('chatAttachmentPreview'),localPhoto=byId('chatLocalPhoto');
  const more=byId('chatMore'),menu=byId('chatAttachmentMenu'),jump=byId('chatLatest');
  const notify=byId('chatNotifyToggle'),panel=byId('chatNotificationPanel');
  const openMenu=on=>{menu.hidden=!on;more.setAttribute('aria-expanded',String(on));};
  more.addEventListener('click',()=>openMenu(menu.hidden));
  notify.addEventListener('click',()=>{
    panel.hidden=!panel.hidden;notify.setAttribute('aria-expanded',String(!panel.hidden));
  });
  document.addEventListener('click',e=>{if(!menu.hidden&&!e.target.closest?.('.chat-composer-tools'))openMenu(false);});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!menu.hidden){e.preventDefault();openMenu(false);more.focus();}
  });
  function fitText(){
    text.style.height='auto';
    text.style.height=Math.max(44,Math.min(112,text.scrollHeight+2))+'px';
  }
  const timeZone='Europe/Stockholm';
  const dateKey=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
  const dateLabel=new Intl.DateTimeFormat('sv-SE',{timeZone,weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const clockLabel=new Intl.DateTimeFormat('sv-SE',{timeZone,hour:'2-digit',minute:'2-digit'});
  function initials(author){
    return String(author||'Lagmedlem').trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]||'').join('').toLocaleUpperCase('sv-SE')||'?';
  }
  const attachmentButtons=['chatPhoto','chatCamera','chatFile'];
  const objectURLs=new Set();
  let attachment=null,previewURL=null,preparing=false,selection=0;
  function resetAttachment(){
    selection++;preparing=false;attachment=null;if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null;}
    localPhoto.removeAttribute('src');localPhoto.hidden=true;preview.hidden=true;
  }
  async function asBase64(blob){
    const bytes=new Uint8Array(await blob.arrayBuffer());let output='';
    for(let i=0;i<bytes.length;i+=16000)output+=String.fromCharCode(...bytes.subarray(i,i+16000));
    return btoa(output);
  }
  async function resizedPhoto(file){
    if(file.size>20000000)throw Error('Bilden är för stor. Välj en mindre bild.');
    let image,url;
    try{
      if(typeof createImageBitmap==='function')try{image=await createImageBitmap(file);}catch{}
      if(!image){url=URL.createObjectURL(file);image=new Image();image.src=url;await image.decode();}
      const ratio=Math.min(1,1500/Math.max(image.width,image.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
      const ctx=canvas.getContext('2d',{alpha:false});
      if(!ctx)throw Error('Bilden kunde inte förberedas.');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
      for(const q of [.84,.70,.55]){
        const jpg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));
        if(jpg?.type==='image/jpeg'&&jpg.size<=1000000)return jpg;
      }
    }finally{image?.close?.();if(url)URL.revokeObjectURL(url);}
    throw Error('Bilden kunde inte förminskas.');
  }
  async function attach(file,kind){
    if(!file||!current())return;
    resetAttachment();const seq=selection;preparing=true;enable();
    status.textContent='Förbereder bilaga…';
    try{
      if(kind==='file'&&(file.size>1000000||!/[.](pdf|docx|xlsx|pptx)$/i.test(file.name)))
        throw Error('Välj en PDF-, Word-, Excel- eller PowerPoint-fil på högst 1 MB.');
      const blob=kind==='image'?await resizedPhoto(file):file;
      if(!blob.size)throw Error('Filen är tom.');
      const base64=await asBase64(blob);
      if(seq!==selection||!current())return;
      attachment={kind,name:kind==='image'?'Bild.jpg':file.name,base64};attempt=null;
      byId('chatAttachmentName').textContent=attachment.name;preview.hidden=false;
      if(kind==='image'){previewURL=URL.createObjectURL(blob);localPhoto.src=previewURL;localPhoto.hidden=false;}
      status.textContent='';
    }catch(error){if(seq===selection)status.textContent=error.message||'Bilagan kunde inte förberedas.';}
    finally{if(seq===selection){preparing=false;enable();}}
  }
  async function openAttachment(record,button){
    if(!current())return;
    button.disabled=true;
    try{
      const response=await fetch(endpoint+'?attachment='+record.id,{cache:'no-store',credentials:'omit',headers:{Authorization:'Bearer '+token}});
      if(!current()||!response.ok)throw Error('Bilagan kunde inte hämtas.');
      const blob=await response.blob();if(!current())return;
      const url=URL.createObjectURL(blob);objectURLs.add(url);
      if(record.attachment.kind==='image'){
        const img=document.createElement('img');img.className='chat-inline-image';img.alt='Bifogad bild';img.src=url;button.replaceWith(img);
      }else{
        const link=document.createElement('a');link.href=url;link.download=record.attachment.name;link.hidden=true;document.body.append(link);link.click();link.remove();
        setTimeout(()=>{URL.revokeObjectURL(url);objectURLs.delete(url);},20000);
      }
    }catch(error){status.textContent=error.message||'Bilagan kunde inte hämtas.';}
    finally{button.disabled=false;}
  }
  const records=new Map(), rendered=new Map();
  const current=()=>!!token&&window.Auth?.getToken()===token&&window.Auth?.activeTeam()==='NSK Team 18';
  const visible=()=>!document.hidden&&window.NSKShellActive!==false;
  function postChatIconBadge(badge,clear=false){
 const sw=navigator.serviceWorker;
 try{
  if(sw?.controller){sw.controller.postMessage({type:'nsk-chat-icon-badge',badge,clear});return;}
  if(clear)Promise.resolve(navigator.clearAppBadge?.()).catch(()=>{});
  else if(badge&&Number.isSafeInteger(badge.count))Promise.resolve(navigator.setAppBadge?.(badge.count)).catch(()=>{});
 }catch{}
}
  let confirmedSeen=0, syncSeenPending=false;
  function syncSeen(latest){
    if(syncSeenPending||latest<=confirmedSeen)return;
    syncSeenPending=true;
    void request('?badge=1',{seen:latest}).then(data=>{
      if(current()&&data.badge?.account===Auth.getSession()?.user?.id){confirmedSeen=latest;postChatIconBadge(data.badge);}
    }).catch(()=>{}).finally(()=>{syncSeenPending=false;});
  }
  function markSeen(){
    if(!visible()||!current())return;
    const ids=[...records.keys()];if(!ids.length)return;
    const key='nsk_chat_seen_v1:'+Auth.getSession()?.user?.id;
    const latest=Math.max(...ids);
    try{if(latest>Number(localStorage.getItem(key)||0))localStorage.setItem(key,String(latest));}catch{}
    syncSeen(latest);
    try{(window.NSKShellHost?window.parent:window).dispatchEvent(new Event('nsk:chat-seen'));}catch{}
  }
  function enable(){
    text.disabled=!loaded||denied;send.disabled=text.disabled||sending||preparing||(!text.value.trim()&&!attachment);older.disabled=inFlight||!loaded||denied;
    send.setAttribute('aria-busy',String(sending));
    for(const id of attachmentButtons)byId(id).disabled=text.disabled||sending||preparing;
    more.disabled=text.disabled||sending||preparing;
    if(more.disabled&&!menu.hidden)openMenu(false);
    byId('chatRemoveAttachment').disabled=sending;
  }
  function messageNode(record){
    if(rendered.has(record.id))return rendered.get(record.id);
    const li=document.createElement('li');li.className='chat-message'+(record.mine?' is-mine':'');
    const row=document.createElement('div'),avatar=document.createElement('span'),bubble=document.createElement('div');
    row.className='chat-row';avatar.className='chat-avatar';bubble.className='chat-bubble';
    avatar.setAttribute('aria-hidden','true');avatar.textContent=initials(record.author);
    if(!record.mine)row.append(avatar);
    const meta=document.createElement('div'),name=document.createElement('strong'),time=document.createElement('time'),body=document.createElement('p');
    meta.className='chat-meta';name.textContent=record.mine?'Du':record.author||'Lagmedlem';
    const stamp=new Date(record.sent_at);
    if(Number.isFinite(stamp.getTime())){
      time.dateTime=record.sent_at;time.textContent=clockLabel.format(stamp);
      time.setAttribute('aria-label',dateLabel.format(stamp)+', '+time.textContent);
      time.title=dateLabel.format(stamp);
    }
    body.textContent=record.text;meta.append(name,time);bubble.append(meta);if(record.text)bubble.append(body);
    if(record.attachment){
      const button=document.createElement('button');button.type='button';button.className='nsk-action nsk-action--neutral chat-download';
      button.textContent=record.attachment.kind==='image'?'Visa bild':'Hämta '+record.attachment.name;
      button.addEventListener('click',()=>void openAttachment(record,button));bubble.append(button);
    }
    row.append(bubble);li.append(row);
    rendered.set(record.id,li);return li;
  }
  const nearlyAtEnd=()=>feed.scrollHeight-feed.scrollTop-feed.clientHeight<35;
  let followLatest=true,newMessages=0;
  function showLatest(){jump.hidden=newMessages===0;jump.textContent=newMessages>1?newMessages+' nya meddelanden ↓':'Nytt meddelande ↓';}
  function follow(){
    followLatest=true;newMessages=0;showLatest();markSeen();
  }
  feed.addEventListener('scroll',()=>{
    followLatest=nearlyAtEnd();
    if(followLatest&&newMessages)follow();
  },{passive:true});
  jump.addEventListener('click',()=>{feed.scrollTop=feed.scrollHeight;follow();feed.focus({preventScroll:true});});
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>{if(visible()&&followLatest)feed.scrollTop=feed.scrollHeight;}).observe(feed);
  function paint(stick=false,preserve=false){
    const pinned=nearlyAtEnd(),oldHeight=feed.scrollHeight,oldTop=feed.scrollTop;
    const rows=[...records.values()].sort((a,b)=>a.id-b.id),nodes=rows.map(messageNode);
    let lastDay='';
    const today=dateKey.format(new Date());
    for(let i=0;i<rows.length;i++){
      const stamp=new Date(rows[i].sent_at),day=Number.isFinite(stamp.getTime())?dateKey.format(stamp):'';
      const label=day&&day!==lastDay?(day===today?'Idag':dateLabel.format(stamp)):'';
      if(label){if(nodes[i].dataset.dayStart!==label)nodes[i].dataset.dayStart=label;}
      else if(nodes[i].hasAttribute('data-day-start'))nodes[i].removeAttribute('data-day-start');
      lastDay=day;
    }
    const existing=[...messages.children];
    if(existing.length!==nodes.length||nodes.some((n,i)=>n!==existing[i])){
      // Keep other messages mounted while polling so scroll and accessibility are stable.
      const wanted=new Set(nodes);
      for(const node of existing)if(!wanted.has(node))node.remove();
      for(let i=0;i<nodes.length;i++)if(messages.children[i]!==nodes[i])messages.insertBefore(nodes[i],messages.children[i]||null);
      if(preserve)feed.scrollTop=oldTop+feed.scrollHeight-oldHeight;
      else if(stick||pinned){followLatest=true;feed.scrollTop=feed.scrollHeight;}
    }
    empty.hidden=rows.length>0;
    if(!rows.length)empty.textContent='Inga meddelanden ännu.';
    older.hidden=!hasOlder||denied;
  }
  function block(){
    denied=true;newMessages=0;showLatest();loaded=false;attempt=null;unconfirmed=false;records.clear();rendered.clear();messages.replaceChildren();text.value='';resetAttachment();for(const url of objectURLs)URL.revokeObjectURL(url);objectURLs.clear();
    empty.hidden=false;empty.textContent='Du har inte tillgång till chatten.';older.hidden=true;enable();
  }
  async function request(suffix='',payload=null){
    if(!current())throw Object.assign(Error('Logga in igen.'),{status:401});
    const response=await fetch(endpoint+suffix,{method:payload?'POST':'GET',cache:'no-store',credentials:'omit',
      headers:{Authorization:'Bearer '+token,...(payload?{'Content-Type':'application/json'}:{})},
      ...(payload?{body:JSON.stringify(payload)}:{}),
      ...(typeof globalThis.AbortSignal?.timeout==='function'?{signal:AbortSignal.timeout(10000)}:{})});
    if(!current())throw Object.assign(Error('Inloggningen ändrades.'),{status:401});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data.ok!==true)throw Object.assign(Error(data.error||'Chatten kunde inte nås.'),{status:response.status});
    return data;
  }
  function initPush(){
    const on=byId('chatEnablePush'),off=byId('chatDisablePush'),status=byId('chatPushStatus'),show=byId('chatNotifyText');
    const deviceKey='nsk_chat_push_endpoint_v1';
    if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window)){
      on.disabled=true;show.disabled=true;status.textContent='Notiser stöds inte här. På iPhone: lägg till NSK på hemskärmen och öppna appen därifrån.';return;
    }
    const root=new URL('../',location.href);
    const url=endpoint+'-push';
    const requestPush=async(method,body,query='')=>{
      if(!current())throw Error('Logga in för att hantera notiser.');
      const r=await fetch(url+query,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
        credentials:'omit',cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});
      const data=await r.json().catch(()=>({}));
      if(!current()||!r.ok||data.ok!==true)throw Error(data.error||'Notiserna kunde inte uppdateras.');
      return data;
    };
    const register=async()=>await navigator.serviceWorker.getRegistration(root.href)||await navigator.serviceWorker.register(new URL('sw.js',root),{scope:root.pathname});
    const save=async(subscription)=>{
      const outgoing=subscription.toJSON();
      await requestPush('POST',{endpoint:outgoing.endpoint,keys:outgoing.keys,show_text:show.checked});
      try{localStorage.setItem(deviceKey,subscription.endpoint);}catch{}
      off.hidden=false;on.hidden=true;status.textContent='Notiser är på för den här enheten.';
    };
    on.addEventListener('click',async()=>{
      on.disabled=true;status.textContent='Slår på notiser…';
      try{
        const permission=await Notification.requestPermission();
        if(permission!=='granted')throw Error('Notiser är inte tillåtna på enheten.');
        const data=await requestPush('GET');
        if(!data.public_key)throw Error('Pushnotiser är inte aktiverade ännu.');
        const key=Uint8Array.from(atob(data.public_key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
        await register();
        const registration=await navigator.serviceWorker.ready;
        const subscription=await registration.pushManager.getSubscription()||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
        await save(subscription);
      }catch(error){status.textContent=error.message||'Kunde inte slå på notiser.';}
      finally{on.disabled=false;}
    });
    off.addEventListener('click',async()=>{
      off.disabled=true;
      try{
        const reg=await navigator.serviceWorker.getRegistration(root.href),subscription=await reg?.pushManager.getSubscription();
        const saved=subscription?.endpoint||localStorage.getItem(deviceKey);
        if(saved)await requestPush('DELETE',{endpoint:saved});
        if(subscription)await subscription.unsubscribe();
        localStorage.removeItem(deviceKey);off.hidden=true;on.hidden=false;status.textContent='Notiser är avstängda här.';
      }catch(error){status.textContent=error.message||'Kunde inte stänga av notiser.';}
      finally{off.disabled=false;}
    });
    show.addEventListener('change',async()=>{
      if(off.hidden)return;
      const wanted=show.checked;show.disabled=true;
      try{
        const reg=await navigator.serviceWorker.getRegistration(root.href),subscription=await reg?.pushManager.getSubscription();
        if(!subscription)throw Error('Slå på notiser igen för att ändra förhandsvisning.');
        await save(subscription);
      }catch(error){show.checked=!wanted;status.textContent=error.message;}
      finally{show.disabled=false;}
    });
    void (async()=>{
      try{
        const reg=await navigator.serviceWorker.getRegistration(root.href),subscription=await reg?.pushManager.getSubscription();
        if(!subscription)return;
        const view=await requestPush('GET',null,'?endpoint='+encodeURIComponent(subscription.endpoint));
        if(view.subscribed){show.checked=view.show_text;off.hidden=false;on.hidden=true;status.textContent='Notiser är på för den här enheten.';}
      }catch{/* The user can retry with the visible button. */}
    })();
  }
  async function refresh(earlier=false){
    if(inFlight||denied||(loaded&&!visible()))return;
    if(!current()){block();return;}
    inFlight=true;enable();
    const version=writeVersion;
    try{
      const before=earlier?Math.min(...records.keys()):null;
      const data=await request(earlier?'?before='+before:'');
      if(!earlier&&version!==writeVersion)return;
      if(!Array.isArray(data.messages))throw Error('Chattsvaret gick inte att läsa.');
      if(earlier||!loaded||records.size<=50)hasOlder=data.has_older===true;
      const minLatest=data.messages[0]?.id;
      if(loaded&&!earlier&&!nearlyAtEnd()){
        const previous=Math.max(0,...records.keys());
        newMessages+=data.messages.filter(item=>!item.mine&&item.id>previous).length;showLatest();
      }
      if(!earlier){
        // Reconcile removal from the latest window without removing paged history.
        const returned=new Set(data.messages.map(m=>m.id));
        for(const key of records.keys())if((!data.has_older||key>=minLatest)&&!returned.has(key)){records.delete(key);rendered.delete(key);}
      }
      for(const item of data.messages)records.set(item.id,item);
      paint(!loaded,earlier);loaded=true;if(nearlyAtEnd())follow();if(!sending&&!unconfirmed)status.textContent='';
    }catch(error){
      if([401,403].includes(error.status)){block();status.textContent=error.message;}
      else if(!sending&&!unconfirmed)status.textContent='Kunde inte uppdatera chatten. Kontrollerar igen när den är öppen.';
    }finally{inFlight=false;enable();}
  }
  // Keep the keyboard in place when tapping Send; never refocus after a network delay.
  send.addEventListener('pointerdown',e=>{if(document.activeElement===text)e.preventDefault();});
  if(window.NSKShellHost)for(const event of ['focus','blur'])text.addEventListener(event,()=>{
    try{window.parent.dispatchEvent(new Event('nsk:chat-viewport'));}catch{}
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();const draft=text.value,body=draft.trim();
    if(sending||preparing||denied||!loaded||(!body&&!attachment)||!current())return;
    if(!attempt||attempt.text!==body||attempt.attachment!==attachment)attempt={text:body,attachment,client_id:crypto.randomUUID()};
    sending=true;writeVersion++;enable();status.textContent='Skickar…';
    try{
      const value=await request('',attempt);
      if(!value.message?.id)throw Error('Oklart svar från servern.');
      writeVersion++;records.set(value.message.id,value.message);paint(true);follow();
      if(text.value===draft){text.value='';fitText();}attempt=null;unconfirmed=false;resetAttachment();status.textContent='Skickat.';window.NSKShellHost?.clean?.(window);
    }catch(error){
      if([401,403].includes(error.status)){block();status.textContent=error.message;}
      else{unconfirmed=true;status.textContent=error.status===429?error.message:'Kunde inte bekräfta att det skickades. Du kan försöka igen.';}
    }finally{sending=false;enable();}
  });
  for(const [button,kind] of [['chatPhoto','image'],['chatCamera','image'],['chatFile','file']]){
    const picker=byId(button+'Input');byId(button).addEventListener('click',()=>{picker.click();openMenu(false);});
    picker.addEventListener('change',()=>{const file=picker.files[0];picker.value='';void attach(file,kind);});
  }
  byId('chatRemoveAttachment').addEventListener('click',()=>{resetAttachment();attempt=null;unconfirmed=false;status.textContent='';enable();});
  text.addEventListener('input',()=>{fitText();enable();});older.addEventListener('click',()=>void refresh(true));
  try{await Auth.init();token=Auth.getToken();}catch{}
  if(!current()){block();return;}
  initPush();
  const resume=()=>void refresh();
  window.addEventListener('focus',resume);window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);document.addEventListener('nsk:page-show',resume);
  setInterval(resume,8000);await refresh();
 });
})();
