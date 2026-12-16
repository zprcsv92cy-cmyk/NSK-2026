// A single shared navigation for every app view.
(() => {
  const entries = [
    ['startsida','Kalender'],['truppen','Truppen'],['traningsgrupper','Träningsplanering'],
    ['ovningsarkiv','Övningsarkiv'],['cupplanerare','Cupplanerare'],['ritverktyg','Ritverktyg'],
    ['skapapoolspel','Skapa poolspel'],['malvaktsstatistik','Statistik'],
    ['materialforvaltare','Materialförvaltare'],['mittkonto','Mitt konto']
  ];

  const menuSections=[
    ['Match och poolspel',[['cupplanerare','Cupplanerare','Hitta och planera cuper'],['skapapoolspel','Skapa poolspel','Lägg till ett nytt poolspel','pool:create'],['malvaktsstatistik','Statistik','Se matcher och målvaktsstatistik']]],
    ['Träning och övningar',[['traningsgrupper','Träningsplanering','Närvaro, grupper och tröjfärger'],['ovningsarkiv','Övningsarkiv','Hitta sparade övningar'],['ritverktyg','Ritverktyg','Rita övningar på rinken']]],
    ['Lag och material',[['startsida','Kalender','Se lagets aktiviteter'],['truppen','Truppen','Spelare, tränare och övriga'],['materialforvaltare','Materialförvaltare','Slipning och material']]],
    ['Konto och administration',[['mittkonto','Mitt konto','Byt lag och anpassa snabbknappar'],['anvandare','Användare','Hantera konton och behörigheter','users:manage']]]
  ];
  function menuHref(slug){return '../'+slug+'/'+(slug==='skapapoolspel'?'?new=1':'');}
  function mountMenuDirectory(){
   const grid=document.getElementById('menuDirectory');
   const session=window.Auth?.getSession?.();
   if(!grid||!session?.user)return;
   const permissions=session.permissions||[];
   const signature=JSON.stringify(permissions);
   if(grid.dataset.permissionSignature===signature)return;
   grid.dataset.permissionSignature=signature;
   grid.replaceChildren(...menuSections.map(([title,items],i)=>{
    const section=document.createElement('section');section.className='nsk-menu-group card';
    const heading=document.createElement('h2');heading.id='menuGroup'+i;heading.textContent=title;
    section.setAttribute('aria-labelledby',heading.id);
    const list=document.createElement('ul');
    for(const [slug,label,detail,permission] of items){
     if(permission&&!permissions.includes(permission))continue;
     const item=document.createElement('li'),link=document.createElement('a'),caption=document.createElement('span'),strong=document.createElement('strong'),sub=document.createElement('small'),chevron=document.createElement('span');
     link.href=menuHref(slug);strong.textContent=label;sub.textContent=detail;caption.append(strong,sub);chevron.textContent='›';chevron.setAttribute('aria-hidden','true');
     link.append(caption,chevron);item.append(link);list.append(item);
    }
    section.append(heading,list);return section;
   }));
  }

  // Account-scoped cache holds only presentation settings, never credentials.
  const menuDefaults=['startsida','truppen','traningsgrupper'];
  const menuLabels={startsida:'Kalender',truppen:'Truppen',traningsgrupper:'Planering',ovningsarkiv:'Övningsarkiv',ritverktyg:'Ritverktyg',malvaktsstatistik:'Statistik',materialforvaltare:'Material',mittkonto:'Mitt konto',anvandare:'Användare'};
  const menuIcons={startsida:'calendar',truppen:'shirt',traningsgrupper:'plan',ovningsarkiv:'case',ritverktyg:'sticks',malvaktsstatistik:'plan',materialforvaltare:'skate',mittkonto:'person',anvandare:'group'};
  const menuBase=()=>String(window.APP_CONFIG?.AUTH_URL||'').replace(/\/$/,'');
  const menuScope=()=>{const id=window.Auth?.getSession?.()?.user?.id;return id&&menuBase()?'nsk_menu_v1:'+JSON.stringify([menuBase(),id]):'';};
  function menuChoices(){const session=window.Auth?.getSession?.();return ['startsida','truppen','traningsgrupper','ovningsarkiv','ritverktyg','malvaktsstatistik','materialforvaltare','mittkonto',...(session?.permissions?.includes('users:manage')?['anvandare']:[])];}
  function normalizeMenu(value){const allowed=menuChoices(),out=[];for(const slug of [...(Array.isArray(value)?value:[]),...menuDefaults,...allowed])if(allowed.includes(slug)&&!out.includes(slug)&&out.length<3)out.push(slug);return out;}
  function cachedMenu(){try{const value=JSON.parse(localStorage.getItem(menuScope())||'null');if(value&&Number.isSafeInteger(value.revision)&&value.revision>=0)return {shortcuts:normalizeMenu(value.shortcuts),revision:value.revision};}catch{}return {shortcuts:[...menuDefaults],revision:0};}
  let menuState={shortcuts:[...menuDefaults],revision:0},loadedScope='',menuVerified=false,menuLoading=null,menuLastRead=0,currentPage='',menuSaving=false,menuDraft=null,menuDirty=false,menuConflict=false,menuNotice='';
  const menuCopy=()=>({shortcuts:[...menuState.shortcuts],revision:menuState.revision});
  function cacheMenu(value){menuState={shortcuts:normalizeMenu(value.shortcuts),revision:value.revision};try{localStorage.setItem(menuScope(),JSON.stringify(menuState));}catch{}}
  async function menuRequest(method,payload){
   if(window.APP_CONFIG?.TEST_LOCAL_MENU_PREFERENCES===true&&menuBase()==='https://nsk-app-isolated-preview.peter-hasselberg.workers.dev'){
    const saved=cachedMenu();
    if(method==='GET')return saved;
    if(saved.revision!==payload.revision){const error=Error('Menyn ändrades i en annan flik.');error.status=409;throw error;}
    return {shortcuts:normalizeMenu(payload.shortcuts),revision:saved.revision+1};
   }
   const response=await fetch(menuBase()+'/api/auth/navigation',{method,headers:{Authorization:'Bearer '+window.Auth.getToken(),...(payload?{'Content-Type':'application/json'}:{})},credentials:'omit',cache:'no-store',...(typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(12000)}:{}),...(payload?{body:JSON.stringify(payload)}:{})});
   const value=await response.json().catch(()=>({}));
   if(!response.ok){const error=Error(value.error||'Menyinställningarna kunde inte hämtas. Försök igen.');error.status=response.status;throw error;}
   if(!Array.isArray(value.shortcuts)||value.shortcuts.length!==3||!Number.isSafeInteger(value.revision)||value.revision<0)throw Error('Kontots meny kunde inte läsas.');
   return value;
  }
  const chatAllowed=()=>window.Auth?.getSession?.()?.memberships?.some(m=>m.team_id==='NSK Team 18')&&window.Auth.getSession()?.permissions?.includes('read');
  let chatUnread=null,chatPollBound=false,chatBusy=false;
  function paintChatUnread(){
   for(const link of document.querySelectorAll('a[href="../chatt/"]')){
    let badge=link.querySelector('.nsk-chat-badge');
    if(!badge){badge=document.createElement('span');badge.className='nsk-chat-badge';badge.setAttribute('aria-hidden','true');link.append(badge);}
    badge.hidden=!chatUnread;badge.textContent=chatUnread>=100?'99+':String(chatUnread||'');
    link.setAttribute('aria-label',chatUnread?'Lagchatt, '+(chatUnread>=100?'minst 100':chatUnread)+' olästa':'Lagchatt');
   }
  }
  function postChatIconBadge(badge,clear=false){
 const sw=navigator.serviceWorker;
 try{
  if(sw?.controller){sw.controller.postMessage({type:'nsk-chat-icon-badge',badge,clear});return;}
  if(clear)Promise.resolve(navigator.clearAppBadge?.()).catch(()=>{});
  else if(badge&&Number.isSafeInteger(badge.count))Promise.resolve(navigator.setAppBadge?.(badge.count)).catch(()=>{});
 }catch{}
}
  async function checkChatUnread(){
   if(chatBusy||document.hidden||window.NSKShellHost||!chatAllowed()||!window.Auth.getToken())return;
   const session=window.Auth.getSession(),token=window.Auth.getToken();
   const seenKey='nsk_chat_seen_v1:'+session.user.id;
   const seen=()=>{try{return Math.max(0,Number(localStorage.getItem(seenKey))||0);}catch{return 0;}};
   const version=seen();chatBusy=true;
   try{
    const response=await fetch(menuBase()+'/api/auth/team-chat?badge=1&floor='+version,{
     headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',
     ...(typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(8000)}:{})
    });
    if(window.Auth.getToken()!==token||seen()!==version)return;
    if(!response.ok){if([401,403,404].includes(response.status)){chatUnread=null;paintChatUnread();}return;}
    let data=await response.json();
    // Allow the frontend and auth worker to roll out or roll back independently.
    if(data?.ok===true&&!data.badge&&Array.isArray(data.messages)){
     const fallback=await fetch(menuBase()+'/api/auth/team-chat?unread_after='+version,{
      headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',
      ...(typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(8000)}:{})});
     if(!fallback.ok)return;
     data=await fallback.json();
    }
    const value=data?.badge?.account===session.user.id?data.badge.count:data?.unread;
    if(data?.ok!==true||!Number.isSafeInteger(value)||value<0)return;
    if(window.Auth.getToken()!==token||seen()!==version)return;
    const previous=chatUnread;chatUnread=value;paintChatUnread();if(data.badge?.account===session.user.id)postChatIconBadge(data.badge);
    if(previous!==null&&chatUnread>previous&&currentPage!=='chatt'){
     let toast=document.getElementById('nskChatToast');
     if(!toast){toast=document.createElement('div');toast.id='nskChatToast';toast.className='nsk-chat-toast';toast.setAttribute('role','status');document.body.append(toast);}
     const link=document.createElement('a');link.textContent='Nytt i lagchatten';link.href='../chatt/';
     toast.replaceChildren(link);toast.hidden=false;
     clearTimeout(toast.hideTimer);toast.hideTimer=setTimeout(()=>{toast.hidden=true;},6500);
    }
   }catch{/* Leave the existing count unchanged during a temporary outage. */}
   finally{chatBusy=false;}
  }
  function bindChatPoll(){
   if(chatPollBound||window.NSKShellHost||!chatAllowed())return;
   chatPollBound=true;void checkChatUnread();
   window.addEventListener('focus',checkChatUnread);window.addEventListener('nsk:chat-seen',()=>{
    chatUnread=0;paintChatUnread();const toast=document.getElementById('nskChatToast');if(toast)toast.hidden=true;
   });
   window.addEventListener('nsk:session-changed',()=>{chatUnread=null;paintChatUnread();});
   document.addEventListener('visibilitychange',checkChatUnread);setInterval(checkChatUnread,30000);
  }
  function paintMenu(){
   const old=document.querySelector('.arena-bottom');if(!old)return;
   const signature=JSON.stringify([normalizeMenu(menuState.shortcuts),menuChoices(),currentPage]);if(old.dataset.menuSignature===signature)return;
   const bottom=document.createElement('nav');bottom.className='arena-bottom';bottom.dataset.menuSignature=signature;bottom.setAttribute('aria-label','Huvudnavigation');
   const shortcuts=normalizeMenu(menuState.shortcuts);
   for(const slug of shortcuts){const link=document.createElement('a');link.href='../'+slug+'/';link.innerHTML='<span aria-hidden="true">'+svgIcon(menuIcons[slug])+'</span>';link.append(document.createTextNode(menuLabels[slug]));if(slug===currentPage){link.className='active';link.setAttribute('aria-current','page');}bottom.append(link);}
   const more=document.createElement('a');more.href=menuHref('mer');more.innerHTML='<span aria-hidden="true">•••</span>Mer';
   if(currentPage==='mer'){more.classList.add('active');more.setAttribute('aria-current','page');}
   bottom.append(more);old.replaceWith(bottom);paintChatUnread();
  }
  function mountMenuEditor(){
   if(!document.getElementById('accountDetails')||document.getElementById('menuPreferences'))return;
   const section=document.createElement('section');section.className='card menu-preferences';section.id='menuPreferences';
   section.innerHTML='<h2>Anpassa nedre menyn</h2><p class="small">Välj tre snabbval. Mer ligger alltid sist.</p><form id="menuPreferencesForm"><div id="menuPreferenceRows"></div><p class="small">Förhandsvisning</p><div id="menuPreferencePreview" class="menu-preference-preview" aria-label="Förhandsvisning av nedre menyn"></div><div class="menu-preference-actions"><button id="menuPreferencesSave" class="nsk-action nsk-action--save" type="submit">Spara</button><button id="menuPreferencesReset" type="button">Återställ standard</button><button id="menuPreferencesReload" type="button" hidden>Ladda om inställningar</button></div><p id="menuPreferencesStatus" role="status" aria-live="polite"></p></form>';
   document.getElementById('accountDetails').closest('section').after(section);
   const style=document.createElement('style');style.textContent='.menu-preferences{max-width:650px;margin:18px auto}.menu-preference-row{display:grid;grid-template-columns:minmax(0,1fr) 44px 44px;gap:8px;align-items:end;margin:12px 0}.menu-preference-row label{display:grid;gap:5px;font-size:.85rem;min-width:0}.menu-preference-row select{width:100%;min-width:0;box-sizing:border-box}.menu-preference-row button{width:44px;height:44px;margin:0;padding:0;font-size:22px}.menu-preference-preview{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid #3b5166;border-radius:10px;overflow:hidden;background:#0b1722}.menu-preference-preview>span{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:70px;text-align:center;font-size:10px;padding:6px 2px;overflow-wrap:anywhere}.menu-preference-preview svg{width:24px;height:24px}.menu-preference-preview>span:first-child{color:#ff3d5f}.menu-preference-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.menu-preference-actions button{min-height:44px;margin:0}.menu-preferences [hidden]{display:none!important}';document.head.append(style);
   menuDraft=[...menuState.shortcuts];
   section.querySelector('form').addEventListener('submit',event=>{event.preventDefault();void saveMenuDraft();});
   document.getElementById('menuPreferencesReset').addEventListener('click',()=>{if(menuSaving)return;menuDraft=[...menuDefaults];menuDirty=true;window.NSKShellHost?.dirty(window);menuNotice='Standardmenyn är vald. Tryck Spara för att använda den.';renderMenuEditor();});
   document.getElementById('menuPreferencesReload').addEventListener('click',()=>{menuDirty=false;menuConflict=false;menuNotice='';window.NSKShellHost?.clean(window);void syncMenu(true);});
   renderMenuEditor();
   if(location.hash==='#menuPreferences')requestAnimationFrame(()=>section.scrollIntoView({block:'start'}));
  }
  function renderMenuEditor(){
   const rows=document.getElementById('menuPreferenceRows');if(!rows)return;
   if(!menuDraft||!menuDirty)menuDraft=[...menuState.shortcuts];
   rows.replaceChildren();
   menuDraft.forEach((slug,index)=>{
    const row=document.createElement('div');row.className='menu-preference-row';const label=document.createElement('label');label.textContent='Plats '+(index+1);const select=document.createElement('select');select.setAttribute('aria-label','Snabbval på plats '+(index+1));select.disabled=menuSaving||!menuVerified;
    for(const choice of menuChoices()){const option=document.createElement('option');option.value=choice;option.textContent=menuLabels[choice];option.disabled=choice!==slug&&menuDraft.includes(choice);select.append(option);}select.value=slug;label.append(select);row.append(label);
    select.addEventListener('change',()=>{menuDraft[index]=select.value;menuDirty=true;window.NSKShellHost?.dirty(window);menuNotice='';renderMenuEditor();document.querySelectorAll('#menuPreferenceRows select')[index]?.focus();});
    for(const [delta,arrow] of [[-1,'↑'],[1,'↓']]){const button=document.createElement('button');button.type='button';button.textContent=arrow;button.setAttribute('aria-label','Flytta '+menuLabels[slug]+' '+(delta<0?'upp':'ned'));button.disabled=menuSaving||!menuVerified||index+delta<0||index+delta>2;button.addEventListener('click',()=>{[menuDraft[index],menuDraft[index+delta]]=[menuDraft[index+delta],menuDraft[index]];menuDirty=true;window.NSKShellHost?.dirty(window);menuNotice='';renderMenuEditor();document.querySelectorAll('#menuPreferenceRows select')[index+delta]?.focus();});row.append(button);}
    rows.append(row);
   });
   const preview=document.getElementById('menuPreferencePreview');preview.replaceChildren();for(const slug of [...menuDraft,'more']){const item=document.createElement('span');item.innerHTML=slug==='more'?'<span aria-hidden="true">•••</span>':svgIcon(menuIcons[slug]);const text=document.createElement('span');text.textContent=slug==='more'?'Mer':menuLabels[slug];item.append(text);preview.append(item);}
   document.getElementById('menuPreferencesSave').disabled=menuSaving||!menuVerified||!menuDirty;
   document.getElementById('menuPreferencesReset').disabled=menuSaving||!menuVerified;
   document.getElementById('menuPreferencesReload').hidden=menuVerified||!!menuLoading;
   document.getElementById('menuPreferencesReload').disabled=menuSaving;
   document.getElementById('menuPreferencesStatus').textContent=menuNotice||(!menuVerified?'Hämtar kontots meny…':'');
  }
  async function syncMenu(force=false){
   const scope=menuScope();if(!scope)return;
   if(menuLoading)return menuLoading;
   if(!force&&scope===loadedScope&&Date.now()-menuLastRead<60000)return;
   if(scope!==loadedScope){loadedScope=scope;menuState=cachedMenu();menuVerified=false;menuDirty=false;menuConflict=false;menuDraft=null;paintMenu();}
   const before=JSON.stringify(cachedMenu()),session=window.Auth.getToken();
   const run=(async()=>{try{
    const data=await menuRequest('GET');
    if(menuScope()!==scope||window.Auth.getToken()!==session)return;
    if(before!==JSON.stringify(cachedMenu())){menuState=cachedMenu();menuVerified=false;menuConflict=menuDirty;menuNotice='Menyn uppdaterades i en annan flik. Ladda om inställningarna.';return;}
    if(menuDirty&&data.revision!==menuState.revision){menuConflict=true;menuNotice='Menyn har ändrats på en annan enhet. Ladda om inställningarna.';}
    cacheMenu(data);menuVerified=!menuConflict;menuLastRead=Date.now();paintMenu();if(!menuDirty){menuDraft=[...menuState.shortcuts];menuNotice='';}
   }catch(error){if(menuScope()===scope){menuVerified=false;menuNotice=error.message;}}
   finally{menuLoading=null;if(menuScope()===scope)renderMenuEditor();}
   })();menuLoading=run;renderMenuEditor();return run;
  }
  async function saveMenuDraft(){
   if(menuSaving||!menuVerified||!menuDirty)return;
   const scope=menuScope(),session=window.Auth.getToken(),shortcuts=[...menuDraft],revision=menuState.revision;
   menuSaving=true;menuNotice='Sparar…';renderMenuEditor();
   try{const data=await menuRequest('PUT',{shortcuts,revision});if(menuScope()!==scope||window.Auth.getToken()!==session)return;cacheMenu(data);menuDirty=false;window.NSKShellHost?.clean(window);menuNotice=window.APP_CONFIG?.TEST_LOCAL_MENU_PREFERENCES===true?'Menyn är sparad på den här enheten i testappen.':'Menyn är sparad för ditt konto.';paintMenu();}
   catch(error){if(menuScope()===scope){menuNotice=error.message;if(error.status===409){menuVerified=false;menuConflict=true;}}}
   finally{menuSaving=false;if(menuScope()===scope)renderMenuEditor();}
  }
  window.NSKMenuPreferences={choices:menuChoices,normalize:normalizeMenu,cacheKey:menuScope,readCache:cachedMenu};
  window.addEventListener('storage',event=>{if(event.key!==menuScope()||!loadedScope)return;menuState=cachedMenu();paintMenu();if(menuDirty){menuVerified=false;menuConflict=true;menuNotice='Menyn har ändrats i en annan flik. Ladda om inställningarna.';}renderMenuEditor();});
  window.addEventListener('focus',()=>{if(loadedScope)void syncMenu();});

  const iconPaths={"shirt":"<path d=\"m8 3-5 3 2 5 3-1v11h8V10l3 1 2-5-5-3-2 2h-2z\"/>","mask":"<path d=\"M12 2c-5 0-8 4-8 9 0 6 4 11 8 11s8-5 8-11c0-5-3-9-8-9Z\"/><path d=\"M5 9h14M5 13h14M8 5v12m8-12v12M8 17h8m-4-8v12M9 4l3 3 3-3\"/>","calendar":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M7 2v6m10-6v6M3 11h18\"/>","image":"<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><circle cx=\"8\" cy=\"8\" r=\"1.5\"/><path d=\"m3 17 6-6 4 4 3-3 5 5\"/>","person":"<circle cx=\"12\" cy=\"7\" r=\"4\"/><path d=\"M4 21v-2a8 8 0 0 1 16 0v2Z\"/>","group":"<circle cx=\"9\" cy=\"7\" r=\"3\"/><path d=\"M2 21v-3a7 7 0 0 1 14 0v3M17 4a3 3 0 0 1 0 6m2 4a6 6 0 0 1 3 5v2\"/>","case":"<rect x=\"3\" y=\"7\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"M8 7V3h8v4M3 12h18m-12 0v4h6v-4\"/>","plan":"<rect x=\"5\" y=\"4\" width=\"14\" height=\"18\" rx=\"2\"/><rect x=\"9\" y=\"2\" width=\"6\" height=\"4\" rx=\"1\"/><path d=\"M9 11h6m-6 4h6m-6 4h4\"/>"};
  function svgIcon(name){return '<svg class="arena-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+iconPaths[name]+'</svg>';}
  iconPaths.skate='<path d="M5 3h5l1 7 7 3v4H4V9h1zM3 21h17l2-2M7 17v4m10-4v4M7 6h3m-3 3h4"/>';
  iconPaths.sticks='<path d="m4 3 11 17h5v-3h-3L7 3M20 3 9 20H4v-3h3L17 3"/>';
  let iconObserver;
  function decorateIcons(){
    const attach=(element,name,replace=false)=>{if(!element||element.dataset.arenaIcon)return;element.dataset.arenaIcon=name;if(replace)element.innerHTML=svgIcon(name);else element.insertAdjacentHTML('afterbegin',svgIcon(name));};
    for(const [id,name] of Object.entries({trainingGoalieCount:'mask',trainingShirtColorCount:'shirt',trainingCalendar:'calendar',trainingHall:'case'}))attach(document.getElementById(id)?.closest('label'),name);
    for(const [id,name] of Object.entries({trainingGroupButton:'shirt',trainingPrintButton:'plan',trainingImportRead:'image'}))attach(document.getElementById(id),name);
    attach(document.querySelector('.training-import>summary'),'image');
    for(const link of document.querySelectorAll('.mainmenu a')){const slug=link.getAttribute('href')?.split('/').filter(Boolean).at(-1);const name={startsida:'calendar',truppen:'shirt',traningsgrupper:'plan',materialforvaltare:'skate',mittkonto:'person',ritverktyg:'sticks',malvaktsstatistik:'plan',ovningsarkiv:'case',anvandare:'group',skapapoolspel:'calendar'}[slug];if(name)attach(link,name);}
    for(const name of document.querySelectorAll('#activityList .nsk-pool-name')){if(name.querySelector('.arena-activity-icon'))continue;const span=document.createElement('span');span.className='arena-activity-icon';span.setAttribute('aria-hidden','true');span.innerHTML=svgIcon(name.closest('[data-date]')?'calendar':'sticks');name.prepend(span);}

    for(const heading of document.querySelectorAll('.training-page h2')){
      const name={'Spelare':'person','Tränare':'group','Materialförvaltare':'case','Målvakter':'mask','Tröjfärger':'shirt'}[heading.textContent.trim()];
      if(name)attach(heading,name);
    }
    for(const button of document.querySelectorAll('.nsk-training-function')){
      attach(button.querySelector('span'),button.hasAttribute('data-training-colors')?'shirt':'plan',true);
    }
    for(const [slug,name] of Object.entries({startsida:'calendar',truppen:'shirt',traningsgrupper:'plan'}))attach(document.querySelector('.arena-bottom>a[href="../'+slug+'/"]>span'),name,true);
  }
  // The shell hosts editors in an iframe. Safari pans the outer viewport when
  // their keyboard opens, so checking only the outer activeElement is insufficient.
  const keyboardEditor='input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=date]):not([type=time]):not([type=month]):not([type=week]):not([type=datetime-local]):not([type=color]):not([type=range]):not([type=button]):not([type=submit]):not([type=reset]):not([readonly]),textarea:not([readonly]),[contenteditable]:not([contenteditable="false"])';
  function editingViewport(doc=document){
    try{
      const element=doc.activeElement;
      if(element?.matches(keyboardEditor))return true;
      if(element?.tagName==='IFRAME')return element.contentDocument?editingViewport(element.contentDocument):true;
    }catch{return true;}
    return false;
  }
  // Follow the visible viewport, including Safari's keyboard pan, rather than
  // the layout viewport which can remain full height behind the keyboard.
  function revealEditor(doc=document){
    try{
      const element=doc.activeElement;
      if(element?.tagName==='IFRAME'){if(element.contentDocument)revealEditor(element.contentDocument);return;}
      if(!element?.matches(keyboardEditor))return;
      const scroll=element.closest('.arena-scroll');if(!scroll)return;
      const field=element.getBoundingClientRect(),bounds=scroll.getBoundingClientRect();
      if(field.bottom>bounds.bottom-16)scroll.scrollTop+=field.bottom-bounds.bottom+16;
      else if(field.top<bounds.top+16)scroll.scrollTop+=field.top-bounds.top-16;
    }catch{}
  }
  let viewportBound=false;
  function bindMobileViewport(){
    if(viewportBound)return;viewportBound=true;
    // Embedded pages fill their iframe. Only the outer document owns keyboard
    // sizing; fixed inner bodies can be clipped a second time by iOS.
    if(window.NSKShellHost)return;
    const nativeForm=document.documentElement.dataset?.nskNativeForm==='true';
    let frame=0,lastChatDoc=null,previousKeyboard=false;
    const idleHeightByWidth=new Map();
    const sync=()=>{
      frame=0;
      const viewport=window.visualViewport;
      const unzoomed=!viewport||Math.abs(viewport.scale-1)<0.01;
      const shortTouchShell=(nativeForm||document.body?.classList.contains('nsk-shell'))&&window.matchMedia?.(
        '(orientation:landscape) and (max-width:960px) and (max-height:500px) and (hover:none) and (pointer:coarse)'
      ).matches;
      const mobile=window.innerWidth<=760||shortTouchShell,editing=editingViewport();
      // Inner iframe viewports do not report the outer keyboard dimensions.
      const chatFrame=document.querySelector?.('iframe.shell-view[data-active="true"][src*="/chatt/"]');
      const chatDoc=chatFrame?.contentDocument||(document.body?.classList.contains('team-chat-page')?document:null);
      const width=window.innerWidth,shown=viewport?.height??window.innerHeight;
      const lastIdle=idleHeightByWidth.get(width)??shown;
      const layoutResize=lastIdle-shown>120;
      const visibleResize=!!viewport&&window.innerHeight-shown>120;
      // A blur between fields (or while the keyboard retracts) must not
      // replace the full-height baseline with the shortened viewport.
      if(mobile&&unzoomed&&!editing&&(!previousKeyboard||(!layoutResize&&!visibleResize)))
        idleHeightByWidth.set(width,Math.min(shown,window.innerHeight));
      const keyboard=mobile&&unzoomed&&window.parent===window&&(editing||previousKeyboard)&&
        (visibleResize||layoutResize);
      previousKeyboard=keyboard;
      document.documentElement.classList.toggle('nsk-keyboard-open',keyboard);
      const compact=!!chatDoc&&keyboard;
      document.documentElement.classList.toggle('nsk-chat-keyboard',compact);
      if(lastChatDoc&&lastChatDoc!==chatDoc&&lastChatDoc!==document)lastChatDoc.documentElement.classList.remove('nsk-chat-keyboard');
      if(chatDoc&&chatDoc!==document)chatDoc.documentElement.classList.toggle('nsk-chat-keyboard',compact);
      lastChatDoc=chatDoc;
      // The native Users form lets the browser pan its fields. Do not lift
      // its fixed menu into the keyboard viewport; CSS hides it while typing.
      if(nativeForm)return;
      const values={'--nsk-app-height':Math.round(keyboard?shown:window.innerHeight)+'px',
        '--nsk-app-top':Math.round(keyboard?viewport?.offsetTop||0:0)+'px'};
      for(const [name,value] of Object.entries(values)){
        if(document.documentElement.style.getPropertyValue(name)!==value)document.documentElement.style.setProperty(name,value);
      }
      // Field switches can happen without a new keyboard resize (for example
      // Name to Email), including iOS modes with equal viewport heights.
      if(mobile&&editing&&unzoomed)revealEditor();
      if(mobile&&!editing&&!keyboard&&unzoomed&&window.scrollY!==0)window.scrollTo({top:0,left:0,behavior:'instant'});
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(sync);};
    for(const event of ['resize','orientationchange','pageshow','scroll','focus'])window.addEventListener(event,schedule,{passive:true});
    window.addEventListener('nsk:chat-viewport',schedule);
    window.visualViewport?.addEventListener('resize',schedule,{passive:true});
    window.visualViewport?.addEventListener('scroll',schedule,{passive:true});
    for(const event of ['focusin','focusout'])document.addEventListener(event,()=>{schedule();setTimeout(schedule,150);setTimeout(schedule,500);});
    sync();
  }
  function mountCodes(){
    if(window.NSKShellHost||document.getElementById('arenaCodes')||!window.Auth?.getSession?.()?.user)return;
    const brand=document.querySelector('.arena-brand');if(!brand)return;
    const button=document.createElement('button');button.id='arenaCodes';button.type='button';button.className='arena-codes-button';button.textContent='Koder';button.setAttribute('aria-haspopup','dialog');
    const dialog=document.createElement('dialog');dialog.className='arena-codes-dialog';dialog.setAttribute('aria-labelledby','arenaCodesTitle');
    const title=document.createElement('h2');title.id='arenaCodesTitle';title.textContent='Koder';
    const label=document.createElement('p');label.textContent='Förråd';
    const code=document.createElement('p');code.className='arena-codes-value';code.textContent='6584';
    const teamLabel=document.createElement('p');teamLabel.textContent='Förråd NSK Team 18';
    const teamCode=document.createElement('p');teamCode.className='arena-codes-value';teamCode.textContent='1881';
    const close=document.createElement('button');close.type='button';close.textContent='Stäng';close.addEventListener('click',()=>dialog.close());
    dialog.append(title,label,code,teamLabel,teamCode,close);button.addEventListener('click',()=>dialog.showModal());
    dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
    if(chatAllowed()){
      const actions=document.createElement('div');actions.className='arena-quick-actions no-print';
      const chat=document.createElement('a');chat.id='arenaChat';chat.className='arena-chat-button';chat.href='../chatt/';chat.textContent='Chatt';
      actions.append(button,chat);brand.append(actions);
    }else brand.append(button);
    document.body.append(dialog);
  }
  async function render() {
    const nav = document.querySelector('nav.mainmenu');
    if (!nav) return;
    const viewport=document.querySelector('meta[name="viewport"]');
    if(viewport&&!/viewport-fit\s*=/.test(viewport.content))viewport.content+=',viewport-fit=cover';
    const parts=location.pathname.split('/').filter(Boolean);
    if(parts.at(-1)==='index.html')parts.pop();
    const active=parts.at(-1)||'startsida';
    document.body.classList.add('nsk-arena');
    decorateIcons();
    if(!iconObserver){iconObserver=new MutationObserver(decorateIcons);iconObserver.observe(document.body,{childList:true,subtree:true});}
    if(!document.querySelector('.arena-brand')){
      const brand=document.createElement('header');brand.className='arena-brand';
      brand.innerHTML='<img src="../icon-192.png" alt="NSK:s klubbmärke" width="64" height="64"><div><strong>NSK <span class="arena-team">TEAM 18</span></strong><span class="arena-club">Nyköpings sportklubb</span></div>';
      document.body.prepend(brand);
    }
    nav.innerHTML = '';
    const visibleEntries=[...entries,['mer','Mer']];
    try { if(window.Auth){await window.Auth.init();if(window.Auth.getSession()?.permissions?.includes('users:manage'))visibleEntries.push(['anvandare','Användare']);} }catch{}
    mountCodes();
    for (const [slug,label] of visibleEntries) {
      const a = document.createElement('a');
      a.href = menuHref(slug);
      a.textContent = label;
      if (slug === active) { a.classList.add('active'); a.setAttribute('aria-current','page'); }
      nav.append(a);
    }
    document.querySelector('.arena-bottom')?.remove();
    const bottom=document.createElement('nav');bottom.className='arena-bottom';
    // Keep the mobile bar outside the scrolling content; avoid iOS fixed-footer drift.
    let scroll=document.querySelector('body > .arena-scroll');
    if(!scroll){
      scroll=document.createElement('div');scroll.className='arena-scroll';
      for(const child of [...document.body.children]){
        if(!['SCRIPT','STYLE','LINK','DIALOG'].includes(child.tagName)&&!child.classList.contains('arena-bottom'))scroll.append(child);
      }
      document.body.prepend(scroll);
    }
    document.body.append(bottom);currentPage=active;menuState=cachedMenu();paintMenu();mountMenuDirectory();mountMenuEditor();void syncMenu();bindMobileViewport();bindChatPoll();decorateIcons();

  }
  function select(active){currentPage=active;window.dispatchEvent(new Event('nsk:chat-viewport'));paintMenu();document.querySelectorAll('nav.mainmenu a,.arena-bottom a').forEach(link=>{const selected=link.getAttribute('href')==='../'+active+'/';link.classList.toggle('active',selected);if(selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});}
  window.NSKNavigation={select,refresh:render};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
