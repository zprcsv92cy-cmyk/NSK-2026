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
      if(generation!==restoreGeneration||$('trainingDate').value!==date)return false;
      const data=response.session||{};
      const fetchedHall=data.hall?'':await SharedTraining.calendarHall(date).catch(()=> '');
      if(generation!==restoreGeneration||$('trainingDate').value!==date)return false;
      const snapshot=await SharedTraining.snapshotSession(data);
      if(generation!==restoreGeneration||$('trainingDate').value!==date)return false;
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
      revision=Number(data.revision)||0;
      confirmedTraining=snapshot;
      loadedDate=date;const colorsStatus=$('trainingColorStatus');if(colorsStatus)colorsStatus.textContent='';
      $('trainingGoalieCount').value=String(goalieCount);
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
  function setTrainingSaveMessage(text){$('trainingStatus').textContent=text;const colors=$('trainingColorStatus');if(colors)colors.textContent=text;}
  function persist(){
    if(saveBlocked){setTrainingSaveMessage('Dina val finns kvar men är inte sparade. Använd knapparna nedan för att fortsätta.');return;}
    if($('trainingDate').value!==loadedDate){setTrainingSaveMessage('Vänta tills träningen för valt datum har lästs in.');return;}
    const date=$('trainingDate').value;
    if(!date){setTrainingSaveMessage('Välj en träning först.');return;}
    preserveColorGroups();
    const snapshot=captureTraining(),base=structuredClone(queuedTraining||confirmedTraining);
    queuedTraining=snapshot;
    const generation=++saveGeneration;
    setTrainingSaveMessage('Sparar träningen…');
    saveQueue=saveQueue.then(async()=>{
      if(saveBlocked)return;
      if(team&&Auth.activeTeam()!==team)throw Error('Laget har ändrats. Ladda om träningsplaneringen.');
      const saved=await SharedTraining.save(date,{...snapshot,revision,base:{session:base}});
      revision=saved.revision;confirmedTraining=saved.session||snapshot;
      if(generation===saveGeneration&&loadedDate===date&&saved.session&&JSON.stringify(snapshot)!==JSON.stringify(saved.session))applyTraining(saved.session);
      if(generation===saveGeneration)setTrainingSaveMessage('Sparat '+new Date().toLocaleTimeString('sv-SE',{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit'}));
      if(generation===saveGeneration)window.NSKShellHost?.clean?.(window);
      return confirmedTraining;
    }).catch(error=>{saveBlocked=true;recoveryStatus=error.status||0;setTrainingSaveMessage('Kunde inte spara. Dina val finns kvar. '+error.message);showRecovery();}).finally(()=>{if(queuedTraining===snapshot)queuedTraining=null;});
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
        if(mode==='latest'&&!confirm('Läsa senaste träningen och lämna dina osparade ändringar?'))return;
        if(mode==='mine'&&!confirm('Spara de uppgifter du själv ändrat även där en annan ledare ändrat samma uppgifter? Övriga ändringar behålls.'))return;
        if(mode==='retry'){root.hidden=true;saveBlocked=false;persist();return;}
        const date=loadedDate,controls=[...($('trainingPageContent')||$('trainingAttendance')).querySelectorAll('input,select,textarea,button')],disabled=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
        try{
          const latest=await SharedTraining.get(date);
          if(!latest.session&&revision>0)throw Error('Träningen har tagits bort. Dina osparade val finns kvar.');
          const latestRevision=latest.session===null?0:latest.session?.revision??latest.revision;
          if(!Number.isSafeInteger(latestRevision)||latestRevision<0)throw Error('Träningens sparversion kunde inte läsas. Dina osparade val finns kvar.');
          const current=await SharedTraining.snapshotSession(latest.session);
          if(mode==='latest'){applyTraining(current);confirmedTraining=current;revision=latestRevision;}
          else{const draft=await SharedTraining.mergeDraft(confirmedTraining,captureTraining(),current);const saved=await SharedTraining.save(date,{...draft,revision:latestRevision,base:{session:current}});confirmedTraining=saved.session||draft;revision=saved.revision;applyTraining(confirmedTraining);}
          saveBlocked=false;root.hidden=true;$('trainingStatus').textContent=mode==='latest'?'Senaste träningen är inläst.':'Dina ändringar är sparade.';window.NSKShellHost?.clean?.(window);
        }catch(error){recoveryStatus=error.status||0;$('trainingStatus').textContent=error.message;}
        finally{controls.forEach((c,i)=>{if(c.isConnected)c.disabled=disabled[i];});}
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
  function renderGroups(){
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
      for(const id of ids){
        const key=String(id);
        if(!selected.has(key)||goalies.includes(key)||!available.has(key))continue;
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
        li.append(name,select);ul.append(li);
      }
      if(i>=0||ul.children.length)groupCounts.push({name:heading.textContent,count:ul.children.length});
      section.append(heading,ul);root.append(section);
    }
    renderGroupCounts(groupCounts);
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
    const matches=new Map(),ambiguous=new Set(),unmatched=new Set(),nonAttending=new Set(),issues=[];
    for(const [text,manual] of [[pasted,true],...passes.map(pass=>[pass,false])]){
      for(const person of importCandidates(text,undefined,{manual,ocrCorrections,
        onAmbiguous:(name,line,candidates)=>{ambiguous.add(name);issues.push({kind:'ambiguous',name,line,manual,candidates});},
        onUnmatched:(name,line)=>{unmatched.add(name);issues.push({kind:'unmatched',name,line,manual});},
        onNonAttending:(name,line)=>{nonAttending.add(name);issues.push({kind:'nonAttending',name,line,manual});}})){
        const key=person.kind+':'+person.id;
        if(!matches.has(key)||person.exact)matches.set(key,person);
      }
    }
    return {matches:[...matches.values()],ambiguous:[...ambiguous],unmatched:[...unmatched],
      nonAttending:[...nonAttending],issues,...attendanceSourceCount([pasted,...passes])};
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
  function importCandidates(text, importRoster, {manual=false,ocrCorrections,onAmbiguous,onUnmatched,onNonAttending}={}){
    const leaderRoster=typeof leaders==='undefined'?[]:leaders;
    const coachNames=new Set([...coaches,...equipment].map(p=>exactImportName(p.full_name)));
    const roster=importRoster||[
      ...players.map(p=>({...p,kind:'player'})),
      ...coaches.map(p=>({...p,kind:'coach',equipmentIds:equipment.filter(person=>String(equipmentCoach(person)?.id)===String(p.id)).map(person=>String(person.id))})),
      ...equipment.filter(p=>!equipmentCoach(p)).map(p=>({...p,kind:'equipment'})),
      ...leaderRoster.filter(p=>!coachNames.has(exactImportName(p.full_name))).map(p=>({...p,kind:'leader'}))
    ];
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
      if(skip.test(cleaned))continue;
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
      let uniqueIds=new Set(matches.map(p=>p.kind+':'+p.id));
      // A chosen person may resolve only this exact ambiguous OCR row.
      // Status labels, source counts and all other rows are still checked.
      if(!manual&&uniqueIds.size>1&&ocrCorrections?.has(line)){
        const corrected=matches.find(person=>person.kind+':'+person.id===ocrCorrections.get(line));
        if(corrected){matches=[corrected];uniqueIds=new Set([ocrCorrections.get(line)]);}
      }
      if(uniqueIds.size===1){
        const person=matches[0],key=person.kind+':'+person.id;
        const previous=found.get(key);
        if(!previous||person.exact)found.set(key,person);
      }else if(uniqueIds.size>1)onAmbiguous?.(name,line,matches);
      else if(plainNames)onUnmatched?.(name,line);
    }
    return [...found.values()];
  }
  function verifyAttendanceTab(tsv,width,height,readPixels){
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
    let activeTab=-1;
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
    }
    return activeTab===0;
  }
  async function verifyAttendanceImage(file,tsv){
    const bitmap=await createImageBitmap(file);
    const canvas=document.createElement('canvas');
    try{
      canvas.width=bitmap.width;canvas.height=bitmap.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx)return false;
      ctx.drawImage(bitmap,0,0);
      return verifyAttendanceTab(tsv,canvas.width,canvas.height,(top,height)=>ctx.getImageData(0,top,canvas.width,height).data);
    }finally{bitmap.close();canvas.width=0;canvas.height=0;}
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
          let text=result.data?.text||'';
          if(verifyTab&&!await verifyAttendanceImage(files[i],result.data?.tsv)){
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
              if(!await verifyAttendanceImage(files[i],result.data?.tsv))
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
    const sections=[['Läggs till',added],['Tas bort',removed],['Ändrad roll',changed],['Oförändrade',unchanged]];
    return ['Ändringar jämfört med närvaron i vyn: '+total,
      ...sections.filter(([,names])=>names.length).map(([title,names])=>title+':\n'+names.join('\n'))].join('\n\n');
  }
  function initImport(){
    // Never retain preview object URLs or selected image references after processing.
    function clearImportImages(){
      $('trainingImportImages').value='';
    }
    let readSequence=0;
    let imageDraft=null;
    const issuesPanel=$('trainingImportIssues');
    const statusNode=$('trainingImportStatus');
    function resetImport(){
      readSequence++;
      $('trainingImportApply').disabled=true;
      statusNode.textContent='';
      issuesPanel?.replaceChildren();
      imageDraft=null;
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
      if(fromImage)imageDraft={detected,cropped,corrections:new Map()};
      reviewImport(pasted,date,imageDraft);
    });

    function reviewImport(pasted,date,draft){
      importMatches=[];
      importSourceCount=null;
      updateImportButton([]);
      issuesPanel?.replaceChildren();
      const fromImage=Boolean(draft);
      const result=analyzeAttendanceInputs(pasted,draft?.detected,draft?.corrections);
      if(draft&&!draft.originalIssues)draft.originalIssues=result.issues;
      const matchedPlayers=result.matches.filter(p=>p.kind==='player').length;
      const matchedStaff=result.matches.length-matchedPlayers;
      const ignoredLeaders=result.matches.filter(p=>p.kind==='leader').length;
      const matchedSummary='Matchade i NSK: '+matchedPlayers+' spelare och '+matchedStaff+' ledare/funktionärer.';
      const countsDiffer=result.count&&(matchedPlayers!==result.count.players||matchedStaff!==result.count.staff);
      const countWarning=result.conflict?' Svenskalags antal kunde inte läsas entydigt.':
        result.count?' Kommer enligt Svenskalag: '+result.count.players+' spelare och '+result.count.staff+' ledare/funktionärer.':
        ' Antalet anmälda kunde inte avläsas.';
      const leaderNote=ignoredLeaders?' '+ignoredLeaders+' lagledare säkert identifierade, tas inte med i träningsplaneringen.':'';
      const confirmedSummary=matchedSummary+(result.count?'':countWarning)+leaderNote+
        (result.matches.some(p=>p.kind!=='leader')?' Kontrollera namnen och tryck Importera. Tidigare närvaro är inte ändrad.':
          result.matches.length?' Inga deltagare att lägga till i träningsplaneringen.':' Inga namn matchade. Kontrollera bilden eller ange ett namn per rad.');
      const blocked=Boolean(result.issues.length)||result.conflict||countsDiffer||(fromImage&&!result.count&&!draft.cropped);
      if(blocked||draft?.corrections.size){
        const labels={
          nonAttending:'Markerad som nej, ej svarat eller kallad',
          ambiguous:'Flera möjliga personer i truppen',
          unmatched:'Hittades inte i truppen'
        };
        const hint=result.conflict||(fromImage&&result.nonAttending.length)||(fromImage&&!result.count&&!draft.cropped)
          ?' Ta en ny bild där hela Kommer-listan syns.'
          :result.issues.some(issue=>issue.manual)?' Rätta de markerade raderna och tryck Läs in igen.'
          :result.issues.length?' Kontrollera namnen i Svenskalag innan du väljer person.'
          :' Kontrollera att hela Kommer-listan finns med.';
        if(blocked)statusNode.textContent='Importen stoppades. '+matchedSummary+countWarning+hint;
        // Exact duplicates across OCR passes need only one decision.
        const seen=new Set(),choices=[];
        const ul=document.createElement('ul');
        for(const issue of draft?.originalIssues??result.issues){
          const key=issue.kind+'\n'+issue.line;
          if(seen.has(key))continue;
          seen.add(key);
          const li=document.createElement('li');
          const label=document.createElement('span');
          label.textContent=issue.name+' · '+labels[issue.kind];
          li.append(label);
          if(issue.manual){
            const button=document.createElement('button');
            button.type='button';
            button.textContent='Gå till raden';
            button.setAttribute('aria-label','Gå till raden för '+issue.name);
            button.addEventListener('click',()=>{
              const textarea=$('trainingImportText');
              let start=0;
              for(const line of textarea.value.split('\n')){
                if(line.trim()===issue.line){
                  textarea.focus();
                  textarea.setSelectionRange(start,start+line.length);
                  return;
                }
                start+=line.length+1;
              }
            });
            li.append(button);
          }else if(!result.conflict&&!result.nonAttending.length&&result.count&&
              issue.kind==='ambiguous'&&issuesPanel){
            const select=document.createElement('select');
            select.setAttribute('aria-label','Välj rätt person för '+issue.name);
            select.append(new Option('Välj rätt person',''));
            for(const person of issue.candidates){
              const value=person.kind+':'+person.id;
              if([...select.options].some(option=>option.value===value))continue;
              const roles={player:'Spelare',coach:'Tränare',equipment:'Materialförvaltare',leader:'Lagledare'};
              select.append(new Option(person.full_name+' · '+roles[person.kind],value));
            }
            if(new Set([...select.options].slice(1).map(option=>option.text)).size===select.options.length-1){
              select.value=draft.corrections.get(issue.line)||'';
              li.append(select);
              choices.push([issue.line,select]);
            }
          }
          ul.append(li);
        }
        if(ul.children.length)issuesPanel?.append(ul);
        if(!choices.length&&fromImage)imageDraft=null;
        if(choices.length){
          const button=document.createElement('button');
          button.type='button';
          button.textContent='Kontrollera igen';
          button.disabled=true;
          for(const [,select] of choices)select.addEventListener('change',()=>{
            button.disabled=!choices.some(([line,choice])=>choice.value!==(draft.corrections.get(line)||''));
            if(!blocked&&button.disabled){
              importMatches=result.matches;
              updateImportButton(importMatches);
              statusNode.textContent=confirmedSummary;
            }else if(!blocked){
              importMatches=[];
              updateImportButton([]);
              statusNode.textContent='Valet har ändrats. Tryck Kontrollera igen innan du importerar.';
            }
          });
          button.addEventListener('click',()=>{
            if(draft!==imageDraft||date!==loadedDate||date!==$('trainingDate').value)return;
            if(team!==Auth.activeTeam()){resetImport();statusNode.textContent='Laget har ändrats. Ladda om träningsplaneringen innan du importerar.';return;}
            if(button.disabled)return;
            for(const [line,select] of choices){
              if(select.value)draft.corrections.set(line,select.value);
              else draft.corrections.delete(line);
            }
            reviewImport('',date,draft);
            const apply=$('trainingImportApply');
            (apply.disabled?issuesPanel.querySelector('select'):apply)?.focus({preventScroll:true});
          });
          issuesPanel?.append(button);
        }
        if(blocked)return;
      }
      importDate=date;
      importCropped=Boolean(draft?.cropped);
      importMatches=result.matches;
      importSourceCount=result.count;
      if(fromImage&&!draft.corrections.size)imageDraft=null;
      updateImportButton(importMatches);
      statusNode.textContent=confirmedSummary;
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
      const sourceCount=importSourceCount;
      const approvedPlayers=approved.filter(p=>p.kind==='player').length;
      const matchedStaff=importMatches.length-approvedPlayers;
      const countWarning=!sourceCount?'Antalet anmälda i Svenskalag kunde inte verifieras.\n\n':
        approvedPlayers!==sourceCount.players||matchedStaff!==sourceCount.staff
          ?'Svenskalag visar '+sourceCount.players+' spelare och '+sourceCount.staff+' ledare. '+approvedPlayers+' spelare och '+matchedStaff+' ledare matchades.\n\n':'';
      const review=importCropped
        ?'Bekräfta att bilden visar hela Kommer-listan och att samtliga namn nedan stämmer.\n\n'
        :'Kontrollera att fliken Kommer är vald i Svenskalag och att namnen nedan stämmer.\n\n';
      if(!window.confirm(review+countWarning+attendanceChangeSummary(approved)+'\n\nImportera '+approved.length+' personer och ersätta tidigare närvaro för '+loadedDate+'?'))return;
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
        status.textContent='Importen är inte bekräftad. Dina val finns kvar i vyn.';
        return;
      }
      const sameIds=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));
      const matches=sameIds(saved.selected,expected.selected)&&sameIds(saved.selectedCoaches,expected.selectedCoaches);
      status.textContent=matches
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
    const changeTraining=async()=>{try{await saveQueue;if(saveBlocked)throw Error('Sparningen misslyckades. Ladda om sidan innan du byter träning.');if(!await restore())return;renderRoster();renderCoaches();renderEquipment();renderGoalieSelectors();renderGroups();refreshTrainingChoices();$('trainingStatus').textContent='Träningen för '+loadedDate+' är inläst.';}catch(error){if(loadedDate){$('trainingDate').value=loadedDate;refreshTrainingChoices();}$('trainingStatus').textContent=error.message;}};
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
      const date=explicit?requestedDate:(manualMode?today:(choices[0]?.date||''));
      picker.hidden=manualMode;
      $('trainingDate').value=date;$('trainingDate').hidden=!manualMode;$('trainingDate').readOnly=false;
      refreshTrainingChoices();
      await restore();saveBlocked=false;renderRoster();renderCoaches();renderEquipment();renderGoalieSelectors();renderGroups();
      $('trainingStatus').textContent=calendarError;
    }catch(error){$('trainingStatus').textContent=error.message||'Kunde inte läsa truppen.';}
  });
})();
