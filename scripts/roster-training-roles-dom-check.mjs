import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {pathToFileURL} from 'node:url';import {trainingSnapshot} from '../concurrency-merge.mjs';
const {JSDOM}=await import(pathToFileURL(process.env.NSK_JSDOM_MODULE));
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
async function ready(w){await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));}
test('Other roster roles share trainer-style rows without cards and separate add controls for each role',async()=>{
 const staffTemplate=read('truppen/index.html').match(/rows\.map\(r=>`(<details[^`]*data-view-key="staff:[^`]+)`\)/)[1];
 const staffRow=Function('r','role','esc','allowed','return `'+staffTemplate+'`;')({id:'synthetic',full_name:'Lagledare Person'},'leader',String,true);
 assert.match(staffRow,/class="roster-name"/);assert.match(staffRow,/class="roster-meta">Lagledare/);assert.doesNotMatch(staffRow,/data-roster-name|person-card-open|aria-haspopup|Tränarkort/);
 const section=(id,name,extra='')=>`<section><h2>${name}</h2><div class="roster-add-row"><input aria-label="Namn ${name}"><button>Lägg till</button></div>${extra}<div id="${id}"><details class="person-row"><summary>${name} Person</summary><input class="inline-name-input" value="${name} Person"></details></div></section>`;
 const dom=new JSDOM(`<body>${section('playersList','Spelare')}${section('coachesList','Tränare')}${section('leaderList','Lagledare')}${section('fitnessList','Fysansvarig')}${section('equipmentList','Materialförvaltare','<div class="roster-add-row"><select><option>Tränare</option></select></div>')}</body>`,{runScripts:'outside-only'});const w=dom.window;
 try{await ready(w);w.eval(read('roster-view.js'));w.document.getElementById('roster-tab-2').click();
  assert.equal(w.document.querySelectorAll('#roster-other details.roster-add').length,3);assert.equal(w.document.querySelectorAll('#roster-other section.card').length,0);assert.equal(w.document.querySelectorAll('#equipmentList').length,1);
  assert.deepEqual([...w.document.querySelectorAll('#roster-other .roster-role-section>h3')].map(node=>node.textContent),['Lagledare','Fysansvariga','Materialförvaltare']);
  for(const id of ['leaderList','fitnessList','equipmentList'])assert.equal(w.document.getElementById(id).closest('.roster-role-section').querySelectorAll('.person-row').length,1);
  for(const [id,label] of [['leaderList','lagledare'],['fitnessList','fysansvarig'],['equipmentList','materialförvaltare']]){
   const group=w.document.getElementById(id).closest('.roster-role-section'),add=group.querySelector('details.roster-add');
   assert.equal(add.open,false);assert.equal(add.querySelector('summary').textContent,'＋ Lägg till '+label);assert.equal(add.querySelectorAll('.roster-add-row').length,id==='equipmentList'?2:1);
   add.open=true;assert.equal(add.open,true);
  }
  assert.equal(w.document.getElementById('rosterStaffRole'),null);
  const search=w.document.getElementById('rosterNameSearch');search.value='lagledare';search.dispatchEvent(new w.Event('input'));
  assert.equal(w.document.querySelector('#leaderList .person-row').hidden,false);assert.equal(w.document.querySelector('#equipmentList .person-row').hidden,true);assert.equal(w.document.getElementById('rosterSearchStatus').textContent,'1 träff');
 }finally{w.close();}
});
test('training import marks both coach and material roles, counts one person and excludes recognized leaders',async()=>{
 const dom=new JSDOM(read('traningsgrupper/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://test.invalid/traningsgrupper/?date=2099-11-09',runScripts:'outside-only'});const w=dom.window,writes=[];let finishSave,rejectSave;
 try{await ready(w);w.structuredClone=structuredClone;w.setInterval=()=>0;w.Auth={init:async()=>({}),activeTeam:()=> 'NSK Team 18',getToken:()=> 'synthetic'};
  w.SharedTraining={listPlayers:async()=>[{id:1,full_name:'Anna Spelare'}],listCoaches:async()=>[{id:8,full_name:'Patrik Tränare'}],listEquipment:async()=>[{id:'material-8',coach_id:8,full_name:'Patrik Tränare'}],listLeaders:async()=>[{id:'leader-1',full_name:'Lisa Lagledare'}],calendarTrainings:async()=>[],upcomingDates:()=>[],calendarHall:async()=>'',snapshotSession:async data=>trainingSnapshot(data),get:async()=>({session:{...trainingSnapshot(),revision:1}}),save:async(_date,data)=>{writes.push(data);await new Promise((resolve,reject)=>{finishSave=resolve;rejectSave=reject;});return {revision:2,session:trainingSnapshot(data)};}};
  w.eval(read('training-groups.js'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));const get=id=>w.document.getElementById(id);
  async function until(check){for(let i=0;i<100;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error(get('trainingStatus').textContent);}
  await until(()=>get('trainingRoster').children.length===1);
  get('trainingImportText').value='Anmälda\nKommer 1+0\nAnna Spelare | Kan ej';get('trainingImportRead').click();
  assert.match(get('trainingImportStatus').textContent,/Importen stoppades.*Matchade i NSK: 0 spelare.*Kommer enligt Svenskalag: 1 spelare/);
  const issue=get('trainingImportIssues');
  assert.match(issue.textContent,/Anna Spelare · Markerad som nej/);
  issue.querySelector('button').click();
  const pasted=get('trainingImportText');
  assert.equal(w.document.activeElement,pasted);
  assert.equal(pasted.value.slice(pasted.selectionStart,pasted.selectionEnd),'Anna Spelare | Kan ej');
  assert.equal(get('trainingImportApply').disabled,true);
  get('trainingImportApply').click();assert.equal(writes.length,0);
  pasted.setRangeText('Anna Spelare',pasted.selectionStart,pasted.selectionEnd);
  pasted.dispatchEvent(new w.Event('input'));
  assert.equal(get('trainingImportApply').disabled,true);
  assert.equal(pasted.value,'Anmälda\nKommer 1+0\nAnna Spelare');
  get('trainingImportRead').click();
  assert.equal(get('trainingImportApply').disabled,false);
  assert.equal(writes.length,0);
  get('trainingImportText').value='Anmälda\nKommer Kan ej Kallade\n1+2 1+2 1+2\nAnna Spelare\nPatrik Tränare\nLisa Lagledare';get('trainingImportRead').click();await until(()=>!get('trainingImportApply').disabled);
  assert.match(get('trainingImportStatus').textContent,/1 lagledare säkert identifierade/);assert.match(get('trainingImportStatus').textContent,/Matchade i NSK: 1 spelare och 2 ledare/);
  let review='';
  w.confirm=message=>{review=message;return false;};
  get('trainingImportApply').click();
  assert.match(review,/fliken Kommer/);assert.match(review,/Spelare · Anna Spelare/);
  assert.match(review,/Tränare och materialförvaltare · Patrik Tränare/);
  assert.match(review,/2 läggs till, 0 tas bort, 0 oförändrade/);
  assert.equal(writes.length,0);
  w.confirm=()=>true;
  get('trainingImportApply').click();await until(()=>writes.length===1);
  assert.match(get('trainingImportStatus').textContent,/Sparar importerad/);
  assert.doesNotMatch(get('trainingImportStatus').textContent,/sparad|ersatts/);
  finishSave();await until(()=>/Närvaron är sparad/.test(get('trainingImportStatus').textContent));
  assert.equal(get('trainingCoachRoster').querySelector('input').checked,true);assert.equal(get('trainingEquipmentRoster').querySelector('input').checked,true);
  assert.equal(get('trainingPersonCount').textContent,'2 personer totalt · 1 spelare · 1 tränare/materialförvaltare');
  assert.deepEqual([...writes[0].selectedCoaches].sort(),['8','equipment:material-8']);assert.equal(writes[0].selected.length,1);assert.match(get('trainingImportStatus').textContent,/2 deltagare markerade/);
  get('trainingImportText').value='Anna Spelare';get('trainingImportRead').click();await until(()=>!get('trainingImportApply').disabled);
  w.confirm=message=>{review=message;return false;};
  get('trainingImportApply').click();
  assert.match(review,/0 läggs till, 1 tas bort, 1 oförändrad/);
  assert.match(review,/Tas bort:\nTränare och materialförvaltare · Patrik Tränare/);
  assert.equal(writes.length,1);
  w.confirm=()=>true;
  get('trainingImportApply').click();await until(()=>writes.length===2);
  rejectSave(Error('synthetic offline'));await until(()=>/inte bekräftad/.test(get('trainingImportStatus').textContent));
  assert.match(get('trainingStatus').textContent,/Kunde inte spara/);assert.doesNotMatch(get('trainingImportStatus').textContent,/Närvaron är sparad|ersatts/);
  assert.equal(get('trainingRoster').querySelector('input').checked,true);
  assert.equal(get('trainingCoachRoster').querySelector('input').checked,false);
  // Import while saving is blocked: don't invent a successful write/receipt.
  get('trainingImportText').value='Patrik Tränare';get('trainingImportRead').click();await until(()=>!get('trainingImportApply').disabled);
  get('trainingImportApply').click();
  assert.equal(writes.length,2);assert.match(get('trainingImportStatus').textContent,/inte bekräftad/);
 }finally{w.close();}
});

test('image correction keeps the input and counters, enforces recheck and never overrides a decline',async()=>{
 const dom=new JSDOM(read('traningsgrupper/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://test.invalid/traningsgrupper/?date=2099-11-09',runScripts:'outside-only'});
 const w=dom.window,writes=[];
 try{
  await ready(w);
  w.structuredClone=structuredClone;w.setInterval=()=>0;w.Auth={init:async()=>({}),activeTeam:()=> 'synthetic',getToken:()=> 'synthetic'};
  w.SharedTraining={listPlayers:async()=>[{id:'1',full_name:'Mira Sand'},{id:'3',full_name:'Lina Land'}],listCoaches:async()=>[{id:'2',full_name:'Mira Sved'}],listEquipment:async()=>[],listLeaders:async()=>[],calendarTrainings:async()=>[],upcomingDates:()=>[],calendarHall:async()=>'',snapshotSession:async data=>trainingSnapshot(data),get:async()=>({session:{...trainingSnapshot({selected:['3']}),revision:1}}),save:async(_date,data)=>{writes.push(data);return {revision:2,session:trainingSnapshot(data)};}};
  let ocrText='Anmälda\nKommer 1+0\nMira S',greenTab=0,calls=0,terminations=0;
  const tsv=[['Kommer',18,65],['Kan',125,24],['ej',154,21],['Kallade',219,62]].map(([label,x,width],i)=>[5,1,1,1,1,i+1,x,50,width,20,90,label].join('\t')).join('\n');
  w.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>{calls++;return {data:{text:ocrText,tsv}};},terminate:async()=>{terminations++;}})};
  w.createImageBitmap=async()=>({width:300,height:180,close(){}});
  w.HTMLCanvasElement.prototype.getContext=function(){return {drawImage(){},putImageData(){},
    getImageData:(left,top,width,height)=>{
      const data=new Uint8ClampedArray(width*height*4);
      if(width===300&&top>0)for(let y=0;y<height;y++)if(top+y>=95&&top+y<98)
        for(let x=greenTab*100;x<(greenTab+1)*100;x++)data[(y*width+x)*4+1]=160;
      return {data};
    }
  };};
  w.eval(read('training-groups.js'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const get=id=>w.document.getElementById(id);
  async function until(check){for(let i=0;i<100;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error(get('trainingImportStatus').textContent);}
  await until(()=>get('trainingRoster').children.length===2);
  const status=get('trainingImportStatus'),issues=get('trainingImportIssues'),apply=get('trainingImportApply'),files=get('trainingImportImages');
  const readImage=()=>{
    Object.defineProperty(files,'files',{configurable:true,get:()=>terminations===expectedTerminations?[new w.File(['synthetic'],'attendance.png',{type:'image/png'})]:[]});
    const expectedTerminations=terminations;
    files.dispatchEvent(new w.Event('change'));
    get('trainingImportRead').click();
  };
  readImage();
  await until(()=>Boolean(issues.querySelector('select')));
  assert.match(status.textContent,/Matchade i NSK: 0 spelare.*Kommer enligt Svenskalag: 1 spelare/);
  assert.match(issues.textContent,/Mira S · Flera möjliga/);
  assert.equal(apply.disabled,true);
  assert.equal(files.files.length,0);
  const ocrCalls=calls;
  function choose(value){const select=issues.querySelector('select');select.value=value;select.dispatchEvent(new w.Event('change'));issues.querySelector('button').click();}
  choose('coach:2');
  assert.equal(apply.disabled,true);
  assert.match(status.textContent,/Matchade i NSK: 0 spelare och 1 ledare/);
  assert.equal(issues.querySelector('select').value,'coach:2');
  choose('player:1');
  assert.equal(apply.disabled,false);
  const select=issues.querySelector('select');
  select.value='coach:2';select.dispatchEvent(new w.Event('change'));
  assert.equal(apply.disabled,true);
  apply.click();assert.equal(writes.length,0);
  select.value='player:1';select.dispatchEvent(new w.Event('change'));
  assert.equal(apply.disabled,false);
  let asked='';
  w.confirm=message=>{asked=message;return false;};
  apply.click();
  assert.match(asked,/Mira Sand/);
  assert.doesNotMatch(asked,/Mira Sved/);
  assert.equal(writes.length,0);
  assert.equal(calls,ocrCalls);

  ocrText='Anmälda\nKommer 1+0\nMira S\nMira Sand | Kan ej';
  readImage();
  await until(()=>/Markerad som nej/.test(issues.textContent));
  assert.equal(issues.querySelector('select'),null);
  assert.equal(apply.disabled,true);
  greenTab=1;ocrText='Anmälda\nKommer Kan ej Kallade\n1+0 1+0 1+0\nMira S';
  readImage();
  await until(()=>/Fliken Kommer kunde inte verifieras/.test(status.textContent));
  assert.equal(apply.disabled,true);
  assert.equal(issues.children.length,0);

  greenTab=0;ocrText='Anmälda\nKommer 1+0\nMira S';
  readImage();
  await until(()=>Boolean(issues.querySelector('select')));
  choose('player:1');
  w.confirm=()=>true;
  apply.click();
  await until(()=>/Närvaron är sparad/.test(status.textContent));
  assert.equal(writes.length,1);
  assert.deepEqual([...writes[0].selected],['1']);
  assert.equal(issues.children.length,0);
 }finally{w.close();}
});

test('staff permission refresh preserves typing and open forms while revocation and session changes still lock controls',async()=>{
 const dom=new JSDOM('<details id="add" open>'+['leader','fitness','equipment'].map(id=>`<input id="${id}Input"><button id="${id}Add">Lägg till</button><div id="${id}List"></div>`).join('')+'<select id="equipmentCoach"></select><button id="equipmentCoachAdd">Tilldela</button></details><p id="truppenMsg"></p>',{runScripts:'outside-only'}),w=dom.window;
 try{await ready(w);let token='synthetic-a',verify=async()=>true;w.Auth={init:async()=>({}),getToken:()=>token,activeTeam:()=> 'NSK Team 18'};w.NSKRosterCanEdit=()=>verify();
  const html=read('truppen/index.html'),start=html.indexOf(' let syncSequence=0'),end=html.indexOf(" document.addEventListener('DOMContentLoaded',async()=>{const coachSelect",start);
  w.eval("(()=>{const roles=[['leader','leader'],['fitness','fitness'],['equipment','equipment']];let allowed=false;const pendingAdds=new Set(),pendingEdits=new Set();"+html.slice(start,end)+"window.syncStaffForTest=sync;})();");
  await w.syncStaffForTest();const input=w.document.getElementById('leaderInput');input.value='Påbörjat namn';input.focus();
  const observer=new w.MutationObserver(()=>{});observer.observe(input,{attributes:true,attributeFilter:['disabled']});let release,announce;const entered=new Promise(resolve=>announce=resolve);verify=()=>{announce();return new Promise(resolve=>release=resolve);};
  const refresh=w.syncStaffForTest();await entered;
  assert.equal(input.disabled,false);assert.equal(w.document.activeElement,input);assert.equal(observer.takeRecords().length,0);assert.equal(input.value,'Påbörjat namn');assert.equal(w.document.getElementById('add').open,true);
  release(false);await refresh;assert.equal(input.disabled,true);assert.equal(w.document.getElementById('equipmentCoachAdd').disabled,true);assert.equal(input.value,'Påbörjat namn');observer.disconnect();
  token='synthetic-b';const oldEntered=new Promise(resolve=>announce=resolve);verify=()=>{announce();return new Promise(resolve=>release=resolve);};const old=w.syncStaffForTest();await oldEntered;const finishOld=release;
  token='synthetic-c';verify=async()=>true;await w.syncStaffForTest();assert.equal(input.disabled,false);finishOld(false);await old;assert.equal(input.disabled,false);
  verify=async()=>{throw Error('offline');};await w.syncStaffForTest();assert.equal(input.disabled,true);assert.match(w.document.getElementById('truppenMsg').textContent,/Behörigheten kunde inte kontrolleras/);
 }finally{w.close();}
});

test('roster tabs and search load only profile images that become visible',async()=>{
 const person=(name,kind,id)=>'<details class="person-row"><summary><button data-roster-name="'+kind+':'+id+'" data-roster-team="18"><span class="roster-shirt"><img src="../icon-192.png" alt=""></span><span class="roster-name">'+name+'</span></button></summary></details>';
 const page='<section><div id="playersList">'+person('Anna Spelare','player',1)+person('Bo Spelare','player',2)+'</div></section><section><div id="coachesList">'+person('Patrik Tränare','coach',3)+'</div></section>';
 const dom=new JSDOM(page,{url:'https://test.invalid/truppen/',runScripts:'outside-only'});
 const w=dom.window,calls=[],observed=new Set();
 let callback;
 try{
  await ready(w);
  w.IntersectionObserver=class{constructor(fn){callback=fn;}observe(node){observed.add(node);}unobserve(node){observed.delete(node);}};
  w.PersonPhotos={mount:(_,team,kind,id)=>calls.push([team,kind,id])};
  w.eval(read('roster-view.js'));
  const [anna,bo]=w.document.querySelectorAll('#playersList img'),coach=w.document.querySelector('#coachesList img');
  assert.equal(w.document.getElementById('roster-tab-0').textContent,'Spelare (2)');
  assert.deepEqual([...observed],[anna,bo]);
  assert.deepEqual(calls,[]);
  callback([{target:anna,isIntersecting:true},{target:bo,isIntersecting:false}]);
  assert.deepEqual(calls,[['18','player','1']]);
  const search=w.document.getElementById('rosterNameSearch');
  search.value='Anna';search.dispatchEvent(new w.Event('input'));
  assert.equal(observed.has(bo),false);
  callback([{target:bo,isIntersecting:true}]);
  assert.equal(calls.length,1);
  search.value='';search.dispatchEvent(new w.Event('input'));
  w.document.getElementById('roster-tab-1').click();
  assert.deepEqual([...observed],[coach]);
  callback([{target:coach,isIntersecting:true}]);
  assert.deepEqual(calls,[['18','player','1'],['18','coach','3']]);
 }finally{w.close();}
});
