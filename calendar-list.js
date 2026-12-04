// One chronological calendar, using the original cards and their event handlers.
(() => {
 function sortEntries(entries){
  return entries.slice().sort((a,b)=>Number(a.finished)-Number(b.finished)||(a.finished?b.date.localeCompare(a.date):a.date.localeCompare(b.date))||a.time.localeCompare(b.time)||a.kind.localeCompare(b.kind));
 }
 // The quick action follows the same ordering and completion rules as the calendar.
 function nextActivity(entries){
  return sortEntries(entries).find(item=>{
   if(item.finished||!/^\d{8}$/.test(item.date))return false;
   const iso=item.date.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
   const d=new Date(iso+'T12:00:00Z');
   return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===iso;
  })||null;
 }
 function renderNext(entries){
  const card=document.getElementById('calendarNextActivity');if(!card)return;
  const item=nextActivity(entries);
  card.hidden=!item;if(!item)return;
  const {row,kind,date,time}=item,training=kind==='training';
  const dateText=date.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  const hall=(row.querySelector('.nsk-pool-hall')?.textContent||'').trim();
  const group=(row.querySelector('.calendar-kind')?.textContent||'').trim();
  const title=training?(group||'Träning'):'Poolspel';
  const format=new Intl.DateTimeFormat('sv-SE',{weekday:'short',day:'numeric',month:'short',timeZone:'Europe/Stockholm'});
  document.getElementById('calendarNextTitle').textContent=title;
  document.getElementById('calendarNextDetails').textContent=[format.format(new Date(dateText+'T12:00:00Z')),time,hall].filter(Boolean).join(' · ');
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
    // Keep the date intact without preventing long event names from wrapping.
    if(name&&!name.querySelector('.calendar-date')){
      for(const node of [...name.childNodes]){
        if(node.nodeType!==3)continue;
        const match=node.textContent.match(/\b\d{4}-\d{2}-\d{2}\b/);if(!match)continue;
        const dateLabel=document.createElement('span');dateLabel.className='calendar-date';dateLabel.textContent=match[0];
        node.replaceWith(document.createTextNode(node.textContent.slice(0,match.index)),dateLabel,document.createTextNode(node.textContent.slice(match.index+match[0].length)));break;
      }
    }
    const raw=training?decodeURIComponent(row.dataset.date):row.dataset.poolDate;
    const date=raw.replaceAll('-','');
    const time=(row.querySelector(training?'.nsk-training-time':'.nsk-pool-match-time')?.textContent||'').trim();
    const finished=training?window.NSKTrainingCards.finished(raw,time,now):row.dataset.poolFinished==='true';
    if(training)row.dataset.trainingFinished=String(finished);
    return {row,date,time,finished,kind:training?'training':'pool'};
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
 window.NSKCalendarList={sortEntries,nextActivity,render};
 document.addEventListener('DOMContentLoaded',()=>{
  const root=document.getElementById('activityList');if(!root)return;
  document.getElementById('togglePastActivities')?.addEventListener('click',event=>{const button=event.currentTarget;button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));render();});
  observer=new MutationObserver(()=>render());render();
  window.addEventListener('nsk:saved-pools-rendered',()=>render());
  window.addEventListener('nsk:saved-trainings-rendered',()=>render());
 });
})();
