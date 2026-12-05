// One chronological calendar, using the original cards and their event handlers.
(() => {
 function sortEntries(entries){
  return entries.slice().sort((a,b)=>Number(a.finished)-Number(b.finished)||(a.finished?b.date.localeCompare(a.date):a.date.localeCompare(b.date))||a.time.localeCompare(b.time)||a.kind.localeCompare(b.kind));
 }
 const dateLocale={timeZone:'Europe/Stockholm'};
 const dayLabel=new Intl.DateTimeFormat('sv-SE',{...dateLocale,weekday:'long'});
 const monthLabel=new Intl.DateTimeFormat('sv-SE',{...dateLocale,month:'short'});
 const fullLabel=new Intl.DateTimeFormat('sv-SE',{...dateLocale,dateStyle:'full'});
 function calendarDateParts(value){
  const key=String(value||'');
  if(!/^(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(key))return null;
  const iso=key.length===8?key.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):key;
  const date=new Date(iso+'T12:00:00Z');
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==iso)return null;
  const upper=value=>value.replace(/\.$/,'').toLocaleUpperCase('sv-SE');
  return {iso,weekday:upper(dayLabel.format(date).slice(0,3)),day:iso.slice(8),month:upper(monthLabel.format(date)),label:fullLabel.format(date)};
 }
 function renderDateTile(parent,parts){
  let tile=parent.querySelector(':scope > .nsk-calendar-date-tile');
  if(!parts){tile?.remove();parent.classList.remove('has-calendar-date-tile');return false;}
  if(!tile){
   tile=document.createElement('time');tile.className='nsk-calendar-date-tile';
   for(const name of ['weekday','day','month']){
    const child=document.createElement(name==='day'?'strong':'span');child.setAttribute('aria-hidden','true');tile.append(child);
   }
   parent.prepend(tile);parent.classList.add('has-calendar-date-tile');
  }
  if(tile.getAttribute('datetime')!==parts.iso){
   tile.dateTime=parts.iso;tile.setAttribute('aria-label',parts.label);
   for(const [i,name] of ['weekday','day','month'].entries())tile.children[i].textContent=parts[name];
  }
  return true;
 }
 function calendarActivityName(text,parts){
  if(!parts||!text.includes(parts.iso))return text.trim();
  // Only retire the old date/weekday prefix; keep place names and other details.
  return text.replace(/^\s*(?:måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag)\s*[•·]\s*/i,'')
   .replace(parts.iso,'').replace(/^(?:\s*[•·])+|(?:[•·]\s*)+$/g,'').trim();
 }
 // The quick action follows the same ordering and completion rules as the calendar.
 function nextActivity(entries){
  return sortEntries(entries).find(item=>!item.finished&&calendarDateParts(item.date))||null;
 }
 function poolFirstStart(values){
  const times=values.map(value=>{
   const match=String(value||'').trim().match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
   const time=match?match[1]+':'+match[2]:'';
   return time!=='00:00'?time:'';
  });
  const known=times.filter(Boolean).sort();
  if(!known.length)return '';
  return (known.length===times.length?'Första matchstart: ':'Tidigaste angivna start: ')+known[0];
 }
 function renderPoolFirstStart(summary,row){
  const starts=row.hasAttribute('data-pool-match-starts')
   ?row.dataset.poolMatchStarts.split('|')
   :[...row.querySelectorAll('.nsk-pool-match-time')].map(node=>node.textContent);
  const label=poolFirstStart(starts);
  if(!summary)return label;
  let time=summary.querySelector(':scope > .nsk-pool-first-start');
  if(!label){time?.remove();return '';}
  if(!time){
   time=document.createElement('span');time.className='nsk-pool-first-start';
   summary.append(time);
  }
  if(time.textContent!==label)time.textContent=label;
  return label;
 }
 function poolLocationParts(value,gatheringValue){
  const text=String(value||'').trim(),gathering=String(gatheringValue||'').trim();
  if(!gathering)return {hall:text,gathering:''};
  const separator=' • '+gathering;
  const hall=text===gathering?'':text.endsWith(separator)?text.slice(0,-separator.length).trim():text;
  return {hall,gathering};
 }
 function renderPoolLocation(summary){
  const hall=summary?.querySelector(':scope > .nsk-pool-hall');
  if(!hall)return '';
  const parts=poolLocationParts(hall.textContent,hall.dataset.gathering);
  let gathering=summary.querySelector(':scope > .nsk-pool-gathering');
  if(hall.textContent!==parts.hall)hall.textContent=parts.hall;
  if(!parts.gathering){gathering?.remove();return '';}
  if(!gathering){
   gathering=document.createElement('span');gathering.className='nsk-pool-gathering';
   hall.before(gathering);
  }
  if(gathering.textContent!==parts.gathering)gathering.textContent=parts.gathering;
  return parts.gathering;
 }
 function renderNextDetails(lines){
  const details=document.getElementById('calendarNextDetails');
  const signature=JSON.stringify(lines);
  if(details.dataset.lines===signature)return;
  details.dataset.lines=signature;
  details.replaceChildren(...lines.map(([kind,text])=>{
   const line=document.createElement('span');
   line.className='nsk-next-detail nsk-next-detail--'+kind;line.textContent=text;return line;
  }));
 }
 const nowDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'});
 const keyNumber=x=>Number.isSafeInteger(Number(x))&&Number(x)>0;
 const navigate=url=>(window.NSKNavigate||((href)=>location.assign(href)))(url);
 let nextEntries=[],quickLookup=null,nextLookupGen=0,quickOpening=false;
 const identity=()=>[window.Auth?.getToken?.(),window.Auth?.activeTeam?.()];
 const inScope=([token,team])=>Boolean(token&&team&&token===window.Auth?.getToken?.()&&team===window.Auth?.activeTeam?.());
 const saved=(key)=>{try{return sessionStorage.getItem(key);}catch{return null;}};
 function poolQuickChoice(snapshot,poolId,previousLag){
  const pool=snapshot?.pool,configs=snapshot?.configs,shifts=snapshot?.shifts;
  if(Number(pool?.id)!==poolId||pool.active===false||pool.removed||pool.removedPermanent||pool.deleting||!Array.isArray(configs)||!Array.isArray(shifts))return null;
  const teams=Number(pool.teams),limit=Number(pool.matches);
  if(!keyNumber(teams)||teams>16||!keyNumber(limit)||limit>64)return null;
  const lag=teams===1?1:keyNumber(previousLag)&&Number(previousLag)<=teams?Number(previousLag):null;
  if(!lag)return {mode:'team',poolId};
  const rows=configs.filter(c=>Number(c.lag_no)===lag&&keyNumber(c.match_no)&&Number(c.match_no)<=limit);
  const planned=pool.calendar_imported?rows.map(c=>Number(c.match_no)):[...Array(limit)].map((_,i)=>i+1);
  const unique=[...new Set(planned)].sort((a,b)=>a-b);
  for(const match of unique){
   const matched=rows.filter(c=>Number(c.match_no)===match);
   if(matched.length>1)return null;
   const byten=shifts.filter(r=>Number(r.lag_no)===lag&&Number(r.match_no)===match).sort((a,b)=>a.shift_no-b.shift_no);
   if(byten.length&&byten.every(r=>r.done===true))continue;
   const details={poolId,lag,match};
   if(byten.some(r=>r.done===true)&&byten.some(r=>r.done===false)&&String(pool.pool_date||'').slice(0,10)===nowDay.format(new Date()))
    return {...details,mode:'live'};
   const result=window.NSKCalendarMatchReadiness?.describe?.(pool,matched[0],byten,lag,match);
   return {...details,mode:result?.[0]==='ready'?'shifts':'lineup'};
  }
  return null;
 }
 function presentAction(text,href,fn=null){
  const action=document.getElementById('calendarNextAction');
  action.href=href;action.textContent=text;action.onclick=fn;
 }
 function showPool(row){
  const summary=row.querySelector('summary');if(!summary||!row.isConnected)return;
  row.open=true;summary.scrollIntoView?.({block:'start'});summary.focus({preventScroll:true});
 }
 function fallbackPool(row){presentAction('Visa poolspelet','#activityList',e=>{
  if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  e.preventDefault();showPool(row);
 });}
 const quickLabels={team:'Välj lag',lineup:'Gör laguppställning',shifts:'Visa bytesschema',live:'Fortsätt match'};
 const quickRoutes={team:'../lag/',lineup:'../laguppstallning/',shifts:'../bytesschema/',live:'../matchvy/'};
 function bindPoolAction(row,choice,scope){
  if(!choice)return fallbackPool(row);
  if(choice.mode==='lineup'&&window.Auth?.can?.('lineup:edit',scope[1])!==true)
   return fallbackPool(row);
  presentAction(quickLabels[choice.mode], '#activityList',async e=>{
   e.preventDefault();if(quickOpening||!row.isConnected||!inScope(scope))return;
   quickOpening=true;
   const label=document.getElementById('calendarQuickStatus');if(label)label.textContent='Kontrollerar matchläget…';
   try{
    const fresh=await window.DB.readCalendarMatchReadiness(choice.poolId);
    if(!row.isConnected||!inScope(scope))return;
    const lag=saved('nsk2_pool_id')===String(choice.poolId)?saved('nsk2_lag_nr'):null;
    const current=poolQuickChoice(fresh,choice.poolId,lag);
    if(!current||current.mode!==choice.mode||current.lag!==choice.lag||current.match!==choice.match){
     quickLookup=null;renderNext(nextEntries);
     if(label)label.textContent='Matchläget har ändrats. Välj kortets nya knapp.';return;
    }
    const {lag:team,match,poolId}=current;
    sessionStorage.setItem('nsk2_pool_id',String(poolId));
    if(team&&match){
     sessionStorage.setItem('nsk2_lag_nr',String(team));
     sessionStorage.setItem('nsk2_match_no',String(match));
     sessionStorage.setItem('nsk2_team_match_'+poolId+'_'+team,String(match));
     if(current.mode==='lineup')sessionStorage.setItem('nsk2_lineup_match_'+poolId+'_'+team,String(match));
    }
    if(label)label.textContent='';
    navigate(quickRoutes[current.mode]);
   }catch{
    if(inScope(scope)&&label) label.textContent='Matchläget kunde inte hämtas. Försök igen eller öppna poolspelet i kalendern.';
   }finally{quickOpening=false;}
  });
 }
 function renderNext(entries){
  nextEntries=entries;
  const card=document.getElementById('calendarNextActivity');if(!card)return;
  const live=window.NSKCalendarActiveMatch?.shown?.()||[];
  const item=nextActivity(entries);
  card.hidden=!item&&!live.length;if(card.hidden)return;
  const label=document.getElementById('calendarNextLabel');
  if(live.length){
   // Never silently pick one of two simultaneous teams.
   const selected=live.length===1?live[0]:live.find(m=>String(m.poolId)===saved('nsk2_pool_id')&&String(m.lag)===saved('nsk2_lag_nr')&&String(m.match)===saved('nsk2_match_no'));
   if(selected){
    if(label)label.textContent='Pågår nu';
    renderDateTile(card,calendarDateParts(nowDay.format(new Date())));
    document.getElementById('calendarNextTitle').textContent='Match '+selected.match+' · Lag '+selected.lag;
    renderNextDetails([['hall',selected.opponent||'Poolspel']]);
    document.getElementById('calendarActiveMatches')?.setAttribute('data-quickstart-single','true');
    presentAction('Fortsätt match','#calendarActiveMatches',async e=>{
     e.preventDefault();const result=await window.NSKCalendarActiveMatch.open(selected);
     const state=document.getElementById('calendarActiveMatchStatus'),status=document.getElementById('calendarQuickStatus');
     if(!result&&status)status.textContent=state?.textContent||'Matchläget har ändrats.';
    });
    return;
   }
  }
  document.getElementById('calendarActiveMatches')?.removeAttribute('data-quickstart-single');
  if(!item){card.hidden=true;return;}
  if(label)label.textContent='Nästa aktivitet';
  const {row,kind,date,time,poolStart,gathering}=item,training=kind==='training',parts=calendarDateParts(date);
  renderDateTile(card,parts);
  const hall=(row.querySelector('.nsk-pool-hall')?.textContent||'').trim();
  const group=(row.querySelector('.calendar-kind')?.textContent||'').trim();
  document.getElementById('calendarNextTitle').textContent=training?(group||'Träning'):'Poolspel';
  renderNextDetails([['gathering',gathering],['time',training?time:poolStart],['hall',hall]].filter(([,text])=>text));
  if(training){
   presentAction('Planera träning','../traningsgrupper/?'+new URLSearchParams({date:parts.iso,...(hall?{calendar_hall:hall}:{})}));
   return;
  }
  fallbackPool(row);
  const poolId=Number(row.dataset.readinessPool),scope=identity();
  if(!keyNumber(poolId)||row.dataset.poolFinished==='true'||!inScope(scope)||!window.DB?.readCalendarMatchReadiness)return;
  const previousLag=saved('nsk2_pool_id')===String(poolId)?saved('nsk2_lag_nr'):null;
  if(quickLookup?.row===row&&inScope(quickLookup.scope)){
   if(quickLookup.ready)bindPoolAction(row,poolQuickChoice(quickLookup.snapshot,poolId,previousLag),scope);
   return;
  }
  const gen=++nextLookupGen;
  quickLookup={row,scope,ready:false};
  void window.DB.readCalendarMatchReadiness(poolId).then(snapshot=>{
   if(gen!==nextLookupGen||!inScope(scope)||!row.isConnected)return;
   quickLookup={row,scope,snapshot,ready:true,checked:Date.now()};
   if(nextActivity(nextEntries)?.row===row)renderNext(nextEntries);
  }).catch(()=>{});
 }
 let observer;
 function render(now=new Date()){
  const root=document.getElementById('activityList');if(!root)return;
  observer?.disconnect();
  try{
   const entries=[...root.querySelectorAll('details.nsk-pool-row[data-date],details.nsk-pool-row[data-pool-date]')].map(row=>{
    const training=!!row.dataset.date;
    const name=row.querySelector('.nsk-pool-name');
    if(name&&!name.querySelector('.calendar-kind')){
      const label=document.createElement('span');label.className='calendar-kind';label.textContent=training?'Träning':'Poolspel';name.prepend(label);
    }
    if(training&&name){
      const label=name.querySelector('.calendar-kind');
      const group=/^(?:17\/18|18\/19|18)$/.test(row.dataset.trainingGroup||'')?row.dataset.trainingGroup:'';
      const text='Träning'+(group?' '+group:'');
      if(label&&label.textContent!==text)label.textContent=text;
    }
    const raw=training?decodeURIComponent(row.dataset.date):row.dataset.poolDate;
    const parts=calendarDateParts(raw),summary=row.querySelector('summary.nsk-pool-summary');
    if(summary&&name&&renderDateTile(summary,parts)){
      if(!name.querySelector('.nsk-calendar-event-title')){
        const textNodes=[...name.childNodes].filter(node=>node.nodeType===3);
        const title=document.createElement('span');title.className='nsk-calendar-event-title';
        title.textContent=calendarActivityName(textNodes.map(node=>node.textContent).join(''),parts)||(training?'Isträning':'Poolspel');
        textNodes.forEach(node=>node.remove());
        name.querySelector('.calendar-kind')?.after(title);
      }
    }
    const date=raw.replaceAll('-','');
    const time=(row.querySelector(training?'.nsk-training-time':'.nsk-pool-match-time')?.textContent||'').trim();
    const finished=training?window.NSKTrainingCards.finished(raw,time,now):row.dataset.poolFinished==='true';
    if(training)row.dataset.trainingFinished=String(finished);
    const poolStart=training?'':renderPoolFirstStart(summary,row);
    const gathering=training?'':renderPoolLocation(summary);
    return {row,date,time,poolStart,gathering,finished,kind:training?'training':'pool'};
   });
   const ordered=sortEntries(entries),up=ordered.filter(item=>!item.finished),past=ordered.filter(item=>item.finished);
   const today=nowDay.format(now).replaceAll('-','');
   renderNext(up.filter(item=>item.date>=today));
   const upTitle=document.getElementById('upcomingActivitiesTitle'),pastTitle=document.getElementById('pastActivitiesTitle');
   upTitle.textContent='Kommande ('+up.length+')';pastTitle.textContent='Avslutade ('+past.length+')';
   const toggle=document.getElementById('togglePastActivities');if(toggle){toggle.hidden=!past.length;const expanded=toggle.getAttribute('aria-expanded')==='true';toggle.textContent=expanded?'Dölj avslutade':'Visa avslutade';for(const item of past)item.row.hidden=!expanded;}for(const item of up)item.row.hidden=false;
   const actions=root.querySelector('.calendar-create-actions');
   if(actions.nextElementSibling!==pastTitle)root.insertBefore(actions,pastTitle);
   // Compare real DOM order before moving cards, preserving keyboard focus and open state.
   const current=[...root.children].filter(node=>node.matches('details.nsk-pool-row'));
   const correct=current.length===ordered.length&&current.every((row,i)=>row===ordered[i].row)&&up.every(item=>item.row.compareDocumentPosition(pastTitle)&Node.DOCUMENT_POSITION_FOLLOWING)&&past.every(item=>pastTitle.compareDocumentPosition(item.row)&Node.DOCUMENT_POSITION_FOLLOWING);
   if(!correct){for(const item of up)root.insertBefore(item.row,actions);for(const item of past)root.append(item.row);}
  }finally{observer?.observe(root,{subtree:true,childList:true,characterData:true});}
 }
 window.NSKCalendarList={sortEntries,nextActivity,calendarDateParts,calendarActivityName,poolFirstStart,poolLocationParts,poolQuickChoice,render};
 document.addEventListener('DOMContentLoaded',()=>{
  const root=document.getElementById('activityList');if(!root)return;
  document.getElementById('togglePastActivities')?.addEventListener('click',event=>{const button=event.currentTarget;button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));render();});
  observer=new MutationObserver(()=>render());render();
  window.addEventListener('nsk:saved-pools-rendered',()=>render());
  window.addEventListener('nsk:saved-trainings-rendered',()=>render());
  window.addEventListener('nsk:calendar-live-changed',()=>renderNext(nextEntries));
  const refreshQuick=()=>{if(!quickLookup?.ready||Date.now()-quickLookup.checked>20000){nextLookupGen++;quickLookup=null;renderNext(nextEntries);}};
  window.addEventListener('focus',refreshQuick);window.addEventListener('online',refreshQuick);
  window.addEventListener('nsk:session-changed',()=>{nextLookupGen++;quickLookup=null;const status=document.getElementById('calendarQuickStatus');if(status)status.textContent='';render();});
 });
})();
