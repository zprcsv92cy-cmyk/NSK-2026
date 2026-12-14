// Shared attendance; uploaded screenshots and OCR text are never persisted.
(() => {
  const palette = [{name:'Röd',hex:'#b11226',text:'#fff'},{name:'Vit',hex:'#fff',text:'#17181b'},{name:'Svart',hex:'#17181b',text:'#fff'},{name:'Grön',hex:'#17834b',text:'#fff'},{name:'Gul',hex:'#facc15',text:'#17181b'},{name:'Blå',hex:'#1d4ed8',text:'#fff'}];
  const $ = id => document.getElementById(id);
  let players = [], coaches = [], equipment = [], leaders = [], team = '';
  let selectedEquipment = new Set();
  let selectedCoaches = new Set();
  let selected = new Set();
  let allocation = [];
  let goalies = [];
  let goalieCount = 0;
  let shirtColorCount = 3;
  let trainingHall = '';
  let calendarEvents=[],manualMode=false,pickerSignature='';
  function refreshTrainingChoices(now=new Date()){
    const picker=$('trainingCalendar');if(!picker||manualMode)return;
    const date=$('trainingDate').value,choices=SharedTraining.upcomingDates(calendarEvents,now);
    const signature=JSON.stringify([date,choices]);if(signature===pickerSignature)return;pickerSignature=signature;
    picker.replaceChildren();
    const selected=choices.some(choice=>choice.date===date);
    if(!selected){const option=document.createElement('option');option.value='';option.textContent=choices.length?'Välj kommande träning':'Inga kommande träningar';option.disabled=true;picker.append(option);}
    for(const choice of choices){const option=document.createElement('option');option.value=choice.date;option.textContent=choice.label;picker.append(option);}
    picker.value=selected?date:'';picker.disabled=!choices.length;
    // Keep the current editor and queued saves on their original date when it expires.
    // Historical sessions remain reachable from the calendar, but never enter this list.
    $('trainingDate').hidden=selected||!date;$('trainingDate').readOnly=true;
  }

  const normalized = value => String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('sv-SE').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
  // Preserve Swedish letters for exact text input and legacy role links.
  const exactImportName=value=>String(value||'').normalize('NFC').toLocaleLowerCase('sv-SE')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
  function equipmentCoach(person){
    if(person.coach_id!=null)return coaches.find(coach=>String(coach.id)===String(person.coach_id))||null;
    const name=exactImportName(person.full_name);
    if(!name)return null;
    const matches=coaches.filter(coach=>exactImportName(coach.full_name)===name);
    return matches.length===1?matches[0]:null;
  }
  let restoreGeneration=0;
  async function restore(){
    const generation=++restoreGeneration,date=$('trainingDate').value;
    if(!date)return false;
    try{
      const response=await SharedTraining.get(date);
      if(generation!==restoreGeneration||$('trainingDate').value!==date||!sameTrainingSession())return false;
      const data=response.session||{};
      const fetchedHall=data.hall?'':await SharedTraining.calendarHall(date).catch(()=> '');
      if(generation!==restoreGeneration||$('trainingDate').value!==date||!sameTrainingSession())return false;
      const snapshot=await SharedTraining.snapshotSession(data);
      if(generation!==restoreGeneration||$('trainingDate').value!==date||!sameTrainingSession())return false;
      const allowed=new Set(players.map(p=>String(p.id)));
      const allowedCoaches=new Set(coaches.map(p=>String(p.id)));
      const allowedEquipment=new Set(equipment.map(p=>String(p.id)));
      selectedEquipment=new Set((data.selectedCoaches||[]).filter(id=>String(id).startsWith('equipment:')).map(id=>String(id).slice(10)).filter(id=>allowedEquipment.has(id)));
      selected=new Set((data.selected||[]).map(String).filter(x=>allowed.has(x)));
      selectedCoaches=new Set((data.selectedCoaches||[]).map(String).filter(x=>allowedCoaches.has(x)));
      allocation=Array.isArray(data.allocation)?data.allocation:[];
      goalies=(data.goalies||[]).map(String).filter(id=>allowed.has(id)&&selected.has(id));
      goalieCount=Number(data.goalieCount)||0;
      trainingHall=['Lilla Hallen','Stora hallen'].includes(data.hall)?data.hall:'';
      const calendarHall=new URLSearchParams(location.search).get('calendar_hall');
      if(!response.session&&new URLSearchParams(location.search).get('date')===date&&['Lilla Hallen','Stora hallen'].includes(calendarHall))trainingHall=calendarHall;
      if(!trainingHall)trainingHall=fetchedHall;
      $('trainingHall').value=trainingHall;
      const savedColorCount=Number(data.shirtColorCount);
      shirtColorCount=Number.isInteger(savedColorCount)&&savedColorCount>=2&&savedColorCount<=palette.length?savedColorCount:3;
      $('trainingShirtColorCount').value=String(shirtColorCount);
      revision=Number(data.revision??response.revision)||0;
      confirmedTraining=snapshot;
      loadedDate=date;const colorsStatus=$('trainingColorStatus');if(colorsStatus)colorsStatus.textContent='';
      $('trainingGoalieCount').value=String(goalieCount);
      restoreLocalDraft(date,snapshot);
      return true;
    }catch(error){if(generation!==restoreGeneration||$('trainingDate').value!==date)return false;throw error;}
  }
  let confirmedTraining={selected:[],selectedCoaches:[],allocation:[],goalies:[],goalieCount:0,shirtColorCount:3,hall:''};
  let recoveryStatus=0;
  let revision=0;
  let saveQueue=Promise.resolve();
  let queuedTraining=null;
  let saveBlocked=false;
  let saveGeneration=0;
  let loadedDate='';
  let draftStore,trainingToken;
  let localDraft=false,recovering=false;
  const online=()=>navigator.onLine!==false;
  const sameTrainingSession=()=>!!team&&!!trainingToken&&Auth.activeTeam()===team&&Auth.getToken()===trainingToken;
  function setTrainingSaveMessage(text,state=''){
    const status=$('trainingStatus');status.textContent=text;status.dataset.state=state;
    const colors=$('trainingColorStatus');if(colors){colors.textContent=text;colors.dataset.state=state;}
  }
  function setDraftError(detail=''){
    setTrainingSaveMessage('Inte sparat. '+(localDraft?'Utkastet finns kvar i den här fliken.':'Dina val finns kvar i vyn men kan försvinna vid omladdning.')+(detail?' '+detail:''),'unsaved');
  }
  function restoreLocalDraft(date,current){
    const stored=draftStore?.get(date);localDraft=!!stored;
    if(!stored)return;
    if(window.NSKTrainingDraft.equal(stored.snapshot,current)){
      draftStore.remove(date);localDraft=false;setTrainingSaveMessage('Sparat i träningsplaneringen.','saved');return;
    }
    const serverRevision=revision;
    const allowedPlayers=new Set(players.map(p=>String(p.id)));
    const allowedStaff=new Set([...coaches.map(p=>String(p.id)),...equipment.map(p=>'equipment:'+p.id)]);
    const snapshot={...stored.snapshot,selected:stored.snapshot.selected.filter(id=>allowedPlayers.has(id)),
      selectedCoaches:stored.snapshot.selectedCoaches.filter(id=>allowedStaff.has(id)),
      goalies:stored.snapshot.goalies.filter(id=>allowedPlayers.has(id))};
    const present=new Set(snapshot.selected);
    snapshot.goalies=snapshot.goalies.filter(id=>present.has(id));
    snapshot.allocation=snapshot.allocation.map(group=>group.filter(id=>present.has(id)));
    confirmedTraining=stored.base;revision=stored.revision;
    applyTraining(snapshot);saveBlocked=true;recoveryStatus=stored.revision===serverRevision?0:409;
    setDraftError('Ditt utkast har lästs tillbaka.');showRecovery();
  }
  function persist(){
    if(!sameTrainingSession())return;
    const date=$('trainingDate').value;
    if(!date||date!==loadedDate){setTrainingSaveMessage('Vänta tills valt träningsdatum har lästs in.','reading');return;}
    preserveColorGroups();
    const snapshot=captureTraining(),base=structuredClone(queuedTraining||confirmedTraining);
    localDraft=!!draftStore?.put(date,revision,confirmedTraining,snapshot);
    if(saveBlocked||!online()){saveBlocked=true;setDraftError(!online()?'Ingen anslutning.':'');showRecovery();return;}
    queuedTraining=snapshot;
    const generation=++saveGeneration;
    setTrainingSaveMessage('Sparar träningen…','saving');
    saveQueue=saveQueue.then(async()=>{
      if(saveBlocked)return;
      if(!sameTrainingSession())return;
      if(!online())throw Error('Ingen anslutning.');
      const saved=await SharedTraining.save(date,{...snapshot,revision,base:{session:base}});
      if(!sameTrainingSession())return;
      revision=saved.revision;confirmedTraining=saved.session||snapshot;
      if(generation===saveGeneration&&!saveBlocked){draftStore?.remove(date);localDraft=false;}
      else if(window.NSKTrainingDraft?.equal(confirmedTraining,snapshot)){
        const newer=draftStore?.get(date);
        if(newer)localDraft=draftStore.put(date,revision,confirmedTraining,newer.snapshot);
      }
      if(generation===saveGeneration&&!saveBlocked&&loadedDate===date&&saved.session&&JSON.stringify(snapshot)!==JSON.stringify(saved.session))applyTraining(saved.session);
      if(generation===saveGeneration&&!saveBlocked)setTrainingSaveMessage('Sparat '+new Date().toLocaleTimeString('sv-SE',{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit'}),'saved');
      if(generation===saveGeneration&&!saveBlocked&&saved.session) $('trainingImportStatus')?.nskReconcileImportReceipt?.(saved.session,date);
      if(generation===saveGeneration&&!saveBlocked)window.NSKShellHost?.clean?.(window);
      return confirmedTraining;
    }).catch(error=>{if(sameTrainingSession()){saveBlocked=true;recoveryStatus=error.status||0;setDraftError(online()?'Sparningen kunde inte bekräftas.':'Ingen anslutning.');showRecovery();}}).finally(()=>{if(queuedTraining===snapshot)queuedTraining=null;});
    return saveQueue;
  }
  async function saveColors(){
    const button=$('trainingSaveColors'),status=$('trainingColorStatus'),date=loadedDate;
    button.disabled=true;
    try{
      let pending=persist();
      if(!pending){status.textContent=$('trainingStatus').textContent;return;}
      status.textContent='Sparar tröjfärger…';
      for(;;){await pending;if(pending===saveQueue)break;pending=saveQueue;}
      if(loadedDate!==date)return;
      status.textContent=saveBlocked?$('trainingStatus').textContent:'Tröjfärger sparade för '+date+'.';
    }finally{button.disabled=false;}
  }
  function captureTraining(){return {selected:[...selected],selectedCoaches:[...selectedCoaches,...[...selectedEquipment].map(id=>'equipment:'+id)],allocation:allocation.map(group=>[...group]),goalies:goalies.filter(Boolean),goalieCount,shirtColorCount,hall:trainingHall};}
  function applyTraining(data){
    selected=new Set(data.selected);selectedCoaches=new Set(data.selectedCoaches.filter(id=>!id.startsWith('equipment:')));selectedEquipment=new Set(data.selectedCoaches.filter(id=>id.startsWith('equipment:')).map(id=>id.slice(10)));
    allocation=data.allocation;goalies=data.goalies;goalieCount=data.goalieCount;shirtColorCount=data.shirtColorCount;trainingHall=data.hall;
    $('trainingGoalieCount').value=String(goalieCount);$('trainingShirtColorCount').value=String(shirtColorCount);$('trainingHall').value=trainingHall;
    renderRoster();renderCoaches();renderEquipment();renderGoalieSelectors();renderGroups();
  }
  function showRecovery(){
    let root=$('trainingSaveRecovery');if(!root){root=document.createElement('div');root.id='trainingSaveRecovery';root.className='training-actions';$('trainingStatus').after(root);}root.replaceChildren();root.hidden=false;
    for(const [mode,label] of [['retry','Försök spara igen'],['latest','Läs senaste träningen'],...(recoveryStatus===409?[['mine','Behåll mina ändringar']]:[])]){
      const button=document.createElement('button');button.type='button';button.textContent=label;root.append(button);
      button.onclick=async()=>{
        if(!sameTrainingSession()||recovering)return;
        if(!online()){setDraftError('Ingen anslutning. Försök igen när nätet är tillbaka.');return;}
        if(mode==='latest'&&!confirm('Läsa senaste träningen och ta bort ditt osparade utkast?'))return;
        if(mode==='mine'&&!confirm('Spara dina ändringar även om en annan ledare ändrat samma uppgifter? Övriga ändringar behålls.'))return;
        const date=loadedDate,controls=[...($('trainingPageContent')||$('trainingAttendance')).querySelectorAll('input,select,textarea,button')],disabled=controls.map(c=>c.disabled);

        recovering=true;controls.forEach(c=>c.disabled=true);
        setTrainingSaveMessage(mode==='latest'?'Läser senaste träningen…':'Kontrollerar sparningen…',mode==='latest'?'reading':'saving');
        try{
          await saveQueue;
          if(!sameTrainingSession()||date!==loadedDate)return;
          const latest=await SharedTraining.get(date);
          if(!sameTrainingSession()||date!==loadedDate)return;
          if(mode!=='latest'&&!latest.session&&revision>0)throw Object.assign(Error('Träningen har tagits bort. Utkastet är inte skickat.'),{status:409});
          const latestRevision=latest.session===null?0:Number(latest.session?.revision??latest.revision);
          if(!Number.isSafeInteger(latestRevision)||latestRevision<0)throw Error('Träningens sparversion kunde inte läsas.');
          const current=await SharedTraining.snapshotSession(latest.session);
          if(!sameTrainingSession()||date!==loadedDate)return;
          const wanted=captureTraining();
          if(mode!=='latest'&&!window.NSKTrainingDraft?.equal(current,wanted)){
            if(latestRevision!==revision&&mode!=='mine')throw Object.assign(Error('Träningen har ändrats av någon annan. Välj vilken version du vill behålla.'),{status:409});
            const draft=mode==='mine'?await SharedTraining.mergeDraft(confirmedTraining,wanted,current):wanted;
            if(!sameTrainingSession()||date!==loadedDate)return;
            setTrainingSaveMessage('Sparar träningen…','saving');
            const saved=await SharedTraining.save(date,{...draft,revision:latestRevision,base:{session:current}});
            if(!sameTrainingSession()||date!==loadedDate)return;
            confirmedTraining=saved.session||draft;revision=saved.revision;
          }else{confirmedTraining=current;revision=latestRevision;}
          applyTraining(confirmedTraining);
          draftStore?.remove(date);localDraft=false;
          $('trainingImportStatus')?.nskReconcileImportReceipt?.(confirmedTraining,date);
          saveBlocked=false;root.hidden=true;
          setTrainingSaveMessage(mode==='latest'?'Senaste träningen är inläst.':'Sparat i träningsplaneringen.',mode==='latest'?'reading':'saved');
          window.NSKShellHost?.clean?.(window);
        }catch(error){if(sameTrainingSession()){recoveryStatus=error.status||0;setDraftError(error.message);showRecovery();}}
        finally{recovering=false;controls.forEach((c,i)=>{if(c.isConnected)c.disabled=disabled[i];});}
      };
    }
  }
  function preserveColorGroups(){
    const seen=new Set(),keepers=new Set(goalies.filter(Boolean));
    allocation=Array.from({length:shirtColorCount},(_,i)=>(Array.isArray(allocation[i])?allocation[i]:[]).map(String).filter(id=>{if(!selected.has(id)||keepers.has(id)||seen.has(id))return false;seen.add(id);return true;}));
    for(const id of selected){if(keepers.has(id)||seen.has(id))continue;const smallest=allocation.reduce((best,group,i)=>group.length<allocation[best].length?i:best,0);allocation[smallest].push(id);seen.add(id);}
  }
  function balanceColorGroups(){
    preserveColorGroups();
    for(;;){
      const smallest=allocation.reduce((best,group,i)=>group.length<allocation[best].length?i:best,0);
      const largest=allocation.reduce((best,group,i)=>group.length>allocation[best].length?i:best,0);
      if(allocation[largest].length-allocation[smallest].length<=1)return;
      allocation[smallest].push(allocation[largest].pop());
    }
  }
  function renderRoster() {
    const root=$('trainingRoster');root.replaceChildren();
    for(const p of players){
      const label=document.createElement('label');
      const check=document.createElement('input');check.type='checkbox';check.checked=selected.has(String(p.id));
      check.addEventListener('change',()=>{
        if(check.checked)selected.add(String(p.id));else selected.delete(String(p.id));
        reconcileGoalieAttendance();
        preserveColorGroups();persist();renderCount();renderGoalieSelectors();renderGroups();
      });
      label.append(check,document.createTextNode(p.full_name));root.append(label);
    }
    renderCount();
  }
  function renderCoaches(){
    const root=$('trainingCoachRoster');root.replaceChildren();
    for(const coach of coaches){
      const label=document.createElement('label');
      const check=document.createElement('input');check.type='checkbox';
      check.checked=selectedCoaches.has(String(coach.id));
      check.addEventListener('change',()=>{
        if(check.checked)selectedCoaches.add(String(coach.id));else selectedCoaches.delete(String(coach.id));
        persist();renderCoachesSummary();
      });
      label.append(check,document.createTextNode(coach.full_name));root.append(label);
    }
    renderCoachesSummary();
  }
  function renderEquipment(){
    const root=$('trainingEquipmentRoster');root.replaceChildren();
    for(const person of equipment){
      const label=document.createElement('label');const check=document.createElement('input');check.type='checkbox';check.checked=selectedEquipment.has(String(person.id));
      check.addEventListener('change',()=>{if(check.checked)selectedEquipment.add(String(person.id));else selectedEquipment.delete(String(person.id));persist();renderEquipmentSummary();});
      label.append(check,document.createTextNode(person.full_name));root.append(label);
    }
    renderEquipmentSummary();
  }
  function renderEquipmentSummary(){
    const available=equipment;
    const names=available.filter(person=>selectedEquipment.has(String(person.id))).map(person=>person.full_name);
    $('trainingEquipmentCount').textContent=names.length+' av '+available.length+' valda';
    $('trainingEquipmentSummary').textContent=names.join(', ')||'Inga materialförvaltare markerade';renderPersonCount();
  }
  function renderCoachesSummary(){
    const names=coaches.filter(p=>selectedCoaches.has(String(p.id))).map(p=>p.full_name);
    $('trainingCoachCount').textContent=names.length+' av '+coaches.length+' valda';
    $('trainingCoachSummary').textContent=names.join(', ')||'Inga tränare markerade';renderPersonCount();
  }
  function renderGoalieSelectors(){
    const root=$('trainingGoalies');root.replaceChildren();
    const attendees=players.filter(p=>selected.has(String(p.id)));
    goalies=Array.from({length:goalieCount},(_,i)=>attendees.some(p=>String(p.id)===goalies[i])?goalies[i]:'');
    for(let index=0;index<goalieCount;index++){
      const label=document.createElement('label');label.textContent='Målvakt '+(index+1);
      const select=document.createElement('select');
      const empty=document.createElement('option');empty.value='';empty.textContent='Ej namngiven (valfritt)';select.append(empty);
      for(const player of attendees){
        const id=String(player.id);
        if(goalies.some((chosen,i)=>chosen===id&&i!==index))continue;
        const option=document.createElement('option');option.value=id;option.textContent=player.full_name;select.append(option);
      }
      select.value=goalies[index]||'';
      select.addEventListener('change',()=>{
        const next=select.value;
        if(next&&goalies.some((id,i)=>i!==index&&id===next))return;
        goalies[index]=next;
        goalies=Array.from({length:goalieCount},(_,i)=>goalies[i]||'');
        preserveColorGroups();persist();renderGoalieSelectors();renderGroups();
      });
      label.append(select);root.append(label);
    }
    const names=goalies.filter(Boolean).map(id=>attendees.find(p=>String(p.id)===id)?.full_name).filter(Boolean);
    const unnamed=goalieCount-names.length;
    if(unnamed)names.push(unnamed+(unnamed===1?' ej namngiven':' ej namngivna'));
    $('trainingGoalieSummary').textContent=names.join(', ')||'Inga målvakter valda';
    const summary=$('trainingGoalieCountSummary');
    if(summary){
      summary.hidden=false;
      summary.textContent=(goalieCount-unnamed)+' av '+goalieCount+' målvaktsplatser namngivna';
    }
  }
  function reconcileGoalieAttendance(){
    const removed=goalies.filter(id=>id&&!selected.has(id)).length;
    goalies=goalies.map(id=>selected.has(id)?id:'');
    goalieCount=Math.max(0,goalieCount-removed);
    if(removed)goalies=[...goalies.filter(Boolean),...goalies.filter(id=>!id)].slice(0,goalieCount);
    $('trainingGoalieCount').value=String(goalieCount);
  }
  function renderPersonCount(){
    const node=$('trainingPersonCount');if(!node)return;
    const staff=new Set([...selectedCoaches].map(id=>'coach:'+id));
    for(const person of equipment){if(selectedEquipment.has(String(person.id))){const coach=equipmentCoach(person);staff.add(coach?'coach:'+coach.id:'equipment:'+person.id);}}
    node.textContent=(selected.size+staff.size)+' personer totalt · '+selected.size+' spelare · '+staff.size+' tränare/materialförvaltare';
  }
  function renderCount(){$('trainingCount').textContent=selected.size+' av '+players.length+' valda';renderPersonCount();}
  function movePlayerToColor(playerId,targetIndex){
    const id=String(playerId);
    if(!selected.has(id)||goalies.includes(id)||targetIndex<0||targetIndex>=shirtColorCount)return;
    const current=allocation.findIndex(group=>Array.isArray(group)&&group.map(String).includes(id));
    if(current===targetIndex)return;
    allocation=Array.from({length:shirtColorCount},(_,i)=>Array.isArray(allocation[i])?[...allocation[i]].map(String).filter(x=>x!==id):[]);
    allocation[targetIndex].push(id);
    persist();renderGroups();
  }
  function movePlayerWithinColor(id,colorIndex,direction){
    if(!sameTrainingSession()||$('trainingDate').value!==loadedDate)return;
    const group=allocation[colorIndex];
    if(!Array.isArray(group))return;
    const visible=group.map(String).filter(key=>selected.has(key)&&!goalies.includes(key)&&players.some(p=>String(p.id)===key));
    const from=visible.indexOf(id), neighbor=visible[from+direction];
    if(from<0||!neighbor)return;
    const next=[...group], a=next.findIndex(key=>String(key)===id), b=next.findIndex(key=>String(key)===neighbor);
    [next[a],next[b]]=[next[b],next[a]];
    allocation=allocation.map((ids,i)=>i===colorIndex?next:ids);
    persist();renderGroups({id,direction});
  }
  function renderGroupCounts(groups){
    const summary=$('trainingGroupCounts');if(!summary)return;
    const entries=groups.some(group=>group.count>0)?groups:[];
    const signature=JSON.stringify(entries);
    if(summary.dataset.counts===signature)return;
    summary.dataset.counts=signature;
    if(!entries.length){
      summary.textContent='Inga utespelare valda.';
      return;
    }
    const label=document.createElement('span');label.className='training-group-count-label';label.textContent='Utespelare per tröjfärg';
    summary.replaceChildren(label,...entries.map(({name,count})=>{
      const chip=document.createElement('span');chip.className='training-group-count-chip';
      chip.textContent=name+' '+count;
      return chip;
    }));
  }
  function renderGroups(focusOrder){
    let nextFocus;
    const root=$('trainingGroups');root.replaceChildren();
    const available=new Map(players.map(p=>[String(p.id),p.full_name]));
    const assigned=new Set(allocation.flat().map(String));
    const groupCounts=[];
    for(const i of [...Array(shirtColorCount).keys(),-1]){
      const ids=i<0?players.filter(p=>selected.has(String(p.id))&&!goalies.includes(String(p.id))&&!assigned.has(String(p.id))).map(p=>String(p.id)):allocation[i];
      if(i<0&&!ids.length)continue;
      if(!Array.isArray(ids))continue;
      const section=document.createElement('section');section.className='training-group';
      section.dataset.colorIndex=String(i);
      const heading=document.createElement('h3');heading.textContent=i<0?'Utan tröjfärg':palette[i].name;heading.style.background=i<0?'#33485a':palette[i].hex;heading.style.color=i<0?'#fff':palette[i].text;
      const ul=document.createElement('ul');
      section.addEventListener('dragover',event=>{if(i>=0&&event.dataTransfer?.types.includes('text/plain'))event.preventDefault();});
      section.addEventListener('drop',event=>{
        event.preventDefault();
        const id=event.dataTransfer?.getData('text/plain');
        if(id&&i>=0)movePlayerToColor(id,i);
      });
      const visibleIds=ids.map(String).filter(key=>selected.has(key)&&!goalies.includes(key)&&available.has(key));
      for(const [position,key] of visibleIds.entries()){
        const li=document.createElement('li');li.className='training-player';li.draggable=true;
        li.addEventListener('dragstart',event=>{
          event.dataTransfer.setData('text/plain',key);
          event.dataTransfer.effectAllowed='move';
        });
        const name=document.createElement('span');name.textContent=available.get(key);
        const select=document.createElement('select');
        select.setAttribute('aria-label','Flytta '+available.get(key)+' till tröjfärg');
        if(i<0){const empty=document.createElement('option');empty.value='-1';empty.textContent='Välj tröjfärg';empty.disabled=true;select.append(empty);}
        for(let color=0;color<shirtColorCount;color++){
          const option=document.createElement('option');option.value=String(color);option.textContent=palette[color].name;
          select.append(option);
        }
        select.value=String(i);
        select.addEventListener('change',()=>movePlayerToColor(key,Number(select.value)));
        li.append(name,select);
        if(i>=0&&visibleIds.length>1){
          li.className+=' training-player--reorderable';
          const actions=document.createElement('span');actions.className='training-player-order no-print';
          const controls=new Map();
          for(const [direction,label,arrow] of [[-1,'upp','↑'],[1,'ner','↓']]){
            const button=document.createElement('button');button.type='button';button.textContent=arrow;
            button.setAttribute('aria-label','Flytta '+available.get(key)+' '+label+' inom '+palette[i].name.toLocaleLowerCase('sv-SE'));
            button.disabled=position+direction<0||position+direction>=visibleIds.length;
            button.addEventListener('click',()=>movePlayerWithinColor(key,i,direction));
            controls.set(direction,button);actions.append(button);
          }
          if(focusOrder?.id===key)nextFocus=[controls.get(focusOrder.direction),controls.get(-focusOrder.direction)].find(button=>button&&!button.disabled);
          li.append(actions);
        }
        ul.append(li);
      }
      if(i>=0||ul.children.length)groupCounts.push({name:heading.textContent,count:ul.children.length});
      section.append(heading,ul);root.append(section);
    }
    renderGroupCounts(groupCounts);
    nextFocus?.focus?.({preventScroll:true});
  }
  function distribute(){
    const previous=JSON.stringify(allocation);balanceColorGroups();
    if(previous===JSON.stringify(allocation)){$('trainingStatus').textContent='Utespelarna är redan så jämnt fördelade som möjligt.';return;}
    persist();renderGroups();
    $('trainingStatus').textContent='Utespelarna är jämnt fördelade över '+shirtColorCount+' tröjfärger.';
  }

  // Import is explicitly reviewed before any attendance state is changed.
  let importMatches=[];
  // SvenskaLag screenshots include invitations, headings, roles and comments.
  // Only use the 'Kommer' list under 'Anmälda' when those headings are detected.
  const normalizeImportLine = line => String(line||'')
    .replace(/^\s*\|\s*/, '')
    .replace(/^\s*(?:[•*✓✔☑-]|\d+[.)])\s*/, '')
    .replace(/\s*\|.*$/, '')
    .replace(/\s*[-–]\s*(ass\.?\s*tränare|huvudtränare|materialare|materialförvaltare|lagledare).*$/i, '')
    .replace(/\s*\((?:spelare|tränare|materialförvaltare|materialare|kommer)\)\s*$/i, '')
    .trim();
  function readAttendanceHeader(text){
    // OCR can read the three mobile tab labels on one line and their counts on the next.
    return String(text||'').match(/^[ \t]*kommer(?:[ \t]+kan[ \t]+ej[ \t]+kallade)?[ \t]*(?:\r?\n[ \t]*)?(\d+)[ \t]*\+[ \t]*(\d+)\b/im);
  }
  function attendanceSourceCount(passes){
    const counts=new Map();
    for(const pass of passes){
      // Never use counts from the invitation card above Anmälda.
      const lines=String(pass||'').split(/\r?\n/);
      const section=lines.findIndex(line=>/^anmalda(?: |$)/.test(normalized(line)));
      if(section<0)continue;
      // The first Kommer heading belongs to the tabs. Later headings in OCR
      // output must not replace its count when the first one was unreadable.
      const heading=lines.findIndex((line,i)=>i>section&&/^kommer(?: |$)/.test(normalized(line))&&
        !nonAttendingHeading.test(normalized(line)));
      if(heading<0)continue;
      const match=readAttendanceHeader(lines.slice(heading,heading+2).join('\n'));
      if(match){
        const players=Number(match[1]),staff=Number(match[2]);
        counts.set(players+':'+staff,{players,staff});
      }
    }
    return {count:counts.size===1?[...counts.values()][0]:null,conflict:counts.size>1};
  }
  function analyzeAttendanceInputs(pasted,detected,ocrCorrections){
    const passes=String(detected||'').split(/\n__OCR_PASS__\n/);
    const source=attendanceSourceCount([pasted,...passes]);
    const matches=new Map(),ambiguous=new Set(),unmatched=new Set(),nonAttending=new Set(),issues=[];
    for(const [text,manual] of [[pasted,true],...passes.map(pass=>[pass,false])]){
      for(const person of importCandidates(text,undefined,{manual,ocrCorrections,reviewUnknown:!source.conflict&&Boolean(source.count),
        onAmbiguous:(name,line,candidates)=>{ambiguous.add(name);issues.push({kind:'ambiguous',name,line,manual,candidates});},
        onUnmatched:(name,line,candidates)=>{unmatched.add(name);issues.push({kind:'unmatched',name,line,manual,candidates});},
        onNonAttending:(name,line)=>{nonAttending.add(name);issues.push({kind:'nonAttending',name,line,manual});}})){
        const key=person.kind+':'+person.id;
        if(!matches.has(key)||person.exact)matches.set(key,person);
      }
    }
    return {matches:[...matches.values()],ambiguous:[...ambiguous],unmatched:[...unmatched],
      nonAttending:[...nonAttending],issues,...source};
  }
  const nonAttendingHeading=/^(?:kommer inte|kommer ej|kan ej|kallade?|ej svarat)(?: |$)/;
  function inlineNonAttendingName(line){
    // Read explicit status before normalizeImportLine strips role/comment columns.
    // Do not infer a status from a longer comment such as "kan ej köra till träningen".
    const status=/^(?:kan ej|kan inte|kommer inte|kommer ej|nej|avbojt|ej svarat|kallade?)$/;
    const columns=String(line||'').replace(/^\s*\|\s*/, '').split(/\s*(?:[|;\t]|\s[-–—]\s)\s*/);
    const name=normalizeImportLine(columns[0]);
    if(normalized(name).split(' ').length>=2&&columns.slice(1).some(value=>{
      const label=value.trim().replace(/^\((.*)\)$/,'$1').split(/\s*(?:[:(]|[-–—]\s+)\s*/,1)[0];
      return status.test(normalized(label));
    }))return name;
    // OCR and plain pasting may omit the column separator.
    const trailing=normalized(name).match(/^(.+\S) (?:kan ej|kan inte|kommer inte|kommer ej|ej svarat|kallade?|avbojt)$/);
    return trailing&&trailing[1].split(' ').length>=2?trailing[1]:'';
  }
  function attendanceImportRoster(){
    const leaderRoster=typeof leaders==='undefined'?[]:leaders;
    const coachNames=new Set([...coaches,...equipment].map(p=>exactImportName(p.full_name)));
    return [
      ...players.map(p=>({...p,kind:'player'})),
      ...coaches.map(p=>({...p,kind:'coach',equipmentIds:equipment.filter(person=>String(equipmentCoach(person)?.id)===String(p.id)).map(person=>String(person.id))})),
      ...equipment.filter(p=>!equipmentCoach(p)).map(p=>({...p,kind:'equipment'})),
      ...leaderRoster.filter(p=>!coachNames.has(exactImportName(p.full_name))).map(p=>({...p,kind:'leader'}))
    ];
  }
  const importIdentity = person => person.kind+':'+person.id;
  function possibleOcrName(name){return /^\p{Lu}[\p{L}’'-]*(?:[ \t]+[\p{L}’'-]+){1,4}$/u.test(name);}
  function importCandidates(text, importRoster, {manual=false,ocrCorrections,reviewUnknown=false,onAmbiguous,onUnmatched,onNonAttending}={}){
    const roster=importRoster||attendanceImportRoster();
    const lines=String(text||'').split(/\n/).map(x=>x.trim()).filter(Boolean);
    const section=lines.findIndex(line=>/^anmalda(?:\s|$)/.test(normalized(line)));
    const status=section<0?-1:lines.findIndex((line,i)=>{
      const label=normalized(line);return i>section&&/^kommer(?: |$)/.test(label)&&!nonAttendingHeading.test(label);
    });
    const plainNames=manual&&lines.every(line=>!/(?:^| )(anmalda|anmalan|kommer|kan ej|kallade?|ej svarat)(?: |$)/.test(normalized(line)));
    if(!plainNames&&(section<0||status<0))return [];

    let start=status+1;
    // Mobile tab labels and counters may be on the same line or on separate lines.
    const isCount=line=>/^\d+(?: \d+){1,5}$/.test(line);
    if(isCount(normalized(lines[start])))start++;
    const tabEnd=(index,label)=>{
      const line=normalized(lines[index]);
      if(line===label&&isCount(normalized(lines[index+1])))return index+2;
      if(line.startsWith(label+' ')&&isCount(line.slice(label.length+1)))return index+1;
      return index;
    };
    const afterDeclined=tabEnd(start,'kan ej');
    const afterInvited=tabEnd(afterDeclined,'kallade');
    if(afterDeclined>start&&afterInvited>afterDeclined)start=afterInvited;
    if(/^namn(?: |$)/.test(normalized(lines[start])))start++;
    const relevant=lines.slice(start);
    const found=new Map();
    const skip=/^(kommer|kan ej|kallade|anmalda|anmalan|kalender|samling|svara senast|ej svarat)(?: |$)/;
    // Match each attendance entry against the active roster. Do not treat names
    // in comments, other response tabs, or invitations as confirmed attendees.
    for(const line of relevant){
      const name=normalizeImportLine(line),cleaned=normalized(name);
      if(!cleaned||cleaned.length<3){if(plainNames&&name)onUnmatched?.(name,line);continue;}
      if(nonAttendingHeading.test(cleaned))break;
      if(skip.test(cleaned)||!manual&&/^(?:inte|ev(?:entuellt)?) pa is$/.test(cleaned))continue;
      const declined=inlineNonAttendingName(line);
      if(declined){onNonAttending?.(declined,line);continue;}
      let matches=roster.map(person=>{
        const full=normalized(person.full_name);
        const parts=full.split(' ');
        if(parts.length<2)return null;
        // SvenskaLag abbreviates the first surname part; NSK may contain
        // compound surnames or a middle name (e.g. Oliver Johansson Zoumbios).
        const fullMatch=cleaned===full;
        // Accept a unique prefix of surname initials (J for JZ, B for BS),
        // but require manual review for every abbreviated name.
        // An abbreviated name must be manually reviewed, even if unique.
        const initials=parts.slice(1).map(part=>part[0]).join('');
        const words=cleaned.split(' ');
        // OCR may drop the space before the initials (for example, "LeaS").
        const suffix=words.length===2&&words[0]===parts[0]?words[1]:
          words.length===1&&cleaned.startsWith(parts[0])?cleaned.slice(parts[0].length):'';
        const shortMatch=Boolean(suffix)&&initials.startsWith(suffix);
        return fullMatch||shortMatch?{...person,exact:fullMatch}:null;
      }).filter(Boolean);
      // A pasted full name can disambiguate Å/A. OCR may have lost the
      // distinction, so an OCR match must be unique even after folding.
      if(manual){
        const exact=matches.filter(person=>person.exact&&exactImportName(person.full_name)===exactImportName(name));
        if(exact.length)matches=exact;
      }
      let uniqueIds=new Set(matches.map(importIdentity));
      const unknown=uniqueIds.size===0&&(plainNames||reviewUnknown&&possibleOcrName(name));
      const options=unknown?roster:matches;
      // Only a human choice on an eligible source row can resolve a non-match.
      // Status labels and the source totals are still checked independently.
      if((uniqueIds.size>1||unknown)&&ocrCorrections?.has(line)){
        const corrected=options.find(person=>importIdentity(person)===ocrCorrections.get(line));
        if(corrected){matches=[{...corrected,exact:false}];uniqueIds=new Set([importIdentity(corrected)]);}
      }
      if(uniqueIds.size===1){
        const person=matches[0],key=importIdentity(person);
        const previous=found.get(key);
        if(!previous||person.exact)found.set(key,person);
      }else if(uniqueIds.size>1)onAmbiguous?.(name,line,matches);
      else if(unknown)onUnmatched?.(name,line,options);
    }
    return [...found.values()];
  }
  function verifyAttendanceTab(tsv,width,height,readPixels,onVerified){
    // In the mobile layout Svenskalag underlines the active tab in green.
    // OCR text has all three tab names, regardless of which one is active.
    const rows=new Map();
    for(const line of String(tsv||'').split(/\r?\n/)){
      const [level,page,block,paragraph,row,,left,top,w,h,,text]=line.split('\t');
      if(level!=='5')continue;
      const key=[page,block,paragraph,row].join(':');
      if(!rows.has(key))rows.set(key,[]);
      rows.get(key).push({text:normalized(text),x:Number(left),y:Number(top),w:Number(w),h:Number(h)});
    }
    const candidates=[...rows.values()].filter(words=>words.map(word=>word.text).join(' ')==='kommer kan ej kallade');
    if(candidates.length!==1)return false;
    const [kommer,kan,ej,kallade]=candidates[0];
    const centers=[kommer.x+kommer.w/2,(kan.x+ej.x+ej.w)/2,kallade.x+kallade.w/2];
    if(centers.some((x,i)=>Math.abs(x-width*(2*i+1)/6)>width/12))return false;
    const bottom=Math.max(...candidates[0].map(word=>word.y+word.h));
    const labelHeight=Math.max(...candidates[0].map(word=>word.h));
    const start=bottom+Math.ceil(labelHeight/2);
    const end=Math.min(height,bottom+3*labelHeight);
    if(!Number.isInteger(start)||start<0||end<=start)return false;
    const pixels=readPixels(start,end-start);
    const third=Math.floor(width/3);
    let activeTab=-1,listTop=0;
    for(let row=0;row<end-start;row++){
      const green=[0,0,0];
      for(let x=0;x<3*third;x++){
        const i=4*(row*width+x);
        if(pixels[i+1]-pixels[i]>=26&&pixels[i+1]-pixels[i+2]>=16)green[Math.floor(x/third)]++;
      }
      const tabs=green.flatMap((count,index)=>count>=third*0.8?[index]:[]);
      if(tabs.length===0)continue;
      if(tabs.length!==1||green.some((count,index)=>index!==tabs[0]&&count>third*0.1))return false;
      if(activeTab!==-1&&activeTab!==tabs[0])return false;
      activeTab=tabs[0];
      listTop=start+row+1;
    }
    if(activeTab===0)onVerified?.(listTop);
    return activeTab===0;
  }
  async function verifyAttendanceImage(file,tsv,onVerified){
    const bitmap=await createImageBitmap(file);
    const canvas=document.createElement('canvas');
    try{
      canvas.width=bitmap.width;canvas.height=bitmap.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx)return false;
      ctx.drawImage(bitmap,0,0);
      return verifyAttendanceTab(tsv,canvas.width,canvas.height,(top,height)=>ctx.getImageData(0,top,canvas.width,height).data,onVerified);
    }finally{bitmap.close();canvas.width=0;canvas.height=0;}
  }
  function attendanceNameRegion(bitmap,top){
    const width=bitmap.width;
    const left=Math.round(width*0.135), right=Math.round(width*0.92);
    const canvas=document.createElement('canvas');
    canvas.width=right-left;
    canvas.height=bitmap.height-top;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(bitmap,left,top,canvas.width,canvas.height,0,0,canvas.width,canvas.height);
    // The white attendance rows end at a sustained gray footer. Thin gray
    // row separators must not truncate the list.
    const samples=[0,0.25,0.5,0.75,0.99].map(x=>Math.floor(x*canvas.width));
    const pixels=samples.map(x=>ctx.getImageData(x,0,1,canvas.height).data);
    const minimum=Math.ceil(width*0.025);
    let grayRows=0;
    for(let y=0;y<canvas.height;y++){
      const gray=pixels.every(column=>{
        const i=y*4,red=column[i],green=column[i+1],blue=column[i+2];
        return red>=218&&red<=244&&Math.max(red,green,blue)-Math.min(red,green,blue)<=4;
      });
      grayRows=gray?grayRows+1:0;
      if(grayRows<minimum)continue;
      const end=y-grayRows+1;
      if(end>0){
        canvas.height=end;
        ctx.drawImage(bitmap,left,top,canvas.width,end,0,0,canvas.width,end);
      }
      break;
    }
    return canvas;
  }
  function croppedAttendanceText(text){
    const labels=String(text||'').split(/\r?\n/).map(normalized);
    if(labels.some(line=>/^anmalan(?: |$)/.test(line)||nonAttendingHeading.test(line)||
      /^kommer .*\b(?:kan ej|kallade?)\b/.test(line)))return null;
    return 'Anmälda\nKommer\n'+text;
  }
  async function readImageText(images,setStatus,onCropped){
    return recognizeImages(images,importCandidates,setStatus,{verifyTab:true,onCropped});
  }
  async function recognizeImages(images,parse,setStatus,{verifyTab=false,onCropped}={}){
    const files=[...images].filter(f=>f.type.startsWith('image/')||(!f.type&&/\.(png|jpe?g|webp|heic|heif)$/i.test(f.name)));
    if(!files.length)return '';
    if(verifyTab&&files.length!==1)throw Error('Välj en skärmbild som visar hela Kommer-listan.');
    const texts=[];
    let cropped=false;
    const prepare=text=>cropped?croppedAttendanceText(text):text;
    if(!window.Tesseract?.createWorker)await window.SharedTraining?.loadImageOcr('5.1.1');
    if(window.Tesseract?.createWorker){
      // OCR runs locally in a Web Worker; do not send children's images to an OCR API.
      const worker=await window.Tesseract.createWorker('swe');
      try{
        // Automatic page segmentation separates names from the icons on each side.
        await worker.setParameters({tessedit_pageseg_mode:'3'});
        for(let i=0;i<files.length;i++){
          setStatus('Läser bild '+(i+1)+' av '+files.length+'…');
          let result=await worker.recognize(files[i],{}, {tsv:verifyTab});
          let text=result.data?.text||'',listTop=0;
          const rememberListTop=value=>{listTop=value;};
          if(verifyTab&&!await verifyAttendanceImage(files[i],result.data?.tsv,rememberListTop)){
            if(croppedAttendanceText(text)!==null){
              cropped=true;
            }else{
              // The automatic layout can put the right-hand tab in a separate
              // text block. Try reading physical rows without relaxing the
              // requirement to see the green underline under Kommer.
              const firstText=text;
              setStatus('Kontrollerar flikraden igen…');
              await worker.setParameters({tessedit_pageseg_mode:'6'});
              result=await worker.recognize(files[i],{}, {tsv:true});
              text=result.data?.text||'';
              if(!await verifyAttendanceImage(files[i],result.data?.tsv,rememberListTop))
                throw Error('Fliken Kommer kunde inte verifieras. Välj Kommer i Svenskalag och ta en ny bild.');
              if(attendanceSourceCount([firstText,text]).conflict)
                throw Error('Importen stoppades. Svenskalags antal kunde inte läsas entydigt. Ta en ny bild där hela Kommer-listan syns.');
            }
          }
          texts.push(text);
          if(prepare(text)===null)throw Error('Fliken Kommer kunde inte verifieras. Välj Kommer i Svenskalag och ta en ny bild.');
          // Retry with different in-memory image transformations until the
          // independently verified SvenskaLag player total is matched.
          let bitmap;
          try{
            bitmap=await createImageBitmap(files[i]);
            const {count}=attendanceSourceCount([text]);
            const initialPeople=parse(prepare(text)||'');
            const initialPlayers=initialPeople.filter(person=>person.kind==='player').length;
            if(listTop&&count&&(initialPlayers!==count.players||initialPeople.length-initialPlayers!==count.staff)){
              setStatus('Läser deltagarraderna i Kommer…');
              const region=attendanceNameRegion(bitmap,listTop);
              try{
                await worker.setParameters({tessedit_pageseg_mode:'6'});
                const focused=await worker.recognize(region);
                const focusedText='Anmälda\nKommer '+count.players+'+'+count.staff+'\n'+(focused.data?.text||'');
                const people=parse(focusedText);
                const playerCount=people.filter(person=>person.kind==='player').length;
                if(playerCount===count.players&&people.length-playerCount===count.staff){
                  texts.splice(0,texts.length,focusedText);
                  continue;
                }
              }finally{
                region.width=0;region.height=0;
                await worker.setParameters({tessedit_pageseg_mode:'3'});
              }
            }
            const variants=[
              {scale:2,contrast:false},
              {scale:3,contrast:true},
              {scale:2,contrast:true}
            ];
            const recognized=new Map();
            const collect=()=>{
              recognized.clear();
              for(const pass of texts){
                for(const person of parse(prepare(pass)||'')){
                  recognized.set(person.kind+':'+person.id,person);
                }
              }
            };
            collect();
            for(let attempt=0;attempt<variants.length;attempt++){
              const {count:target}=attendanceSourceCount(texts.map(prepare));
              const matchedPlayers=[...recognized.values()].filter(p=>p.kind==='player').length;
              const matchedStaff=[...recognized.values()].filter(p=>p.kind!=='player').length;
              if(target&&matchedPlayers===target.players&&matchedStaff===target.staff)break;
              const variant=variants[attempt];
              setStatus('Förbättrar bildtolkning '+(attempt+2)+' av '+(variants.length+1)+'…');
              const canvas=document.createElement('canvas');
              canvas.width=Math.round(bitmap.width*variant.scale);
              canvas.height=Math.round(bitmap.height*variant.scale);
              const ctx=canvas.getContext('2d');
              if(!ctx)break;
              ctx.imageSmoothingEnabled=true;
              ctx.imageSmoothingQuality='high';
              ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
              if(variant.contrast){
                const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
                for(let j=0;j<pixels.data.length;j+=4){
                  for(let c=0;c<3;c++)pixels.data[j+c]=Math.max(0,Math.min(255,(pixels.data[j+c]-128)*1.65+128));
                }
                ctx.putImageData(pixels,0,0);
              }
              try{
                const enlarged=await worker.recognize(canvas);
                texts.push(enlarged.data?.text||'');
                collect();
              }finally{canvas.width=0;canvas.height=0;}
            }
          }catch(error){console.warn('Extra OCR pass unavailable',error);}
          finally{bitmap?.close();}
        }
      }finally{await worker.terminate();}
      const prepared=texts.map(prepare);
      if(prepared.includes(null))throw Error('Fliken Kommer kunde inte verifieras. Välj Kommer i Svenskalag och ta en ny bild.');
      if(cropped)onCropped?.();
      return prepared.join('\n__OCR_PASS__\n');
    }
    if(!verifyTab&&typeof window.TextDetector==='function'){
      const detector=new window.TextDetector();
      for(const file of files){
        const bitmap=await createImageBitmap(file);
        try{const blocks=await detector.detect(bitmap);texts.push(blocks.map(b=>b.rawValue||'').join('\n'));}
        finally{bitmap.close();}
      }
      return texts.join('\n__OCR_PASS__\n');
    }
    throw Error('Bildtolkning kunde inte startas. Kontrollera nätanslutningen eller skriv namnen manuellt.');
  }
  let importSourceCount=null;
  let importDate='';
  let importCropped=false;
  function updateImportButton(matches){
    $('trainingImportApply').disabled=!matches.some(person=>person.kind!=='leader');
  }
  function attendanceChangeSummary(approved){
    // Use the same identity as the person counter: a linked material manager
    // and coach are one attendee even when only one role was checked before.
    const before=new Map();
    for(const person of players)if(selected.has(String(person.id)))
      before.set('player:'+person.id,{name:person.full_name,role:'Spelare'});
    for(const person of coaches)if(selectedCoaches.has(String(person.id)))
      before.set('coach:'+person.id,{name:person.full_name,role:'Tränare'});
    for(const person of equipment)if(selectedEquipment.has(String(person.id))){
      const coach=equipmentCoach(person);
      const key=coach?'coach:'+coach.id:'equipment:'+person.id;
      before.set(key,{name:coach?.full_name||person.full_name,
        role:coach&&selectedCoaches.has(String(coach.id))?'Tränare och materialförvaltare':'Materialförvaltare'});
    }
    const roles={player:'Spelare',coach:'Tränare',equipment:'Materialförvaltare'};
    const added=[],removed=[],unchanged=[],changed=[];
    for(const person of approved){
      const key=person.kind+':'+person.id,previous=before.get(key);
      const role=roles[person.kind]+(person.equipmentIds?.length?' och materialförvaltare':'');
      const name=role+' · '+person.full_name;
      if(!previous)added.push(name);
      else if(previous.role===role)unchanged.push(name);
      else changed.push(name+' (tidigare: '+previous.role.toLocaleLowerCase('sv-SE')+')');
      before.delete(key);
    }
    for(const person of before.values())removed.push(person.role+' · '+person.name);
    const total=added.length+' läggs till, '+removed.length+' tas bort, '+unchanged.length+(unchanged.length===1?' oförändrad':' oförändrade')+
      (changed.length?', '+changed.length+' med ändrad roll':'')+'.';
    return total;
  }
  function initImport(){
    // Never retain preview object URLs or selected image references after processing.
    function clearImportImages(){
      $('trainingImportImages').value='';
    }
    let readSequence=0;
    let importDraft=null;
    const issuesPanel=$('trainingImportIssues');
    const statusNode=$('trainingImportStatus');
    let pendingReceipt=null;
    const sameIds=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));
    const matchesImport=(data,expected)=>sameIds(data.selected,expected.selected)&&sameIds(data.selectedCoaches,expected.selectedCoaches);
    statusNode.nskReconcileImportReceipt=(data,date)=>{
      if(!pendingReceipt||pendingReceipt.date!==date||loadedDate!==date||$('trainingDate').value!==date||team!==Auth.activeTeam())return;
      const {expected,count}=pendingReceipt;pendingReceipt=null;
      statusNode.textContent=matchesImport(data,expected)
        ?count+' deltagare markerade som Kommer. Närvaron är sparad.'
        :'Sparad närvaro skiljer sig från importen. Kontrollera de markerade namnen.';
    };
    function resetImport(){
      pendingReceipt=null;
      readSequence++;
      $('trainingImportApply').disabled=true;
      statusNode.textContent='';
      issuesPanel.replaceChildren();
      issuesPanel.hidden=true;
      $('trainingImportEffect').textContent='';
      importDraft=null;
      importMatches=[];
      importSourceCount=null;
      importDate='';
      importCropped=false;
    }
    $('trainingImportImages').addEventListener('change',resetImport);
    $('trainingImportImages').addEventListener('change',()=>window.SharedTraining?.warmImageOcr?.('5.1.1',$('trainingImportImages').files,{single:true}));
    $('trainingImportText').addEventListener('input',resetImport);
    $('trainingCalendar').addEventListener('change',resetImport);
    $('trainingDate').addEventListener('change',resetImport);
    $('trainingImportRead').addEventListener('click',async()=>{
      resetImport();
      const sequence=readSequence;
      const date=$('trainingDate').value;
      if(team!==Auth.activeTeam()){
        clearImportImages();$('trainingImportStatus').textContent='Laget har ändrats. Ladda om träningsplaneringen innan du importerar.';return;
      }
      if(!players.length&&!coaches.length&&!equipment.length){clearImportImages();$('trainingImportStatus').textContent='Truppen måste hämtas först.';return;}
      if(!date||date!==loadedDate){$('trainingImportStatus').textContent='Vänta tills den valda träningen har lästs in.';return;}
      const images=[...$('trainingImportImages').files];
      const fromImage=images.length>0;
      const pasted=fromImage?'':$('trainingImportText').value;
      let detected='';
      let cropped=false;
      let imageError='';
      try{
        if(fromImage)detected=await readImageText(images,message=>{
          if(sequence===readSequence&&date===$('trainingDate').value)$('trainingImportStatus').textContent=message;
        },()=>{cropped=true;});
      }catch(error){
        imageError=(error.message||'Bilden kunde inte läsas.')+' ';
      }finally{
        if(sequence===readSequence)clearImportImages();
      }
      if(sequence!==readSequence||date!==loadedDate||date!==$('trainingDate').value)return;
      importDate=date;
      importCropped=cropped;
      if(imageError){
        $('trainingImportStatus').textContent=imageError;
        return;
      }
      importDraft={pasted,detected,cropped,fromImage,corrections:new Map(),picked:new Map()};
      reviewImport(date,importDraft);
    });

    function reviewImport(date,draft,focusLine){
      if(draft!==importDraft||date!==loadedDate||date!==$('trainingDate').value)return;
      if(team!==Auth.activeTeam()){resetImport();statusNode.textContent='Laget har ändrats. Ladda om träningsplaneringen innan du importerar.';return;}
      importMatches=[];
      importSourceCount=null;
      updateImportButton([]);
      issuesPanel.replaceChildren();
      const effect=$('trainingImportEffect');
      effect.textContent='';
      const result=analyzeAttendanceInputs(draft.pasted,draft.detected,draft.corrections);
      const matchedPlayers=result.matches.filter(p=>p.kind==='player').length;
      const matchedStaff=result.matches.length-matchedPlayers;
      const ignoredLeaders=result.matches.filter(p=>p.kind==='leader').length;
      const expected=result.count?result.count.players+result.count.staff:null;
      const countsDiffer=result.count&&(matchedPlayers!==result.count.players||matchedStaff!==result.count.staff);
      const sourceUnsafe=result.conflict||result.nonAttending.length>0||(draft.fromImage&&!result.count&&!draft.cropped);
      const issues=new Map();
      for(const issue of result.issues){
        // OCR can include stray words. Treat an unknown OCR row as a candidate
        // only when the verified list actually has a missing name.
        if(!issue.manual&&issue.kind==='unmatched'&&!countsDiffer)continue;
        if(!issues.has(issue.kind+'\n'+issue.line))issues.set(issue.kind+'\n'+issue.line,issue);
      }
      const approved=result.matches.filter(p=>p.kind!=='leader');
      const matched=result.matches.length;
      const parts=[expected===null?matched+' matchade':matched+' av '+expected+' matchade'];
      if(matched)parts.push(matchedPlayers+' spelare · '+matchedStaff+' ledare/funktionärer');
      if(ignoredLeaders)parts.push(ignoredLeaders+' lagledare tas inte med i träningsplaneringen');
      statusNode.textContent=parts.join(' · ')+'.';
      if(sourceUnsafe){
        statusNode.textContent+=' Importen är pausad. '+(draft.fromImage?'Välj en ny bild där hela Kommer-listan syns.':'Kontrollera att texten bara innehåller personer som kommer.');
      }else if(issues.size){
        statusNode.textContent+=' '+(issues.size===1?'1 rad behöver kontrolleras.':issues.size+' rader behöver kontrolleras.');
      }else if(countsDiffer){
        statusNode.textContent+=' Antalet per roll stämmer inte med Svenskalag. Kontrollera listan eller välj en ny bild.';
      }else if(!approved.length){
        statusNode.textContent+=matched?' Inga deltagare att lägga till.':' Kontrollera bilden eller klistra in ett namn per rad.';
      }else{
        importDate=date;
        importCropped=draft.cropped;
        importMatches=result.matches;
        importSourceCount=result.count;
        updateImportButton(importMatches);
        effect.textContent='Importen ersätter närvaron för '+date+'. '+attendanceChangeSummary(approved)+' Inget har sparats ännu.';
      }
      const labels={nonAttending:'Inte markerad som Kommer',ambiguous:'Flera möjliga personer',unmatched:'Ingen säker match'};
      const taken=new Set(result.matches.map(importIdentity));
      let focusTarget=null, fallback=null;
      const visibleOptionKey=person=>person.full_name+' · '+({player:'Spelare',coach:'Tränare',equipment:'Materialförvaltare',leader:'Lagledare'}[person.kind]);
      for(const issue of issues.values()){
        const row=document.createElement('div');row.className='training-import-fix';
        const label=document.createElement('label');
        label.textContent=issue.name+' · '+labels[issue.kind];
        row.append(label);
        if(!sourceUnsafe&&issue.candidates?.length){
          const select=document.createElement('select');
          select.setAttribute('aria-label','Välj rätt person för '+issue.name);
          select.append(new Option('Välj i truppen…',''));
          const available=issue.candidates.filter(person=>!taken.has(importIdentity(person)));
          const duplicateLabels=new Set(available.map(visibleOptionKey)).size!==available.length;
          if(!duplicateLabels)for(const person of available.slice().sort((a,b)=>a.full_name.localeCompare(b.full_name,'sv')))
            select.append(new Option(visibleOptionKey(person),importIdentity(person)));
          if(select.options.length>1){
            label.append(select);
            fallback??=select;if(issue.line===focusLine)focusTarget=select;
            select.addEventListener('change',()=>{
              if(!select.value||!available.some(person=>importIdentity(person)===select.value))return;
              draft.corrections.set(issue.line,select.value);
              draft.picked.set(issue.line,select.options[select.selectedIndex].textContent);
              reviewImport(date,draft,issue.line);
            });
          }
        }
        if(issue.manual&&!label.querySelector('select')){
          const edit=document.createElement('button');edit.type='button';edit.textContent='Rätta i texten';
          edit.addEventListener('click',()=>{$('trainingImportText').focus();});
          row.append(edit);
        }
        issuesPanel.append(row);
      }
      if(draft.picked.size){
        const undo=document.createElement('button');undo.type='button';undo.className='training-import-undo';
        undo.textContent=draft.picked.size===1?'Ångra val: '+[...draft.picked.values()][0]:'Ångra '+draft.picked.size+' rättningar';
        undo.addEventListener('click',()=>{
          const line=[...draft.picked.keys()][0];draft.corrections.clear();draft.picked.clear();reviewImport(date,draft,line);
        });
        issuesPanel.append(undo);
      }
      issuesPanel.hidden=!issuesPanel.children.length;
      if(focusLine)(focusTarget||fallback||(!$('trainingImportApply').disabled?$('trainingImportApply'):null))?.focus({preventScroll:true});
    }
    $('trainingHall').addEventListener('change',()=>{
      trainingHall=$('trainingHall').value;
      persist();
    });
    $('trainingShirtColorCount').addEventListener('change',()=>{
      shirtColorCount=Number($('trainingShirtColorCount').value);
      balanceColorGroups();persist();renderGroups();
    });
    $('trainingImportApply').addEventListener('click',async()=>{
      if(!importMatches.length||!loadedDate||$('trainingDate').value!==loadedDate||importDate!==loadedDate)return;
      if(team!==Auth.activeTeam()){
        resetImport();$('trainingImportStatus').textContent='Laget har ändrats. Ladda om träningsplaneringen innan du importerar.';return;
      }
      const approved=importMatches.filter(person=>person.kind!=='leader');
      if(!approved.length)return;
      // A known, matching source count is already summarized inline. An
      // incomplete source still requires an explicit confirmation.
      if(!importSourceCount&&!window.confirm((importCropped?'Bilden saknar totalsiffra. Kontrollera att hela Kommer-listan syns.':'Svenskalags totalsiffra kunde inte kontrolleras.')+' Ersätta närvaron för '+loadedDate+' med '+approved.length+' deltagare?'))return;
      // A new confirmed import replaces the previous attendance for this date.
      selected=new Set(approved.filter(p=>p.kind==='player').map(p=>String(p.id)));
      selectedCoaches=new Set(approved.filter(p=>p.kind==='coach').map(p=>String(p.id)));
      selectedEquipment=new Set(approved.flatMap(p=>p.kind==='equipment'?[String(p.id)]:p.equipmentIds||[]));
      reconcileGoalieAttendance();
      balanceColorGroups();
      const date=loadedDate, expected=captureTraining(), saving=persist();
      renderRoster();renderCoaches();renderEquipment();renderGoalieSelectors();renderGroups();
      resetImport();
      const sequence=readSequence,status=$('trainingImportStatus');
      $('trainingImportText').value='';
      clearImportImages();
      if(saving)status.textContent='Sparar importerad närvaro…';
      const saved=saving?await saving:null;
      if(sequence!==readSequence||date!==loadedDate||date!==$('trainingDate').value)return;
      if(!saved){
        pendingReceipt={date,expected,count:approved.length};
        status.textContent='Importen är inte bekräftad. Dina val finns kvar i vyn.';
        return;
      }
      status.textContent=matchesImport(saved,expected)
        ?approved.length+' deltagare markerade som Kommer. Närvaron är sparad.'
        :'Närvaron är sparad. Kontrollera listan eftersom andra ändringar också sparades.';
    });
  }

  window.NSKAttendanceImport={importCandidates,recognizeImages};
  document.addEventListener('DOMContentLoaded',async()=>{
    if(!$('trainingAttendance'))return;
    initImport();
    const requestedDate=new URLSearchParams(location.search).get('date');
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'});
    $('trainingDate').value=/^\d{4}-\d{2}-\d{2}$/.test(requestedDate||'')?requestedDate:today;
    const changeTraining=async()=>{try{await saveQueue;if(saveBlocked){if(loadedDate){$('trainingDate').value=loadedDate;pickerSignature='';refreshTrainingChoices();}setDraftError('Hantera utkastet innan du byter träning.');return;}if(!await restore())return;renderRoster();renderCoaches();renderEquipment();renderGoalieSelectors();renderGroups();refreshTrainingChoices();if(!saveBlocked&&$('trainingStatus').dataset.state!=='saved')setTrainingSaveMessage('Träningen för '+loadedDate+' är inläst.','reading');}catch(error){if(loadedDate){$('trainingDate').value=loadedDate;refreshTrainingChoices();}$('trainingStatus').textContent=error.message;}};
    document.addEventListener('nsk:page-show',()=>{refreshTrainingChoices();if(loadedDate&&!saveBlocked)void changeTraining();});
    window.addEventListener('focus',()=>refreshTrainingChoices());
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshTrainingChoices();});
    setInterval(()=>refreshTrainingChoices(),15000);
    $('trainingDate').addEventListener('change',changeTraining);
    $('trainingCalendar').addEventListener('change',()=>{$('trainingDate').value=$('trainingCalendar').value;changeTraining();});
    $('trainingGoalieCount').addEventListener('change',()=>{
      goalieCount=Number($('trainingGoalieCount').value);
      goalies=goalies.slice(0,goalieCount);
      preserveColorGroups();persist();renderGoalieSelectors();renderGroups();
    });
    $('trainingGroupButton').addEventListener('click',distribute);
    $('trainingSaveColors').addEventListener('click',()=>void saveColors());
    $('trainingPrintButton').addEventListener('click',()=>window.print());
    try{
      const session=await Auth.init();
      if(!session)throw Error('Du måste vara inloggad.');
      if(!Auth.activeTeam() && session.memberships?.length)Auth.selectTeam(session.memberships[0].team_id);
      team=Auth.activeTeam();
      if(!team)throw Error('Välj ett aktivt lag under Mitt konto.');
      trainingToken=Auth.getToken();
      draftStore=window.NSKTrainingDraft?.attach(session.user?.id,team);
      window.addEventListener('nsk:session-changed',()=>{
        if(sameTrainingSession())return;
        for(const date of draftStore?.dates()||[])draftStore.remove(date);
        $('trainingPageContent').hidden=true;
      });
      let calendarError='';
      let events;
      [players,coaches,equipment,events,leaders]=await Promise.all([
        SharedTraining.listPlayers(),SharedTraining.listCoaches(),SharedTraining.listEquipment(),
        SharedTraining.calendarTrainings().catch(()=>{calendarError='Kalendern kunde inte hämtas. Försök ladda om sidan.';return [];}),SharedTraining.listLeaders()
      ]);
      calendarEvents=events;
      const choices=SharedTraining.upcomingDates(events);
      const picker=$('trainingCalendar');
      const explicit=/^\d{4}-\d{2}-\d{2}$/.test(requestedDate||'');
      manualMode=new URLSearchParams(location.search).get('new')==='1';
      const drafts=draftStore?.dates()||[];
      const date=explicit?requestedDate:(drafts.length===1?drafts[0]:(manualMode?today:(choices[0]?.date||'')));
      picker.hidden=manualMode;
      $('trainingDate').value=date;$('trainingDate').hidden=!manualMode;$('trainingDate').readOnly=false;
      refreshTrainingChoices();
      await restore();renderRoster();renderCoaches();renderEquipment();renderGoalieSelectors();renderGroups();
      if(!saveBlocked&&!$('trainingStatus').dataset.state)setTrainingSaveMessage(calendarError||'Träningen är inläst.','reading');
    }catch(error){$('trainingStatus').textContent=error.message||'Kunde inte läsa truppen.';}
  });
})();
