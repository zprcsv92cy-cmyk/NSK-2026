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
 function renderNext(entries){
  const card=document.getElementById('calendarNextActivity');if(!card)return;
  const item=nextActivity(entries);
  card.hidden=!item;if(!item)return;
  const {row,kind,date,time,poolStart,gathering}=item,training=kind==='training';
  const parts=calendarDateParts(date),dateText=parts.iso;
  renderDateTile(card,parts);
  const hall=(row.querySelector('.nsk-pool-hall')?.textContent||'').trim();
  const group=(row.querySelector('.calendar-kind')?.textContent||'').trim();
  const title=training?(group||'Träning'):'Poolspel';
  document.getElementById('calendarNextTitle').textContent=title;
  renderNextDetails([['gathering',gathering],['time',training?time:poolStart],['hall',hall]].filter(([,text])=>text));
  const action=document.getElementById('calendarNextAction');
  action.href=training?'../traningsgrupper/?date='+encodeURIComponent(dateText):'#activityList';
  action.textContent=training?'Planera träningen':'Visa poolspelet';
  action.onclick=training?null:event=>{
   if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   event.preventDefault();
   const summary=row.querySelector('summary');if(!summary||!row.isConnected)return;
   row.open=true;summary.scrollIntoView({block:'start'});summary.focus({preventScroll:true});
  };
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
   renderNext(up);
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
 window.NSKCalendarList={sortEntries,nextActivity,calendarDateParts,calendarActivityName,poolFirstStart,poolLocationParts,render};
 document.addEventListener('DOMContentLoaded',()=>{
  const root=document.getElementById('activityList');if(!root)return;
  document.getElementById('togglePastActivities')?.addEventListener('click',event=>{const button=event.currentTarget;button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));render();});
  observer=new MutationObserver(()=>render());render();
  window.addEventListener('nsk:saved-pools-rendered',()=>render());
  window.addEventListener('nsk:saved-trainings-rendered',()=>render());
 });
})();
