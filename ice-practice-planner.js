// Cost-free, device-local ice-practice planner. No external API or roster dependency.
(() => {
 const $=id=>document.getElementById(id);
 const key='nsk_ispass_local_v1';
 const ages={TKH:'TKH',U9:'U9',U10:'U10',U11:'U11',U12:'U12',U13:'U13–U16',Junior:'Junior/senior'};
 const focuses={pass:'Passningar',skate:'Skridskoåkning',puck:'Puckkontroll',shoot:'Skott',game:'Smålagsspel'};
 const library=window.NSKRinkExerciseLibrary||[];
 const routine=[
  {id:'balance',index:0,tag:'skate'},
  {id:'slalom',index:1,tag:'puck'},
  {id:'pass',index:2,tag:'pass'},
  {id:'shoot',index:3,tag:'shoot',min:9},
  {id:'game',index:4,tag:'game',phase:'finish'},
  {id:'relay',index:6,tag:'skate',phase:'warm'},
  {id:'retrieve',index:8,tag:'puck',min:9},
  {id:'move-pass',index:9,tag:'pass',min:10}
 ].filter(e=>library[e.index]).map(({index,...e})=>({...library[index],...e,source:'nsk'}));
 routine.push({id:'mini-goals',tag:'game',source:'academy',title:'Smålagsspel - små mål',
  category:'Smålagsspel',description:'Dela isen i små ytor och rotera ofta så att alla deltar.',equipment:'Puckar, västar, koner och småmål'});
 const phaseOrder=['warm','main','finish'];
 const integers=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
 function ageRank(age){return age==='TKH'?8:age==='Junior'?17:Number(age.slice(1));}
 function validate(input){
  if(!Object.hasOwn(ages,input.age))throw Error('Välj ålder.');
  if(!integers(input.players,4,40))throw Error('Ange 4–40 spelare.');
  if(!integers(input.minutes,20,120))throw Error('Ange 20–120 minuter på is.');
  if(!integers(input.stations,1,3)||input.stations*3>input.players)throw Error('Välj 1–3 stationer med minst tre spelare per station.');
  if(input.stations===3&&input.minutes<25)throw Error('Välj minst 25 minuter när du vill ha tre stationer.');
  if(!Object.hasOwn(focuses,input.focus))throw Error('Välj vad passet ska fokusera på.');
  return {age:input.age,minutes:input.minutes,players:input.players,stations:input.stations,focus:input.focus};
 }
 function eligible(age){return routine.filter(e=>!e.min||ageRank(age)>=e.min);}
 function recommend(input){
  const settings=validate(input);
  const {age,players,stations,minutes,focus}=settings;
  const pool=eligible(age);
  const byTag=(e)=>e.tag===focus?0:1;
  const mains=pool.filter(e=>!e.phase).sort((a,b)=>byTag(a)-byTag(b));
  const warmTime=Math.max(5,Math.round(minutes*.18));
  const gameTime=Math.max(5,Math.round(minutes*.2));
  const stationTime=minutes-warmTime-gameTime;
  const rotate=stations>1?1:0;
  const working=stationTime-(stations-1)*rotate;
  const rounds=Array.from({length:stations},(_,i)=>Math.floor(working/stations)+(i<working%stations?1:0));
  const groups=Array.from({length:stations},(_,i)=>Math.floor(players/stations)+(i<players%stations?1:0));
  const finishCandidates=pool.filter(e=>e.phase==='finish');
  const warm=pool.find(e=>e.phase==='warm');
  const finish=finishCandidates[0]||mains.find(e=>!mains.slice(0,stations).includes(e));
  return {settings,warmTime,gameTime,stationTime,rotate,rounds,groups,
   exercises:[warm,...mains.slice(0,stations),finish].map(e=>({...e}))};
 }
 const fields={age:{id:'iceAge',label:'Ålder'},players:{id:'icePlayers',label:'Spelare'},
  minutes:{id:'iceMinutes',label:'Istid'},stations:{id:'iceStations',label:'Stationer'},focus:{id:'iceFocus',label:'Fokus'}};
 function formatField(key,value){
  if(key==='age')return ages[value]||'Inte valt';
  if(key==='focus')return focuses[value]||'Inte valt';
  if(!Number.isFinite(value)||value<1)return 'Inget giltigt antal';
  return key==='minutes'?value+' min':String(value);
 }
 function changedFields(settings,form){
  return Object.keys(fields).filter(key=>settings[key]!==form[key]);
 }
 function interpretBrief(raw){
  const str=String(raw||'').normalize('NFC').trim().toLocaleLowerCase('sv-SE');
  if(!str||str.length>220)throw Error('Skriv en kort beskrivning, till exempel 45 minuter för 16 U9-spelare.');
  const found={},values={},warnings=[],spans=[];
  const stationWords={noll:0,en:1,ett:1,två:2,tre:3,fyra:4,fem:5,sex:6};
  const bounds={minutes:[20,120],players:[4,40],stations:[1,3]};
  function negative(index){
   const before=str.slice(0,index).split(/[.,;!?\n]/u).at(-1).trimEnd();
   return /(?:^|\s)(?:inte|ej|utan|inga|ingen)(?:\s+(?:fokus|på|fokus på|totalt))?$/u.test(before);
  }
  function collect(key,regex,read){
   for(const match of str.matchAll(regex)){
    if(negative(match.index))continue;
    const value=read(match);
    const candidates=found[key]||=[];
    candidates.push(value);
    spans.push([match.index,match.index+match[0].length]);
    if(bounds[key]){
     const before=str.slice(0,match.index);
     const alternative=key==='stations'?
      before.match(/(?<![\p{L}\d.,-])(\d+|noll|en|ett|två|tre|fyra|fem|sex)(?:\s+(?:eller|till)\s+|\s*[–—]\s*)$/u):
      before.match(/(?<![\p{L}\d.,-])(\d+)(?:\s+(?:eller|till)\s+|\s*[–—]\s*)$/u);
     if(alternative&&!negative(alternative.index)){
      candidates.push(stationWords[alternative[1]]??Number(alternative[1]));
      spans.push([alternative.index,match.index]);
     }
    }
   }
  }
  collect('minutes',/(?<![\p{L}\d.,-])(\d+)\s*(?:minuter|min)(?![\p{L}])/gu,m=>Number(m[1]));
  collect('age',/(?<![\p{L}\d])(?:u\s*(\d{1,2})|tkh|junior|senior)(?![\p{L}\d])/gu,m=>{
   if(!m[1])return m[0]==='tkh'?'TKH':'Junior';
   const age=Number(m[1]);return age<9||age>16?null:age>=13?'U13':'U'+age;
  });
  // An age between the player count and the word "spelare" is also read on its own.
  collect('players',/(?<![\p{L}\d.,-])(\d+)\s+(?:(?:u\s*\d{1,2}|tkh)[-– ]*)?spelare(?![\p{L}])/gu,m=>Number(m[1]));
  collect('stations',/(?<![\p{L}\d.,-])(\d+|noll|en|ett|två|tre|fyra|fem|sex)\s+station(?:er)?(?![\p{L}])/gu,m=>stationWords[m[1]]??Number(m[1]));
  for(const [focus,regex] of [
   ['pass',/(?<![\p{L}])passning(?:ar)?(?![\p{L}])/gu],['skate',/(?<![\p{L}])skridsko(?:åkning)?(?![\p{L}])/gu],
   ['puck',/(?<![\p{L}])puck(?:kontroll|föring)(?![\p{L}])/gu],['shoot',/(?<![\p{L}])(?:skott|avslut)(?![\p{L}])/gu],
   ['game',/(?<![\p{L}])smålagsspel(?![\p{L}])/gu]
  ])collect('focus',regex,()=>focus);
  for(const key of Object.keys(fields)){
   const unique=[...new Set(found[key]||[])];
   if(!unique.length)continue;
   if(unique.length>1){
    warnings.push(fields[key].label+': flera olika uppgifter. Välj ett värde i formuläret.');
   }else if(unique[0]===null){
    warnings.push('Ålder: välj TKH, U9–U16 eller junior/senior.');
   }else if(bounds[key]&&!integers(unique[0],...bounds[key])){
    warnings.push(fields[key].label+': ange '+bounds[key].join('–')+'.');
   }else values[key]=unique[0];
  }
  // Keep the words that had no matching field, so extra instructions never
  // disappear behind an otherwise successful interpretation.
  const unparsed=str.split('').map((ch,i)=>spans.some(([start,end])=>start<=i&&i<end)?' ':ch).join('')
   .replace(/(?<![\p{L}])(?:jag|vill|ha|ett|ispass|för|med|och|eller|på|fokus|totalt)(?![\p{L}])/gu,' ')
   .replace(/[\s.,;:!?–-]+/gu,' ').trim();
  return {values,warnings,unparsed};
 }
 function parseBrief(raw){
  const {values}=interpretBrief(raw);
  if(!Object.keys(values).length)throw Error('Jag kunde inte läsa några val. Använd fälten nedan.');
  return values;
 }
 function swapStations(plan,at,delta){
  const next=at+delta;
  if(at<1||at>plan.settings.stations||next<1||next>plan.settings.stations)return plan;
  const exercises=[...plan.exercises];
  [exercises[at],exercises[next]]=[exercises[next],exercises[at]];
  return {...plan,exercises};
 }
 function replaceExercise(plan,index,exercise){
  if(!Number.isInteger(index)||index<0||index>=plan.exercises.length||!exercise?.id)return plan;
  const exercises=[...plan.exercises];exercises[index]={...exercise};return {...plan,exercises};
 }
 window.NSKIcePractice=Object.freeze({recommend,parseBrief,interpretBrief,changedFields,swapStations,replaceExercise,eligible});
 const node=(tag,text,className)=>{const el=document.createElement(tag);el.textContent=text;if(className)el.className=className;return el;};
 function button(label,fn,disabled=false){
  const b=node('button',label,'nsk-action nsk-action--neutral');b.type='button';b.disabled=disabled;b.addEventListener('click',fn);return b;
 }
 function getLocalDrawings(){
  return new Promise((resolve,reject)=>{
   const open=indexedDB.open('nsk_exercise_files_v1',1);
   open.onupgradeneeded=()=>{if(!open.result.objectStoreNames.contains('files'))open.result.createObjectStore('files',{keyPath:'id'});};
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction('files','readonly'),req=tx.objectStore('files').getAll();
    tx.oncomplete=()=>{db.close();resolve(req.result.filter(e=>window.NSKRinkArchive?.canEdit(e)).map(e=>({
     id:'drawing-'+e.id,drawingId:e.id,source:'drawing',title:String(e.title||'Egen ritning').slice(0,100),category:'Egen ritning',description:String(e.description||'').slice(0,160)
    })));};
    tx.onabort=tx.onerror=()=>{db.close();reject(tx.error);};
   };
  });
 }
 function listSaved(){
  try{const parsed=JSON.parse(localStorage.getItem(key)||'[]');
   if(!Array.isArray(parsed))return [];
   return parsed.filter(e=>e&&typeof e.id==='string'&&typeof e.title==='string'&&e.plan?.settings&&Array.isArray(e.plan.exercises)).slice(0,30);
  }catch{return [];}
 }
 function boot(){
  const params=new URLSearchParams(location.search);
  if(params.get('visa')!=='ispass')return;
  $('exerciseArchiveMain').hidden=true;$('icePlannerPage').hidden=false;
  let plan=null,savedId=null,dirty=false,drawings=[],pending=null;
  const catalog=window.NSKDrillTemplates,template=catalog?.get(params.get('mall'));
  const selectedPanel=$('iceSelectedDrill'),selectedButton=$('iceUseSelectedDrill');
  let loadingCopy=Boolean(template&&params.has('ritning')),additionError='';
  const selectedInPlan=$('iceSelectedDrillInPlan'),selectedResult=$('iceSelectedDrillResult');
  function revealPlan(){
   $('iceResultHeading').focus({preventScroll:true});
   $('iceResult').scrollIntoView?.({block:'start'});
  }
  const message=text=>{$('iceStatus').textContent=text;};
  const saveStatus=text=>{$('iceSaveStatus').textContent=text;};
  const readForm=()=>({age:$('iceAge').value,players:Number($('icePlayers').value),minutes:Number($('iceMinutes').value),stations:Number($('iceStations').value),focus:$('iceFocus').value});
  function setForm(value){for(const [field,{id}] of Object.entries(fields))if(value[field]!==undefined)$(id).value=value[field];}
  function showMismatch(){
   const current=readForm(),changes=plan?changedFields(plan.settings,current):[];
   const warning=$('iceMismatch'),details=$('iceMismatchFields');
   warning.hidden=!changes.length;
   $('iceFormMismatch').hidden=!changes.length;
   $('iceSave').disabled=Boolean(changes.length);
   details.replaceChildren(...changes.map(key=>node('li',
    fields[key].label+': '+formatField(key,plan.settings[key])+' i förslaget, '+formatField(key,current[key])+' i formuläret.')));
   return changes.length>0;
  }
  function showBriefReport(result){
   const current=readForm(),read=[],unchanged=[];
   for(const key of Object.keys(fields)){
    if(Object.hasOwn(result.values,key))read.push(fields[key].label+': '+formatField(key,result.values[key]));
    else unchanged.push(fields[key].label+': '+formatField(key,current[key]));
   }
   const report=$('iceBriefReport'),items=$('iceBriefIssues');
   $('iceBriefReadout').textContent=read.length?'Inläst: '+read.join(' · '):'Inga val lästes in.';
   $('iceBriefKept').textContent=unchanged.length?'Oförändrat: '+unchanged.join(' · '):'';
   $('iceBriefKept').hidden=!unchanged.length;
   const warnings=[...result.warnings];
   if(result.unparsed)warnings.push('Tolkades inte: ”'+result.unparsed+'”.');
   items.replaceChildren(...warnings.map(value=>node('li',value)));
   items.hidden=!warnings.length;
   report.hidden=false;
  }
  function canDiscard(){return !dirty||confirm('Ersätta utkastet utan att spara ändringarna?');}
  const linkFor=exercise=>{
   const a=node('a',['drawing','template'].includes(exercise.source)?'Öppna i ritverktyget':'Visa i arkivet','nsk-action nsk-action--neutral');
   if(exercise.source==='drawing'&&window.NSKRinkArchive?.isId(exercise.drawingId))a.href='../ritverktyg/?ritning='+encodeURIComponent(exercise.drawingId);
   else if(exercise.source==='template'&&catalog?.get(exercise.templateId))a.href='../ritverktyg/?mall='+encodeURIComponent(exercise.templateId);
   else if(['nsk','academy'].includes(exercise.source))a.href='?sok='+encodeURIComponent(exercise.title);
   else return null;
   return a;
  };
  function insertSelected(current){
   if(!pending)return current;
   const {age,players}=current.settings;
   const eligibleSlots=template.phase==='finish'?[{index:current.exercises.length-1,count:players,label:'Avslut'}]:
    current.groups.map((count,i)=>({index:i+1,count,label:current.settings.stations===1?'Huvudövning':'Station '+(i+1)}));
   const fits=eligibleSlots.filter(slot=>catalog.matches(template,{age,players:slot.count}));
   const slot=fits.find(s=>current.exercises[s.index]?.id===pending.id)||fits[0];
   if(!slot)throw Error(template.title+' passar '+catalog.ageSpan(template)+' och '+template.min+'–'+template.max+' spelare '+(template.phase==='finish'?'i avslutet':'per station')+'. Ändra passets val eller föreslå ett nytt pass.');
   return {next:replaceExercise(current,slot.index,pending),label:slot.label};
  }
  function showSelected(){
   if(!template||!selectedPanel||!selectedButton)return;
   selectedPanel.hidden=false;
   $('iceSelectedDrillTitle').textContent=loadingCopy?'Öppnar sparad kopia…':pending?.title||'Kunde inte öppna övningen';
   $('iceSelectedDrillInfo').textContent=loadingCopy?'Hämtar ritningen från den här enheten.':pending?
    catalog.iceLabel(template.ice)+' · '+template.min+'–'+template.max+' spelare. Föreslå ett nytt pass eller öppna ett sparat nedan.':
    'Kopian finns inte sparad på den här enheten. Gå tillbaka till Övningsarkivet och öppna mallen igen.';
   if(!selectedInPlan)return;
   selectedInPlan.hidden=!pending||!plan;
   if(selectedInPlan.hidden)return;
   const alreadyAdded=plan.exercises.some(e=>e.id===pending.id);
   $('iceSelectedDrillInPlanTitle').textContent=pending.title;
   $('iceSelectedDrillAction').hidden=alreadyAdded;
   selectedResult.textContent=alreadyAdded?'Övningen finns i passet.':additionError;
  }
  function renderPlan(){
   if(!plan)return;
   $('iceResult').hidden=false;
   showMismatch();showSelected();
   const {settings,exercises,groups,rounds,warmTime,stationTime,gameTime,rotate}=plan;
   $('icePlanSummary').textContent=settings.minutes+' min · '+settings.players+' spelare · '+ages[settings.age];
   const missingFocus=!exercises.some(e=>e.tag===settings.focus);
   $('iceFocusHint').hidden=!missingFocus;
   $('iceFocusHint').textContent=missingFocus?'Ingen övning med valt fokus finns för åldern i förslaget. Du kan välja en egen ritning i listan.':'';
   $('iceRotation').textContent=settings.stations===1?'En station för hela gruppen.':
    'Dela i grupper: '+groups.join(' + ')+'. Kör '+rounds.join(' + ')+' min per grupp'+
    (rotate?' med 1 min för varje byte':'')+'. Alla grupper provar alla stationer.';
   const labels=['Uppvärmning',...Array.from({length:settings.stations},(_,i)=>settings.stations===1?'Huvudövning':'Station '+(i+1)),'Avslut'];
   const root=$('iceExercises');
   root.replaceChildren();
   exercises.forEach((exercise,index)=>{
    const main=index>0&&index<=settings.stations;
    const card=node('article','','ice-exercise');
    const heading=node('h3',labels[index]+' · '+(main?(settings.stations===1?stationTime+' min':rounds.join(' / ')+' min per grupp'):((index===0?warmTime:gameTime)+' min')));
    card.append(heading,node('p',exercise.title,'ice-exercise-title'));
    if(exercise.description)card.append(node('p',exercise.description,'ice-exercise-note'));
    if(catalog?.iceLabel(exercise.ice))card.append(node('p','Isyta: '+catalog.iceLabel(exercise.ice),'ice-exercise-note'));
    if(exercise.equipment)card.append(node('p','Material: '+exercise.equipment,'ice-exercise-note'));
    const controls=node('div','','ice-actions');
    const label=node('label','Byt övning');
    const select=document.createElement('select');
    select.setAttribute('aria-label','Byt övning för '+labels[index]);
    const choices=[...eligible(settings.age),...drawings];
    const pendingFits=pending&&catalog.matches(template,{age:settings.age,players:main?groups[index-1]:settings.players})&&
     ((template.phase==='main'&&main)||(template.phase==='finish'&&index===exercises.length-1));
    if(pendingFits){
     const existing=choices.findIndex(e=>e.id===pending.id);
     if(existing===-1)choices.push(pending);else choices[existing]=pending;
    }
    if(!choices.some(e=>e.id===exercise.id))choices.unshift(exercise);
    for(const choice of choices)select.add(new Option(choice.title+(choice.source==='drawing'?' · egen ritning':''),choice.id));
    select.value=exercise.id;
    select.onchange=()=>{
     const next=choices.find(e=>e.id===select.value);if(!next)return;
     plan=replaceExercise(plan,index,next);dirty=true;saveStatus('');renderPlan();root.children[index]?.querySelector('select')?.focus({preventScroll:true});
    };
    label.append(select);card.append(label);
    const link=linkFor(exercise);if(link)controls.append(link);
    if(main&&settings.stations>1){
     for(const [delta,text] of [[-1,'Flytta upp'],[1,'Flytta ned']]){
      const b=button(text,()=>{
       plan=swapStations(plan,index,delta);dirty=true;saveStatus('');renderPlan();
       root.children[index+delta]?.querySelector('select')?.focus({preventScroll:true});
      },index+delta<1||index+delta>settings.stations);
      b.setAttribute('aria-label',text+' '+labels[index].toLocaleLowerCase('sv-SE'));controls.append(b);
     }
    }
    card.append(controls);root.append(card);
   });
  }
  function renderSaved(){
   const root=$('iceSaved');root.replaceChildren();
   for(const item of listSaved()){
    const row=node('li','','ice-saved-row');row.append(node('strong',item.title));
    row.append(button('Öppna',()=>{
     if(!canDiscard())return;
     try{
      const baseline=recommend(item.plan.settings);
      const old=item.plan.exercises;
      if(old.length===baseline.exercises.length)baseline.exercises=baseline.exercises.map((entry,i)=>{
       const saved=old[i];return typeof saved?.id==='string'&&typeof saved?.title==='string'?saved:entry;
      });
      plan=baseline;savedId=item.id;dirty=false;additionError='';saveStatus('');
      setForm(plan.settings);$('iceTitle').value=item.title;
      renderPlan();message('Passet är öppnat.');
      if(template&&(pending||loadingCopy))revealPlan();
     }catch(error){message(error.message);}
    }),button('Ta bort',()=>{
     if(!confirm('Ta bort ”'+item.title+'” från den här enheten?'))return;
     try{localStorage.setItem(key,JSON.stringify(listSaved().filter(e=>e.id!==item.id)));if(savedId===item.id){savedId=null;dirty=Boolean(plan);}renderSaved();message('Passet togs bort.');}
     catch{message('Det gick inte att ta bort passet.');}
    }));root.append(row);
   }
   if(!root.children.length)root.append(node('li','Inga pass sparade på enheten.'));
  }
  $('iceTitle').addEventListener('input',()=>{if(plan){dirty=true;saveStatus('');}});
  $('iceBrief').addEventListener('input',()=>{$('iceBriefReport').hidden=true;});
  $('iceBriefRead').addEventListener('click',()=>{
   try{
    const result=interpretBrief($('iceBrief').value);
    setForm(result.values);showBriefReport(result);showMismatch();message('');
   }catch(error){$('iceBriefReport').hidden=true;message(error.message);}
  });
  for(const {id} of Object.values(fields)){
   $(id).addEventListener('input',()=>{saveStatus('');showMismatch();});
   $(id).addEventListener('change',showMismatch);
  }
  $('iceUsePlanSettings').addEventListener('click',()=>{
   if(!plan)return;
   setForm(plan.settings);showMismatch();
   $('iceSave').focus({preventScroll:true});
  });
  $('iceMakeUpdated').addEventListener('click',()=>$('iceForm').querySelector('button[type=submit]').click());
  $('iceForm').addEventListener('submit',event=>{
   event.preventDefault();
   try{
    if(loadingCopy)return;
    const proposal=recommend(readForm());if(!canDiscard())return;
    const added=pending?insertSelected(proposal):null;
    plan=added?.next||proposal;savedId=null;dirty=true;additionError='';saveStatus('');
    $('iceTitle').value='Ispass '+ages[plan.settings.age]+' · '+focuses[plan.settings.focus].toLocaleLowerCase('sv-SE');
    renderPlan();message(added?pending.title+' finns i '+added.label.toLocaleLowerCase('sv-SE')+'. Inget ispass har sparats.':'Utkast klart. Inget har sparats.');
    if(added)revealPlan();else $('iceResultHeading').focus({preventScroll:true});
   }catch(error){message(error.message);}
  });
  $('iceSave').addEventListener('click',()=>{
   if(!plan||showMismatch())return;
   const title=$('iceTitle').value.trim();if(!title){saveStatus('Ge ispasset ett namn.');$('iceTitle').focus();return;}
   try{
    const saved=listSaved();
    if(!savedId&&saved.length>=30){saveStatus('Du har 30 sparade pass. Ta bort ett innan du sparar fler.');return;}
    const id=savedId||crypto.randomUUID();
    localStorage.setItem(key,JSON.stringify([{id,title,plan},...saved.filter(e=>e.id!==id)]));
    savedId=id;dirty=false;renderSaved();saveStatus('Passet är sparat på den här enheten.');
   }catch{saveStatus('Passet kunde inte sparas på den här enheten.');}
  });
  $('iceBack').addEventListener('click',e=>{if(!canDiscard())e.preventDefault();});
  if(template){
   const filters=catalog.filters(params),back=catalog.query(filters);
   $('iceBack').href='./?'+back;
   const requested=filters.players||template.max;
   const suggested=template.phase==='main'&&requested>template.max&&requested>=2*template.min&&Math.ceil(requested/2)<=template.max;
   setForm({age:filters.age||'U9',players:requested>=4?requested:template.max,stations:suggested?2:1,focus:template.tag});
   selectedButton.addEventListener('click',()=>{
    try{
     if(!plan||!pending)return;
     if(showMismatch())throw Error('Använd det öppna passets val eller skapa ett nytt förslag först.');
     const added=insertSelected(plan);plan=added.next;dirty=true;additionError='';saveStatus('');
     renderPlan();selectedResult.textContent=pending.title+' finns i '+added.label.toLocaleLowerCase('sv-SE')+'. Spara när du är klar.';
     revealPlan();
    }catch(error){additionError=error.message;showSelected();}
   });
   if(loadingCopy){
    const reader=window.NSKRinkArchive;
    const id=params.get('ritning'),submit=$('iceForm').querySelector('button[type=submit]');
    submit.disabled=true;
    Promise.resolve().then(()=>reader?.get(id)).then(entry=>{
     if(reader?.canEdit(entry)&&entry.templateId===template.id)pending={...catalog.practiceEntry(template),
      id:'drawing-'+id,drawingId:id,source:'drawing',title:String(entry.title).slice(0,100),description:String(entry.description||'').slice(0,160)};
    }).catch(()=>{}).finally(()=>{loadingCopy=false;submit.disabled=false;showSelected();});
   }else pending=catalog.practiceEntry(template);
   showSelected();
  }
  const refreshDrawings=()=>getLocalDrawings().then(rows=>{drawings=rows;if(plan)renderPlan();}).catch(()=>{});
  renderSaved();void refreshDrawings();
  document.addEventListener('nsk:page-show',()=>{renderSaved();void refreshDrawings();});
 }
 document.addEventListener('DOMContentLoaded',boot);
})();
