// Shared training client: only confirmed attendance IDs, never image/OCR data.
(() => {
  const mergeRoot=typeof document!=='undefined'&&document.currentScript?.src?new URL('./',document.currentScript.src):null;
  const concurrency=()=>import(new URL('concurrency-merge.mjs?v='+encodeURIComponent(window.NSK_VERSION||'1'),mergeRoot));
  let imageOcrLoad;
  function loadImageOcr(version){
    if(window.Tesseract?.createWorker)return Promise.resolve(true);
    if(imageOcrLoad)return imageOcrLoad;
    let script;
    const pending=new Promise(resolve=>{
      script=document.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/tesseract.js@'+version+'/dist/tesseract.min.js';
      script.onload=()=>resolve(Boolean(window.Tesseract?.createWorker));
      script.onerror=()=>resolve(false);
      document.head.appendChild(script);
    });
    imageOcrLoad=pending.then(loaded=>{
      imageOcrLoad=null;
      script.onload=script.onerror=null;
      if(!loaded)script.remove();
      return loaded;
    });
    return imageOcrLoad;
  }
  function warmImageOcr(version,images,{single=false}={}){
    // Only fetch the library: do not read, upload or process the selected image.
    const count=Array.from(images||[]).filter(file=>
      file.type.startsWith('image/')||(!file.type&&/\.(png|jpe?g|webp|heic|heif)$/i.test(file.name))).length;
    if(count&&(!single||count===1))void loadImageOcr(version).catch(()=>{});
  }
  const base=()=>String(window.APP_CONFIG?.API_URL||'https://nsk-api.peter-hasselberg.workers.dev').replace(/\/$/,'');
  async function fetchJson(url,options){
    try{
      const signal=typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'?AbortSignal.timeout(15000):undefined;
      const response=await fetch(url,{...options,...(signal?{signal}:{})});
      let data;
      try{data=await response.json();}
      catch(error){
        if(['AbortError','TimeoutError'].includes(error.name))throw error;
        if(response.ok)throw Error('Svaret kunde inte läsas. Åtgärden kan inte bekräftas. Läs om sidan innan du försöker igen.');
        data={};
      }
      if(response.ok&&(!data||typeof data!=='object'))throw Error('Svaret kunde inte läsas. Åtgärden kan inte bekräftas. Läs om sidan innan du försöker igen.');
      return {response,data};
    }catch(error){
      if(['AbortError','TimeoutError'].includes(error.name))throw Error('Anropet tog för lång tid. Kontrollera anslutningen och läs om innan du försöker spara igen.');
      throw error;
    }
  }
  let teamId;
  let cachedTeamName;
  let cachedTeamToken;
  let pendingTeam=null;
  function resolveTeam(){
    const key=JSON.stringify([Auth.activeTeam(),Auth.getToken()]);
    if(pendingTeam?.key===key)return pendingTeam.promise;
    const promise=loadTeam();const entry={key,promise};pendingTeam=entry;
    const clear=()=>{if(pendingTeam===entry)pendingTeam=null;};promise.then(clear,clear);
    return promise;
  }
  async function loadTeam(){
    const activeTeam=Auth.activeTeam();
    if(!activeTeam)throw Error('Välj ett lag');
    const token=Auth.getToken();
    if(!token)throw Error('Logga in först');
    if(teamId&&cachedTeamName===activeTeam&&cachedTeamToken===token)return teamId;
    teamId=undefined;
    const {response:r,data}=await fetchJson(base()+'/api/lag',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    if(!r.ok)throw Error('Lag kunde inte hämtas');
    if(Auth.activeTeam()!==activeTeam||Auth.getToken()!==token)throw Error('Inloggningen eller lagvalet ändrades. Försök igen.');
    const teams=Array.isArray(data.results)?data.results:Array.isArray(data)?data:[];
    const matches=teams.filter(t=>t.Namn===activeTeam&&String(t['Säsong'])==='2026');
    if(matches.length!==1)throw Error('Lagkopplingen kunde inte verifieras');
    teamId=String(matches[0].id);
    cachedTeamName=activeTeam;
    cachedTeamToken=token;
    return teamId;
  }
  const captureSession=()=>({token:Auth.getToken(),team:Auth.activeTeam()});
  function assertSession(session){
    if(Auth.getToken()!==session.token||Auth.activeTeam()!==session.team)throw Error('Inloggningen eller lagvalet ändrades. Försök igen.');
  }
  async function request(date,payload){
    const session=captureSession();
    const team=await resolveTeam();
    assertSession(session);
    const url=base()+'/api/training?team_id='+encodeURIComponent(team)+(date?'&date='+encodeURIComponent(date):'');
    const headers={Authorization:'Bearer '+session.token};
    if(payload!==undefined)headers['Content-Type']='application/json';
    const {response,data}=await fetchJson(url,{method:payload===undefined?'GET':'PUT',headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store'});
    assertSession(session);
    if(!response.ok)throw Object.assign(Error(response.status===409?data.error||'Träningen ändrades av en annan ledare. Dina val finns kvar.':data.error||'Träningen kunde inte sparas.'),{status:response.status});
    if(data.ok!==true||(payload!==undefined&&(!Number.isSafeInteger(data.revision)||data.revision<1)))throw Error('Sparningen kan inte bekräftas. Läs om träningen innan du försöker igen.');
    if(payload!==undefined){window.NSKViewCache?.clear();try{sessionStorage.removeItem('nsk_view_cache_v1');}catch{}}
    return data;
  }
  async function listWithTeam(){
    const session=captureSession();
    const id=await resolveTeam();
    assertSession(session);
    const data=await request();
    assertSession(session);
    return {teamId:String(id),sessions:Array.isArray(data.sessions)?data.sessions:[]};
  }
  async function remove(date,revision){
    const session=captureSession();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isSafeInteger(revision)||revision<1)
      throw Error('Träningen behöver läsas om innan den kan tas bort.');
    const id=await resolveTeam();
    assertSession(session);
    const {response,data}=await fetchJson(base()+'/api/training?team_id='+encodeURIComponent(id)+'&date='+encodeURIComponent(date)+'&revision='+revision,{
      method:'DELETE',headers:{Authorization:'Bearer '+session.token},cache:'no-store'
    });
    assertSession(session);
    if(!response.ok)throw Error(response.status===409?'Träningen har ändrats eller tagits bort av någon annan. Ladda om sidan.':data.error||'Träningen kunde inte tas bort.');
    if(data.ok!==true||data.deleted!==true)throw Error('Borttagningen kan inte bekräftas. Läs om träningen innan du försöker igen.');
    window.NSKViewCache?.clear();try{sessionStorage.removeItem('nsk_view_cache_v1');}catch{}
    return data;
  }
  async function roster(kind){
    const session=captureSession();
    if(!['spelare','tranare'].includes(kind))throw Error('Ogiltig trupptyp');
    const id=await resolveTeam();
    assertSession(session);
    const token=session.token;
    const result=[];
    for(let page=1;page<=100;page++){
      const {response,data}=await fetchJson(base()+'/api/'+kind+'?page='+page+'&size=200&team_id='+encodeURIComponent(id),{
        headers:{Authorization:'Bearer '+token},cache:'no-store'
      });
      if(!response.ok)throw Error('Kunde inte hämta '+(kind==='spelare'?'spelare':'tränare')+': '+response.status);
      assertSession(session);
      if(!data.ok||!Array.isArray(data.results))throw Error('Ogiltigt truppsvar');
      for(const person of data.results){
        const teams=Array.isArray(person.Lag)?person.Lag:[];
        if(!teams.some(team=>String(typeof team==='object'?team.id:team)===id))continue;
        result.push({id:person.id,full_name:person.Namn,team_id:id});
      }
      if(!data.next)return result.sort((a,b)=>String(a.full_name||'').localeCompare(String(b.full_name||''),'sv'));
    }
    throw Error('För många sidor i truppsvaret');
  }
  async function loadStaff(){
    const session=captureSession();
    const id=await resolveTeam();
    assertSession(session);
    const {response,data}=await fetchJson(base()+'/api/lagpersonal?team_id='+encodeURIComponent(id),{headers:{Authorization:'Bearer '+session.token},cache:'no-store'});
    assertSession(session);
    if(!response.ok||!data.ok)throw Error('Lagpersonal kunde inte hämtas');
    return data.results||[];
  }
  let pendingStaff=null;
  function readStaff(){
    const key=JSON.stringify(captureSession());
    if(pendingStaff?.key===key)return pendingStaff.promise;
    const promise=loadStaff(),entry={key,promise};pendingStaff=entry;
    const clear=()=>{if(pendingStaff===entry)pendingStaff=null;};promise.then(clear,clear);
    return promise;
  }
  async function listLeaders(){
    const session=captureSession(),people=await readStaff();assertSession(session);
    return people.filter(person=>['leader','Lagledare'].includes(person.role)).map(person=>({id:String(person.id),full_name:person.name}));
  }
  async function listEquipment(){
    const session=captureSession(),people=await readStaff();
    assertSession(session);
    const coaches=people.some(p=>p.coach_id)?await roster('tranare'):[];
    assertSession(session);
    return people.filter(person=>['equipment','Materialförvaltare'].includes(person.role)).map(person=>({id:String(person.id),coach_id:person.coach_id,full_name:coaches.find(c=>Number(c.id)===Number(person.coach_id))?.full_name||person.name})).sort((a,b)=>a.full_name.localeCompare(b.full_name,'sv'));
  }
  async function calendarTrainings(){
    const session=captureSession();
    if(Auth.activeTeam()!=='NSK Team 18')return [];
    const id=await resolveTeam();
    assertSession(session);
    const {response,data}=await fetchJson(base()+'/api/training?team_id='+encodeURIComponent(id)+'&action=svenskalag-saved&training_history=1',{headers:{Authorization:'Bearer '+session.token},cache:'no-store'});
    if(!response.ok)throw Error('Kalendern kunde inte hämtas');
    assertSession(session);
    return (Array.isArray(data.items)?data.items:[]).filter(item=>item.type==='training');
  }
  function upcomingDates(items,now=new Date()){
    const dates=new Map();
    for(const item of items){
      if(item.type!=='training'||!/^\d{4}-\d{2}-\d{2}$/.test(item.date))continue;
      const start=item.startTime||item.start_time||item.start||'',end=item.endTime||item.end_time||item.end||'';
      if(window.NSKTrainingCards.finished(item.date,[start,end].filter(Boolean).join('–'),now))continue;
      const labels=dates.get(item.date)||[];
      const detail=[start,item.hall||item.place].filter(Boolean).join(' ');
      if(detail&&!labels.includes(detail))labels.push(detail);
      dates.set(item.date,labels);
    }
    return [...dates].sort(([a],[b])=>a.localeCompare(b)).map(([date,details])=>({date,label:date+(details.length?' · '+details.join(' / '):'')}));
  }
  async function calendarHall(date){
    const session=captureSession();
    if(Auth.activeTeam()!=='NSK Team 18')return '';
    const id=await resolveTeam();
    assertSession(session);
    const {response,data}=await fetchJson(base()+'/api/training?team_id='+encodeURIComponent(id)+'&action=svenskalag-saved',{headers:{Authorization:'Bearer '+session.token},cache:'no-store'});
    if(!response.ok)throw Error('Kalendern kunde inte hämtas');
    assertSession(session);
    const halls=new Set((Array.isArray(data.items)?data.items:[]).filter(item=>item.type==='training'&&item.date===date).map(item=>{
      const hall=String(item.hall||item.place||'').trim().toLocaleLowerCase('sv-SE');
      return /^(lilla hallen|lilla ishallen)$/.test(hall)?'Lilla Hallen':/^(stora hallen|stora ishallen)$/.test(hall)?'Stora hallen':'';
    }));
    return halls.size===1?[...halls][0]:'';
  }
  window.SharedTraining={loadImageOcr,warmImageOcr,listLeaders,listWithTeam,snapshotSession:async data=>(await concurrency()).trainingSnapshot(data),mergeDraft:async(base,desired,current)=>(await concurrency()).mergeTraining(base,desired,current,true),listEquipment,upcomingDates,calendarTrainings,calendarHall,list:()=>request(),get:date=>request(date),save:(date,data)=>request(date,data),remove,
    listPlayers:()=>roster('spelare'),listCoaches:()=>roster('tranare')};
})();
