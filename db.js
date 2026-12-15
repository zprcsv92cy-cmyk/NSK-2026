// NSK-2026: Baserow adapter with separate match-code authorization.
window.DB = (() => {
  const API = window.APP_CONFIG?.API_URL || 'https://nsk-api.peter-hasselberg.workers.dev';
  const failWrite = async () => { throw new Error('Funktionen är ännu inte aktiverad.'); };
  const id = x => x == null ? null : Number(x);
  const linked = x => Array.isArray(x) ? x.map(v => Number(typeof v === 'object' ? v.id : v)).filter(Number.isFinite) : [];
  const first = x => linked(x)[0] ?? null;
  const num = (x,d=0) => Number.isFinite(Number(x)) && x !== '' && x != null ? Number(x) : d;
  const positive = x => Number.isSafeInteger(Number(x)) && Number(x) > 0;
  // Enabled only after the Worker and personal login are verified together.
  const scopedRosterEnabled = () => window.APP_CONFIG?.REQUIRE_SCOPED_ROSTER_READS === true;
  function rosterReadOptions(team) {
    if (!scopedRosterEnabled()) return { suffix: '', headers: {} };
    const token = window.Auth?.getToken?.();
    if (!token || !positive(team)) throw new Error('Personlig inloggning och lagval krävs för Truppen');
    return { suffix: '&team_id=' + encodeURIComponent(team), headers: { Authorization: 'Bearer ' + token } };
  }
  // Separate rollout flag: requires the matching Worker routes to be deployed first.
  // Disabled by default to preserve current production behavior.
  const scopedCollectionsEnabled = () => window.APP_CONFIG?.REQUIRE_SCOPED_COLLECTION_READS === true;
  const scopedCollectionTables = new Set(['poolspel','matchkonfiguration','laguppstallningar','bytesschema','spelaretranare']);
  function collectionReadOptions(table, team) {
    if (!scopedCollectionsEnabled() || !scopedCollectionTables.has(table))
      return { suffix: '', headers: {} };
    const token = window.Auth?.getToken?.();
    if (!token || !positive(team))
      throw new Error('Personlig inloggning och lagval krävs för poolspel och matcher');
    return { suffix: '&team_id=' + encodeURIComponent(team),
      headers: { Authorization: 'Bearer ' + token } };
  }
  const pendingReads = new Map();
  const snapshotReads=new Map();let snapshotUsers=0,readEpoch=0;
  async function withReadSnapshot(read){snapshotUsers++;try{return await read();}finally{if(!--snapshotUsers)snapshotReads.clear();}}
  function invalidateReads(){readEpoch++;snapshotReads.clear();pendingReads.clear();}
  function rows(table, team = null, personalTeamRead = false,scope={}) {
    const key=JSON.stringify([table,team,personalTeamRead,window.Auth?.getToken?.()||null,readEpoch,scope]);
    if(snapshotUsers&&snapshotReads.has(key))return snapshotReads.get(key);
    if(pendingReads.has(key))return pendingReads.get(key);
    const pending=loadRows(table,team,personalTeamRead,scope);
    pendingReads.set(key,pending);
    if(snapshotUsers)snapshotReads.set(key,pending);
    const clear=()=>{if(pendingReads.get(key)===pending)pendingReads.delete(key);};
    pending.then(clear,clear);
    return pending;
  }
  async function loadRows(table, team = null, personalTeamRead = false,scope={},signal) {
    let all=[],page=1;
    const scoped = personalTeamRead && (
      scopedRosterEnabled() || scopedCollectionsEnabled() ||
      window.APP_CONFIG?.REQUIRE_SCOPED_TEAM_READS === true
    )
      ? (() => {
          const token = window.Auth?.getToken?.();
          if (!token) throw new Error('Personlig inloggning krävs för laghämtning');
          return { suffix: '', headers: { Authorization: 'Bearer ' + token } };
        })()
      : ['spelare','tranare'].includes(table)
        ? rosterReadOptions(team)
        : collectionReadOptions(table, team);
    while (true) {
      const filter=Object.entries(scope).map(([key,value])=>encodeURIComponent(key)+'='+encodeURIComponent(value)).join('&');
      const response=await fetch(`${API}/api/${table}?page=${page}&size=200${scoped.suffix}${filter?'&'+filter:''}`,{cache:'no-store',headers:scoped.headers,...(signal?{signal}:{})});
      if (!response.ok) throw new Error(`API-fel för ${table}: ${response.status}`);
      const data=await response.json();
      if (!data.ok || !Array.isArray(data.results)) throw new Error(`Ogiltigt API-svar för ${table}`);
      all.push(...data.results);
      if (!data.next) return all;
      if (++page > 100) throw new Error('För många sidor i API-svaret');
    }
  }
  const teamId=async(readRows=rows)=>{const selected='NSK Team 18';if(!window.Auth?.getToken?.() && (scopedRosterEnabled() || scopedCollectionsEnabled() || window.APP_CONFIG?.REQUIRE_SCOPED_TEAM_READS === true))throw new Error('Personlig inloggning krävs för NSK Team 18');const matches=(await readRows('lag', null, true)).filter(r=>r.Namn===selected && String(r['Säsong'])==='2026');if(matches.length!==1)throw new Error('Lagkopplingen kunde inte verifieras');return matches[0].id};
  async function listPlayers(){const t=await teamId();return (await rows('spelare',t)).filter(r=>linked(r.Lag).includes(t)).map(r=>({id:r.id,full_name:r.Namn,team_id:t})).sort((a,b)=>a.full_name.localeCompare(b.full_name,'sv'))}
  async function listCoaches(){const t=await teamId();return (await rows('tranare',t)).filter(r=>linked(r.Lag).includes(t)).map(r=>({id:r.id,full_name:r.Namn,team_id:t})).sort((a,b)=>a.full_name.localeCompare(b.full_name,'sv'))}
  // New protected staff writes use Swedish role names, while existing UI selectors use stable English keys.
  const staffRoles = Object.freeze({ leader: 'Lagledare', fitness: 'Fysansvarig', equipment: 'Materialförvaltare' });
  async function loadStaff(team) {
    const scoped=rosterReadOptions(team);
    const response=await fetch(`${API}/api/lagpersonal?team_id=${team}`,{cache:'no-store',headers:scoped.headers});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(data.error||'Kunde inte hämta lagpersonal');
    return data.results||[];
  }
  async function listStaff(role){
    const t=await teamId();
    const key=JSON.stringify(['lagpersonal',t,window.Auth?.getToken?.()||null]);
    if(!pendingReads.has(key)){
      const pending=loadStaff(t);pendingReads.set(key,pending);
      const clear=()=>{if(pendingReads.get(key)===pending)pendingReads.delete(key);};
      pending.then(clear,clear);
    }
    const staff=await pendingReads.get(key);
    return staff.filter(r=>r.role===role||r.role===staffRoles[role]).map(r=>({id:r.id,full_name:r.name,team_id:t})).sort((a,b)=>a.full_name.localeCompare(b.full_name,'sv'));
  }
  async function addEquipmentCoach(coachId){const t=await teamId();const data=await adminRequest('/api/lagpersonal/coach?team_id='+t,'POST',{coach_id:Number(coachId)});return data.row;}
  async function writeStaff(method,role,rowId,name){const personal=window.APP_CONFIG?.REQUIRE_PERSONAL_ROSTER_WRITES===true;const selected=personal?window.Auth?.activeTeam?.():null;const t=await teamId();if(personal&&(!selected||window.Auth?.activeTeam?.()!==selected))throw new Error('Lagvalet ändrades. Välj lag och försök igen.');if(!staffRoles[role])throw new Error('Ogiltig funktion för lagpersonal');const writeRole=window.APP_CONFIG?.REQUIRE_PERSONAL_ROSTER_WRITES===true?staffRoles[role]:role;const data=await adminRequest(`/api/lagpersonal?team_id=${t}`,method,{id:rowId||undefined,role:writeRole,name:String(name||'').trim()});return data.row}
  async function readPoolRemovalStates(t){
    const response=await fetch(API+'/api/training?team_id='+encodeURIComponent(t)+'&action=pool-removal-state',{headers:{Authorization:'Bearer '+window.Auth.getToken()},cache:'no-store'});
    if(!response.ok)throw Error('Poolspelens status kunde inte hämtas. Försök igen.');
    const data=await response.json();return new Map((data.states||[]).map(s=>[String(s.poolId),s]));
  }
  const normalizePool=(r,t,state)=>({id:r.id,team_id:t,removed:state?.removed===true,schedule_edited:state?.scheduleEdited===true,removedPermanent:state?.permanent===true,pending_matches:r.nsk_pending_matches||[],deleting:!!r.nsk_deleting,calendar_imported:!!r.nsk_calendar_imported,tracksPlay:r.nsk_tracks_play===true,title:r.Namn,place:r.Plats,hall:r.Ishall||"",pool_date:r.Datum,active:r.Aktiv!==false&&(typeof r.Status === 'object' ? r.Status?.value : r.Status) !== 'Avslutat',status:(typeof r.Status === 'object' ? r.Status?.value : r.Status) || 'Planerat',teams:num(r['Antal lag']),matches:num(r['Antal matcher']),players_on_field:num(r['Spelare på plan']),periods:num(r.Perioder),period_time:num(r.Periodtid),sub_time:num(r.Bytestid)});
  async function listPools({statsTracking=false}={}){const t=await teamId();const [states,poolRows]=await Promise.all([window.APP_CONFIG?.POOL_REMOVAL_STATE_ENABLED===true?readPoolRemovalStates(t):Promise.resolve(new Map()),rows('poolspel',t,false,statsTracking?{stats_tracking:1}:{})]);return poolRows.filter(r=>linked(r.Lag).includes(t)).map(r=>normalizePool(r,t,states.get(String(r.id)))).sort((a,b)=>String(b.pool_date||'').localeCompare(String(a.pool_date||'')))}
  async function getPool(poolId){return (await listPools()).find(r=>String(r.id)===String(poolId))||null}
  async function getPoolMaterial(poolId){const response=await fetch(API+'/api/poolspel/'+poolId+'/material',{headers:{Authorization:'Bearer '+window.Auth.getToken()},cache:'no-store'});const data=await response.json();if(!response.ok||!data.ok)throw Error(data.error||'Materialvalet kunde inte hämtas');return data;}
  async function savePoolMaterial(poolId,staffIds,revision){return adminRequest('/api/poolspel/'+poolId+'/material','PUT',{staff_ids:staffIds,revision});}
  async function assertMatchReady(poolId,lagNo,matchNo){const pool=await getPool(poolId);if(!pool||pool.active===false)throw Error('Återöppna poolspelet innan matchen startas.');if(pool.pending_matches?.some(r=>Number(r.lag_no)===Number(lagNo)&&Number(r.match_no)===Number(matchNo)))throw Error('Uppställningen är inte färdigsparad. Spara den igen först.');const config=await getPoolTeamMatchConfig(poolId,lagNo,matchNo);if(!config?.goalie_player_id)throw Error('Spara målvakt och spelare för matchen först.');const [lineup,shifts]=await Promise.all([getLineup(config.id),listShiftSchema(poolId,lagNo,matchNo)]);const ids=new Set(lineup.filter(x=>x.person_type==='player').map(x=>Number(x.person_id)));if(!shifts.length||ids.size!==config.player_count||shifts.some(x=>!x.players_json.length||x.players_json.some(id=>!ids.has(Number(id)))))throw Error('Uppställning och bytesschema stämmer inte överens. Spara uppställningen igen.');}
  async function listPoolMatchPlan(poolId){const [pool,configs]=await Promise.all([getPool(poolId),listPoolTeamMatchConfigs(poolId)]);if(!pool)throw Error('Poolspelet saknas');if(pool.calendar_imported)return configs.filter(c=>c.lag_no<=pool.teams&&c.match_no<=pool.matches);return Array.from({length:pool.teams},(_,l)=>Array.from({length:pool.matches},(_,m)=>configs.find(c=>c.lag_no===l+1&&c.match_no===m+1)||{pool_id:Number(poolId),lag_no:l+1,match_no:m+1})).flat();}
  const concurrencyRoot=typeof document!=='undefined'&&document.currentScript?.src?new URL('./',document.currentScript.src):null;
  async function lineupBase(config,entries=[]){const {lineupSnapshot}=await import(new URL('concurrency-merge.mjs?v='+encodeURIComponent(window.NSK_VERSION||'1'),concurrencyRoot));return lineupSnapshot(config,entries);}
  async function readLineupBase(pool,lag,match){const config=await getPoolTeamMatchConfig(pool,lag,match);return lineupBase(config,config?.id?await getLineup(config.id):[]);}
  async function saveMatchInfo(payload){const base=payload.base||await readLineupBase(payload.pool_id,payload.lag_no,payload.match_no);return adminRequest('/api/poolspel/'+payload.pool_id+'/match-info','POST',{...payload,base});}
  const uncertainLineupSaves=new Map();
  const lineupUnconfirmed=()=>Object.assign(
    Error('Det går inte att bekräfta sparningen ännu. Dina val finns kvar. Tryck Spara för att kontrollera igen.'),
    {lineupUnconfirmed:true}
  );
  async function verifyLineupSave(config,token){
    const signal=typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(10000):undefined;
    const assertSession=()=>{
      if(window.Auth?.getToken?.()!==token)throw Error('Inloggningen ändrades.');
    };
    const read=(table,team,personal,scope)=>{assertSession();return loadRows(table,team,personal,scope,signal);};
    const poolId=config.pool_id,lag=config.lag_no,match=config.match_no;
    const team=await teamId(read);
    assertSession();
    const configs=(await read('matchkonfiguration',team,false,{pool_id:poolId})).filter(row=>
      linked(row.Poolspel).includes(Number(poolId))&&Number(row.Lagnummer)===Number(lag)&&Number(row.Matchnummer)===Number(match));
    if(configs.length>1)throw Error('Dubbla matchposter finns.');
    const row=configs[0]||null;
    const entries=row?(await read('laguppstallningar',team,false,{match_config_id:row.id})).filter(entry=>
      linked(entry.Matchkonfiguration).includes(Number(row.id))&&linked(entry.Poolspel).includes(Number(poolId))):[];
    // Only the pool-flow collection exposes in-progress/partial lineup saves.
    // Do not infer completion from an ordinary match snapshot or cached rows.
    const pool=(await read('poolspel',team)).find(pool=>Number(pool.id)===Number(poolId)&&linked(pool.Lag).includes(Number(team)));
    assertSession();
    if(!pool||!Array.isArray(pool.nsk_pending_matches)||pool.nsk_deleting||!normalizePool(pool,team).active)throw lineupUnconfirmed();
    const pending=pool.nsk_pending_matches.some(row=>Number(row.lag_no)===Number(lag)&&Number(row.match_no)===Number(match));
    const base=await lineupBase(row,entries);
    assertSession();
    return {row,base,count:entries.length,pending};
  }
  async function saveFullLineup(config,players,coaches,expected){
    const token=window.Auth?.getToken?.();
    const path='/api/poolspel/'+config.pool_id+'/lineup';
    const key=[config.pool_id,config.lag_no,config.match_no].join(':');
    let base=expected||await readLineupBase(config.pool_id,config.lag_no,config.match_no);
    const previous=uncertainLineupSaves.get(key);
    const entries=[...players.map((person_id,i)=>({person_type:'player',person_id,sort_order:i+1})),
      ...coaches.map((person_id,i)=>({person_type:'coach',person_id,sort_order:players.length+i+1}))];
    const desired=await lineupBase(config,entries);
    const same=(first,second)=>JSON.stringify(first)===JSON.stringify(second);
    const confirmed=(read,save)=>!read.pending&&!!read.row&&read.count===save.count&&same(read.base,save.desired);
    const asSaved=(row,base,recovered=false)=>({id:row.id,...config,base,recovered});
    const read=()=>verifyLineupSave(config,token).catch(()=>{throw lineupUnconfirmed();});
    if(previous&&previous.token===token){
      const current=await read();
      if(confirmed(current,previous)){
        base=current.base;
        invalidateReads();
        if(same(desired,previous.desired)){
          uncertainLineupSaves.delete(key);
          return asSaved(current.row,current.base,true);
        }
      } else if(!same(current.base,previous.base)||!same(base,previous.base)){
        // Preserve the draft and the original concurrency guard.
        throw Object.assign(Error('Den sparade versionen skiljer sig från dina val. Jämför innan du sparar.'),{status:409,lineupVerifiedConflict:true});
      }
    }
    const attempt={token,base,desired,count:entries.length};
    try{
      if(window.Auth?.getToken?.()!==token)throw Object.assign(Error('Inloggningen ändrades.'),{status:401});
      const result=await adminRequest(path,'POST',{config,players,coaches,base},{timeoutMs:15000});
      if(!result.row?.id)throw lineupUnconfirmed();
      uncertainLineupSaves.delete(key);
      return asSaved(result.row,result.base);
    }catch(error){
      const status=Number(error?.status);
      if(status>=400&&status<500&&status!==408)throw error;
      uncertainLineupSaves.set(key,attempt);
      const current=await read();
      if(confirmed(current,attempt)){
        uncertainLineupSaves.delete(key);invalidateReads();
        return asSaved(current.row,current.base,true);
      }
      // Never replay a possibly committed write during this save attempt.
      throw lineupUnconfirmed();
    }
  }
  const normalizeMatchConfigs=(configs,poolId)=>configs.filter(r=>first(r.Poolspel)==id(poolId)).map(r=>({id:r.id,pool_id:id(poolId),lag_no:num(r.Lagnummer,1),match_no:num(r.Matchnummer,1),start_time:r.Starttid||null,opponent:r.Motståndare||'',plan:r.Plan||'',player_count:num(r['Antal spelare']),goalie_player_id:first(r.Målvakt),players_on_field:linked(r['Spelare på plan'])})).sort((a,b)=>a.lag_no-b.lag_no||a.match_no-b.match_no);
  async function listPoolTeamMatchConfigs(poolId){return normalizeMatchConfigs(await rows('matchkonfiguration',await teamId(),false,{pool_id:poolId}),poolId)}
  async function listPoolMatchSummaries(poolIds){
    const wanted=new Set(poolIds.map(Number));
    const team=await teamId();
    const configs=await rows('matchkonfiguration',team);
    const grouped=new Map(poolIds.map(poolId=>[String(poolId),[]]));
    for(const r of configs){
      const poolId=first(r.Poolspel);if(!wanted.has(poolId))continue;
      grouped.get(String(poolId)).push({id:r.id,pool_id:poolId,lag_no:num(r.Lagnummer,1),match_no:num(r.Matchnummer,1),start_time:r.Starttid||null,opponent:r.Motståndare||'',plan:r.Plan||''});
    }
    for(const rows of grouped.values())rows.sort((a,b)=>a.lag_no-b.lag_no||a.match_no-b.match_no);
    return grouped;
  }

  async function readCalendarMatchReadiness(poolId){
    if(!positive(poolId))throw Error('Ogiltigt poolspel');
    const token=window.Auth?.getToken?.(),club=window.Auth?.activeTeam?.();
    const pool=await getPool(poolId);
    if(!pool||pool.active===false||pool.removed||pool.deleting)return {pool,configs:[],shifts:[]};
    const team=await teamId();
    const [configs,shifts]=await Promise.all([
      rows('matchkonfiguration',team,false,{pool_id:Number(poolId)}),
      rows('bytesschema',team,false,{pool_id:Number(poolId)})
    ]);
    if(token!==window.Auth?.getToken?.()||club!==window.Auth?.activeTeam?.())throw Error('Inloggningen eller lagvalet ändrades.');
    return {pool,configs:normalizeMatchConfigs(configs,poolId),shifts:shifts.filter(r=>first(r.Poolspel)===Number(poolId)).map(r=>({
      lag_no:num(r.Lagnummer),match_no:num(r.Matchnummer),shift_no:num(r.Bytenummer),period_no:num(r.Periodnummer),
      time_left:r['Tid kvar']||'',players_json:linked(r['Spelare på plan']),done:r.Genomfört===true
    }))};
  }

  async function getPoolTeamMatchConfig(poolId,lagNo,matchNo){return (await listPoolTeamMatchConfigs(poolId)).find(r=>r.lag_no==lagNo&&r.match_no==matchNo)||null}
  async function getPlayersOnField(poolId,lagNo,matchNo){const [players,configs]=await Promise.all([listPlayers(),listPoolTeamMatchConfigs(poolId)]);const row=configs.find(r=>r.lag_no==lagNo&&r.match_no==matchNo)||configs.find(r=>r.lag_no==lagNo&&r.match_no===1);return row?.players_on_field?.length?players.filter(p=>row.players_on_field.includes(p.id)):players}
  async function getTeamLineup(matchConfigId,team){return (await rows('laguppstallningar',team,false,{match_config_id:matchConfigId})).filter(r=>first(r.Matchkonfiguration)==id(matchConfigId)).map(r=>({id:r.id,pool_id:first(r.Poolspel),match_config_id:id(matchConfigId),person_type:(typeof r.Persontyp==='object'?r.Persontyp?.value:r.Persontyp)==='Spelare'?'player':(typeof r.Persontyp==='object'?r.Persontyp?.value:r.Persontyp)==='Tränare'?'coach':null,person_id:num(r['Person-ID']),sort_order:num(r.Sorteringsordning)})).filter(r=>r.person_id&&r.person_type).sort((a,b)=>a.sort_order-b.sort_order)}
  async function getLineup(matchConfigId){return getTeamLineup(matchConfigId,await teamId());}
  async function listUsedPlayersInPool(poolId,currentLagNo){
    const team=await teamId();
    const [configs,lineups]=await Promise.all([
      listPoolTeamMatchConfigs(poolId),
      rows('laguppstallningar',team,false,{pool_id:poolId})
    ]);
    const otherMatchIds=new Set(configs.filter(c=>c.lag_no!=currentLagNo).map(c=>id(c.id)));
    return [...new Set(lineups.filter(r=>
      first(r.Poolspel)===id(poolId) &&
      otherMatchIds.has(first(r.Matchkonfiguration)) &&
      (typeof r.Persontyp==='object'?r.Persontyp?.value:r.Persontyp)==='Spelare'
    ).map(r=>num(r['Person-ID'])).filter(Boolean))];
  }
  const normalizeMatchShifts=(shifts,poolId,lagNo,matchNo)=>shifts.filter(r=>first(r.Poolspel)==id(poolId)&&num(r.Lagnummer)==lagNo&&num(r.Matchnummer)==matchNo).map(r=>({id:r.id,pool_id:id(poolId),lag_no:num(r.Lagnummer),match_no:num(r.Matchnummer),shift_no:num(r.Bytenummer),period_no:num(r.Periodnummer),time_left:r['Tid kvar']||'',players_json:linked(r['Spelare på plan']),done:!!r.Genomfört})).sort((a,b)=>a.shift_no-b.shift_no);
  async function listShiftSchema(poolId,lagNo,matchNo,{fresh=false,timeoutMs}={}){
    const signal=timeoutMs&&typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(timeoutMs):undefined;
    const read=fresh?(table,team,personal,scope)=>loadRows(table,team,personal,scope,signal):rows;
    return normalizeMatchShifts(await read('bytesschema',await teamId(read),false,{pool_id:poolId,lag_no:lagNo,match_no:matchNo}),poolId,lagNo,matchNo);
  }
  let matchSnapshotUnavailableUntil=0;
  async function getMatchViewSnapshot(poolId,lagNo,matchNo,{includePool=true,includePoolState=true,timeoutMs}={}){
    const token=window.Auth?.getToken?.(), activeTeam=window.Auth?.activeTeam?.();
    const assertSession=()=>{
      if(window.Auth?.getToken?.()!==token||window.Auth?.activeTeam?.()!==activeTeam)
        throw Error('Inloggningen eller lagvalet ändrades. Försök igen.');
    };
    const selectConfig=configs=>configs.find(r=>r.lag_no==lagNo&&r.match_no==matchNo)||null;
    const fallback=async()=>{
      const [shifts,configs,pool]=await Promise.all([
        listShiftSchema(poolId,lagNo,matchNo),listPoolTeamMatchConfigs(poolId),includePool?getPool(poolId):null
      ]);
      assertSession();
      return {shifts,config:selectConfig(configs),configs,pool};
    };
    if(!scopedCollectionsEnabled()||Date.now()<matchSnapshotUnavailableUntil)
      return fallback();
    if(!token)throw Error('Personlig inloggning och lagval krävs för poolspel och matcher');
    const query=new URLSearchParams({pool_id:poolId,lag_no:lagNo,match_no:matchNo});
    if(includePool&&includePoolState&&window.APP_CONFIG?.POOL_REMOVAL_STATE_ENABLED===true)query.set('pool_state','1');
    const response=await fetch(API+'/api/match-view-snapshot?'+query,{cache:'no-store',headers:{Authorization:'Bearer '+token},...(timeoutMs && typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? {signal:AbortSignal.timeout(timeoutMs)} : {})});
    const unsupported=response.status===404||response.status===403&&
      (await response.clone().json().catch(()=>null))?.error==='Behörighetskontrollerad läsning krävs';
    assertSession();
    if(unsupported){
      matchSnapshotUnavailableUntil=Date.now()+60_000;
      return fallback();
    }
    if(!response.ok)throw Error('API-fel för matchuppgifterna: '+response.status);
    const data=await response.json();
    if(!data.ok||!Array.isArray(data.configs)||!Array.isArray(data.shifts)||
      !(data.pool===null||data.pool?.id!=null&&data.teamId!=null))
      throw Error('Ogiltigt API-svar för matchuppgifterna');
    assertSession();
    const configs=normalizeMatchConfigs(data.configs,poolId);
    return {
      shifts:normalizeMatchShifts(data.shifts,poolId,lagNo,matchNo),
      config:selectConfig(configs),configs,
      pool:!includePool||data.pool===null?null:normalizePool(data.pool,data.teamId,data.poolState)
    };
  }
  async function getSavedLineupShiftSource(poolId,lagNo,matchNo,{configId,team}={}){
    const token=window.Auth?.getToken?.(), activeTeam=window.Auth?.activeTeam?.();
    const sameSession=()=>window.Auth?.getToken?.()===token&&window.Auth?.activeTeam?.()===activeTeam;
    const assertSession=()=>{if(!sameSession())throw Error('Inloggningen eller lagvalet ändrades. Försök igen.');};
    // Both reads start after the write. Use its confirmed row and the formerly
    // resolved team only to read in parallel, not as the source of truth.
    // The lineup endpoint still authorizes the read independently.
    const snapshotRequest=getMatchViewSnapshot(poolId,lagNo,matchNo,{includePoolState:false});
    const canReadTogether=scopedCollectionsEnabled()&&positive(configId)&&positive(team);
    const parallelLineup=canReadTogether?
      getTeamLineup(configId,team).then(value=>({value}),error=>({error})):null;
    const {pool,config:sourceRow,shifts}=await snapshotRequest;
    assertSession();
    if(!pool||!sourceRow?.id)throw Error('Den sparade matchen kunde inte läsas. Försök igen.');
    let lineup=[];
    if(!shifts.some(row=>row.done)){
      if(parallelLineup&&sourceRow.id===configId&&pool.team_id===team){
        const result=await parallelLineup;
        if('error' in result)throw result.error;
        lineup=result.value;
      }else{
        lineup=positive(pool.team_id)?await getTeamLineup(sourceRow.id,pool.team_id):await getLineup(sourceRow.id);
      }
    }
    assertSession();
    return {pool,sourceRow,lineup,shifts};
  }
  // Målvaktsstatistik härleds från sparade matchkonfigurationer.
  // Endast matcher med en vald målvakt räknas; tomma statistikposter ignoreras.
  async function listGoalieStats(){
    const [pools, players] = await Promise.all([listPools(), listPlayers()]);
    const names = new Map(players.map(p => [Number(p.id), String(p.full_name || '').trim()]));
    const configsByPool = await Promise.all(pools.map(p => listPoolTeamMatchConfigs(p.id)));
    const matches = new Map();
    for (let i = 0; i < pools.length; i++) {
      for (const config of configsByPool[i]) {
        const name = names.get(Number(config.goalie_player_id));
        if (!name) continue;
        const matchId = `${pools[i].id}:${config.lag_no}:${config.match_no}`;
        matches.set(matchId, {goalie_name:name, match_id:matchId});
      }
    }
    return [...matches.values()];
  }
  async function listPlayerMatchStats(details=false){return withReadSnapshot(()=>listPlayerMatchStatsData(undefined,details===true));}
  async function listPoolSelectionStats(date,details=false){return withReadSnapshot(()=>listPlayerMatchStatsData(date,details===true));}
  async function listPlayerMatchStatsData(selectionDate,details=false){
    const team=await teamId();
    const [pools,players,configs,shifts]=await Promise.all([listPools({statsTracking:true}),listPlayers(),rows('matchkonfiguration',team),rows('bytesschema',team)]);
    const owned=new Map(pools.filter(p=>!p.deleting&&(!selectionDate||(!p.removed&&!p.removedPermanent&&p.pool_date&&p.pool_date<=selectionDate))).map(p=>[Number(p.id),p]));
    const result=new Map(players.map(p=>[Number(p.id),{id:Number(p.id),name:p.full_name,goalie_matches:0,player_matches:0}]));
    const key=r=>`${first(r.Poolspel)}:${num(r.Lagnummer,1)}:${num(r.Matchnummer,1)}`;
    const played=new Map(),poolsWithShifts=new Set();
    for(const r of shifts){
      const poolId=first(r.Poolspel);if(!owned.has(poolId))continue;
      poolsWithShifts.add(poolId);
      if(!r.Genomfört)continue;
      const k=key(r);if(!played.has(k))played.set(k,new Set());
      for(const id of linked(r['Spelare på plan']))played.get(k).add(Number(id));
    }
    const counted=new Set();
    for(const r of [...configs].sort((a,b)=>a.id-b.id)){
      const poolId=first(r.Poolspel),pool=owned.get(poolId),k=key(r);
      // Closing a tracked pool never turns its planned matches into played ones.
      // Keep the existing fallback for historical closed pools with no shift data.
      if(!pool||counted.has(k)||((pool.active||pool.tracksPlay||poolsWithShifts.has(poolId))&&!played.has(k)))continue;
      counted.add(k);
      const goalie=Number(first(r.Målvakt));
      function record(player,role){
        if(!result.has(player))return;
        const stats=result.get(player);
        stats[role]++;
        if(details)(stats.match_details||=[]).push({
          date:pool.pool_date||null,pool:pool.title||'',opponent:r.Motståndare||'',
          lag:num(r.Lagnummer,1),match:num(r.Matchnummer,1),role,
          basis:pool.active?'shifts':played.has(k)?'lineup':'legacy'
        });
        if(selectionDate&&(!stats.last_match||pool.pool_date>stats.last_match))stats.last_match=pool.pool_date;
      }
      record(goalie,'goalie_matches');
      const ids=pool.active?played.get(k):new Set(linked(r['Spelare på plan']).map(Number));
      for(const id of ids||[])if(id!==goalie)record(id,'player_matches');
    }
    return [...result.values()].map(r=>({...r,total_matches:r.goalie_matches+r.player_matches})).sort((a,b)=>b.total_matches-a.total_matches||b.player_matches-a.player_matches||a.name.localeCompare(b.name,'sv')||a.id-b.id);
  }
  async function listPlayerCoachMap(){const [map,players,coaches]=await Promise.all([rows('spelaretranare',await teamId()),listPlayers(),listCoaches()]);return map.map(r=>({id:r.id,player_name:players.find(p=>p.id===first(r.Spelare))?.full_name||'',coach_name:coaches.find(c=>c.id===first(r.Tränare))?.full_name||''})).filter(r=>r.player_name)}
  async function adminRequest(path,method,payload,{timeoutMs}={}){
    const personalPoolWrite = window.APP_CONFIG?.REQUIRE_PERSONAL_POOL_WRITES === true &&
      (/^\/api\/bytesschema\/retime$/.test(path) || /^\/api\/poolspel(?:\/\d+(?:\/(?:aktiv|match-info|lineup|material))?)?$/.test(path)) &&
      ['POST','PATCH','PUT','DELETE'].includes(method);
    const personalMatchWrite = window.APP_CONFIG?.REQUIRE_PERSONAL_MATCH_WRITES === true &&
      (/^\/api\/matchkonfiguration(?:\/\d+)?$/.test(path) ||
       /^\/api\/laguppstallningar\/\d+$/.test(path)) &&
      ['POST','PATCH'].includes(method);
    const personalRosterWrite = window.APP_CONFIG?.REQUIRE_PERSONAL_ROSTER_WRITES === true &&
      (/^\/api\/(?:spelare|tranare)(?:\/\d+)?$/.test(path) || /^\/api\/lagpersonal(?:\/coach)?\?team_id=\d+$/.test(path)) &&
      ['POST','PATCH','DELETE'].includes(method);
    const shiftPlanning = /^\/api\/poolspel\/\d+\/(?:shift-swap|match-start)$/.test(path) && method==='POST';
    const personalWrite = personalPoolWrite || personalMatchWrite || personalRosterWrite || shiftPlanning;
    // Legacy player/coach writes target Team 18; fail closed if a different team is active.
    if (personalRosterWrite && /^\/api\/(?:spelare|tranare)(?:\/\d+)?$/.test(path) &&
        window.Auth?.activeTeam?.() !== 'NSK Team 18')
      throw new Error('Välj NSK Team 18 för att ändra spelare eller tränare.');
    const personalToken = personalWrite ? window.Auth?.getToken?.() : null;
    const token = personalToken;
    if(!token)throw new Error(personalPoolWrite ? 'Personlig inloggning krävs för att ändra poolspel.' :
      personalMatchWrite ? 'Personlig inloggning krävs för match och laguppställning.' :
      personalRosterWrite ? 'Personlig inloggning krävs för att ändra truppen.' : 'Personlig inloggning krävs för att spara.');
    if (personalRosterWrite) {
      const team = window.Auth?.activeTeam?.();
      if (!team || typeof window.Auth?.checkTeamFeature !== 'function' ||
          !await window.Auth.checkTeamFeature('roster', team))
        throw new Error('Saknar personlig behörighet att ändra truppen för valt lag.');
      // Permission verification is asynchronous; abort if the user changed teams meanwhile.
      if (window.Auth?.activeTeam?.() !== team)
        throw new Error('Lagvalet ändrades. Välj lag och försök igen.');
    }
    const signal=timeoutMs&&typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(timeoutMs):undefined;
    const response=await fetch(`${API}${path}`,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(payload),...(signal?{signal}:{})});
    let data;try{data=await response.json()}catch{throw Object.assign(Error('Ogiltigt svar från servern'),{status:response.status})}
    if(!response.ok||!data.ok)throw Object.assign(Error(data.error||'Kunde inte spara'),{status:response.status});
    invalidateReads();window.NSKViewCache?.clear();try{sessionStorage.removeItem('nsk_view_cache_v1');}catch{}
    return data;
  }
  async function writeName(table,method,rowId,name){return (await adminRequest(`/api/${table}${rowId?'/'+encodeURIComponent(rowId):''}`,method,{name:String(name||'').trim()})).row}
  async function updatePoolTeams(poolId,teams){
    const pool=await getPool(poolId);
    if(!pool||pool.active===false)throw new Error('Välj ett aktivt poolspel.');
    const payload={};
    for(const key of ['title','place','hall','pool_date','matches','players_on_field','periods','period_time','sub_time'])payload[key]=pool[key];
    return updatePool(poolId,{...payload,teams:Number(teams),status:'Aktiv'});
  }
  async function writePool(method,rowId,payload){return (await adminRequest(`/api/poolspel${rowId?'/'+encodeURIComponent(rowId):''}`,method,payload)).row}
  const addPool=payload=>writePool('POST',null,payload);
  const updatePool=(rowId,payload)=>writePool('PATCH',rowId,payload);
  const updatePoolActive=(rowId,active)=>adminRequest(`/api/poolspel/${encodeURIComponent(rowId)}/aktiv`,'PATCH',{active});
  const addPlayer=name=>writeName('spelare','POST',null,name);
  const updatePlayer=(rowId,name)=>serialWrite(()=>writeName('spelare','PATCH',rowId,name));
  const addCoach=name=>writeName('tranare','POST',null,name);
  const updateCoach=(rowId,name)=>serialWrite(()=>writeName('tranare','PATCH',rowId,name));
  let pending=Promise.resolve();
  function serialWrite(fn){const next=pending.catch(()=>{}).then(fn);pending=next.catch(()=>{});return next}
  async function saveCalendarMatchSchedule(payload){
    return serialWrite(async()=>{
      const poolId=id(payload.pool_id),lagNo=id(payload.lag_no),matchNo=id(payload.match_no);
      const pool=await getPool(poolId);if(pool?.schedule_edited)throw Error('Matchschemat är manuellt redigerat och skyddat från import.');
      const start=String(payload.start_time||''),opponent=String(payload.opponent||'').trim();
      if(![poolId,lagNo,matchNo].every(positive) || (start !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(start)) || !opponent || opponent.length>150)
        throw new Error('Ogiltig kalendermatch');
      if(window.APP_CONFIG?.REQUIRE_PERSONAL_MATCH_WRITES!==true)
        throw new Error('Personlig matchbehörighet måste vara aktiverad');
      // Servern verifierar medlemskap och matchbehörighet och nekar dubbletter.
      return (await adminRequest('/api/matchkonfiguration','POST',{
        pool_id:poolId,lag_no:lagNo,match_no:matchNo,start_time:start || null,
        opponent,plan:String(payload.plan||'Plan 1').slice(0,80),schedule_only:true
      })).row;
    });
  }
  async function savePoolTeamMatchConfig(payload){
    return serialWrite(async()=>{
      const poolId=id(payload.pool_id),lagNo=id(payload.lag_no),matchNo=id(payload.match_no);
      const goalie=id(payload.goalie_player_id);
      const players=(payload.players_on_field||[]).map(Number);
      const emptyDraft=payload.player_count==null && goalie==null && Array.isArray(payload.players_on_field) && players.length===0;
      if(![poolId,lagNo,matchNo,...(emptyDraft?[]:[goalie]),...players].every(positive))throw new Error('Ogiltiga ID:n i matchkonfiguration');
      const old=await getPoolTeamMatchConfig(poolId,lagNo,matchNo);
      const path=old?`/api/matchkonfiguration/${old.id}`:'/api/matchkonfiguration';
      const data=await adminRequest(path,old?'PATCH':'POST',{...payload,pool_id:poolId,lag_no:lagNo,match_no:matchNo,goalie_player_id:goalie,players_on_field:players});
      return {id:data.row.id,...payload};
    });
  }
  async function saveLineup(configId,players,coaches){
    return serialWrite(async()=>{
      if(!positive(configId)||![...players,...coaches].every(positive))throw new Error('Ogiltiga ID:n i laguppställningen');
      return adminRequest(`/api/laguppstallningar/${Number(configId)}`,'POST',{players:players.map(Number),coaches:coaches.map(Number)});
    });
  }
  // Coach selection always uses the personal account.
  async function getCoachSelection(poolId,lagNo,matchNo){
    const token=window.Auth?.getToken?.();
    if(!token)throw new Error('Personlig inloggning krävs för tränarval.');
    const params=new URLSearchParams({pool_id:String(poolId),lag_no:String(lagNo),match_no:String(matchNo)});
    const response=await fetch(`${API}/api/coach-selection?${params}`,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.ok)throw new Error(data.error||'Kunde inte hämta tränarval');
    return {coach_ids:Array.isArray(data.coach_ids)?data.coach_ids.map(Number):[],saved:!!data.saved};
  }
  async function saveCoachSelection(poolId,lagNo,matchNo,coachIds){
    const payload={pool_id:Number(poolId),lag_no:Number(lagNo),match_no:Number(matchNo),
      coach_ids:[...new Set(coachIds.map(Number))]};
    const token=window.Auth?.getToken?.();
    if(!token)throw new Error('Personlig inloggning krävs för att spara tränarval.');
    const response=await fetch(`${API}/api/coach-selection`,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify(payload)
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.ok)throw new Error(data.error||'Kunde inte spara tränarval');
    return data;
  }
  // Shift writes require a verified personal session.
  async function shiftSaveRequest(payload){
    const token=(window.Auth?.getSession?.() ? window.Auth.getToken() : null);
    if(!token)throw new Error('Personlig inloggning krävs för byten.');
    const response=await fetch(`${API}/api/bytesschema/save`,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify(payload)
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.ok)throw new Error(data.error||'Kunde inte spara bytesschema');
    return data;
  }
  async function saveShiftSchema(poolId,lagNo,matchNo,shifts){
    return serialWrite(async()=>{
      const payload={pool_id:Number(poolId),lag_no:Number(lagNo),match_no:Number(matchNo),shifts:shifts.map(s=>({period_no:Number(s.period_no),time_left:String(s.time_left),players:s.players.map(Number)}))};
      // Uppdatera ett byte per Worker-anrop; återuppta säkert efter avbrott.
      for(let attempt=0;attempt<100;attempt++){
        const result=await shiftSaveRequest(payload);
        if(!result.cleanup_pending){
          if(Number(result.count) !== shifts.length) throw new Error(`Workern rapporterade ${result.count} sparade byten, men ${shifts.length} förväntades. Kontrollera Baserow innan nytt försök.`);
          return result;
        }
      }
      throw new Error('Uppdateringen tog för många omgångar. Kontrollera sparade byten innan nytt försök.');
    });
  }
  let shiftSwapCapability;
  async function hasPoolShiftSwap(){
    if(!shiftSwapCapability)shiftSwapCapability=fetch(API+'/api/poolspel/1/shift-swap',{cache:'no-store'})
      .then(async r=>r.ok&&(await r.json()).feature==='pool-shift-swap-v1').catch(()=>false)
      .then(ok=>{if(!ok)shiftSwapCapability=null;return ok;});
    return shiftSwapCapability;
  }
  function poolShiftSwap(poolId,lagNo,payload){
    if (!/^[1-9]\d*$/.test(String(poolId))) throw Error('Välj först ett poolspel.');
    const run=()=>adminRequest('/api/poolspel/'+poolId+'/shift-swap','POST',{lag_no:Number(lagNo),...payload},{timeoutMs:20000});
    return payload.mode==='save'?serialWrite(run):run();
  }
  async function markPoolMatchStarted(poolId,lagNo,matchNo){
    return serialWrite(()=>adminRequest('/api/poolspel/'+Number(poolId)+'/match-start','POST',
      {lag_no:Number(lagNo),match_no:Number(matchNo)},{timeoutMs:12000}));
  }
  async function retimeShiftSchema(poolId,lagNo,matchNo){
    for(let attempt=0;attempt<100;attempt++){
      const result=await adminRequest('/api/bytesschema/retime','POST',{pool_id:Number(poolId),lag_no:Number(lagNo),match_no:Number(matchNo)});
      if(!result.pending)return result;
    }
    throw Error('Uppdateringen behöver fortsätta. Tryck Spara igen.');
  }
  async function deleteShiftSchema(poolId,lagNo,matchNo){
    return saveShiftSchema(poolId,lagNo,matchNo,[]);
  }
  // Completed shifts use the same personal authorization as the rest of the app.
  async function matchRequest(path,payload,{timeoutMs}={}){
    async function send(token){
      for(let attempt=0;attempt<100;attempt++){
      const response=await fetch(`${API}${path}`,{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(payload),...(timeoutMs && typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? {signal:AbortSignal.timeout(timeoutMs)} : {})});
      const data=await response.json().catch(()=>({}));
      if(response.status===409&&data.pending_retime===true)continue;
      if(!response.ok||!data.ok)throw Object.assign(new Error(data.error||'Kunde inte spara byte'),{status:response.status});
      invalidateReads();
      return data;
      }
      throw Error('Omräkningen behöver fortsätta. Tryck på bytet igen.');
    }
    const personalToken=(window.Auth?.getSession?.() ? window.Auth.getToken() : null);
    if(!personalToken)throw new Error('Personlig inloggning krävs för att checka byten.');
    return send(personalToken);
  }
  async function setShiftDone(poolId,lagNo,matchNo,shiftNo,done,knownRowId,options){
    if(Number.isSafeInteger(Number(knownRowId))&&Number(knownRowId)>0){
      return matchRequest(`/api/bytesschema/${Number(knownRowId)}/done`,{done:!!done},options);
    }
    return serialWrite(async()=>{
      const shifts=await listShiftSchema(poolId,lagNo,matchNo);
      const shift=shifts.find(s=>s.shift_no===Number(shiftNo));
      if(!shift)throw new Error('Bytet hittades inte');
      return matchRequest(`/api/bytesschema/${shift.id}/done`,{done:!!done},options);
    });
  }
  return {withReadSnapshot,invalidateReads,getMatchViewSnapshot,getSavedLineupShiftSource,listPlayers,listCoaches,listStaff,listPools,getPool,listPoolTeamMatchConfigs,getPoolTeamMatchConfig,getPlayersOnField,getLineup,listUsedPlayersInPool,listShiftSchema,listGoalieStats,listPlayerMatchStats,listPoolSelectionStats,listPlayerCoachMap,
    addPlayer,updatePlayer,deletePlayer:rowId=>serialWrite(()=>adminRequest(`/api/spelare/${encodeURIComponent(rowId)}`,'DELETE',{})),addCoach,updateCoach,deleteCoach:rowId=>serialWrite(()=>adminRequest(`/api/tranare/${encodeURIComponent(rowId)}`,'DELETE',{})),addEquipmentCoach,addStaff:(role,name)=>writeStaff('POST',role,null,name),updateStaff:(role,rowId,name)=>writeStaff('PATCH',role,rowId,name),deleteStaff:(role,rowId)=>writeStaff('DELETE',role,rowId,''),updatePoolTeams,addPool,updatePool,updatePoolActive,deletePool:async rowId=>{for(let i=0;i<100;i++){const result=await adminRequest('/api/poolspel/'+encodeURIComponent(rowId),'DELETE',{});if(result.deleted)return result;}throw Error('Raderingen behöver fortsätta. Tryck Ta bort igen.');},
    lineupBase,retimeShiftSchema,getPoolMaterial,savePoolMaterial,assertMatchReady,listPoolMatchPlan,saveMatchInfo,saveFullLineup:window.APP_CONFIG?.POOL_FLOW_ENABLED===true?saveFullLineup:undefined,listPoolMatchSummaries,readCalendarMatchReadiness,saveCalendarMatchSchedule,savePoolTeamMatchConfig,saveLineup,getCoachSelection,saveCoachSelection,saveShiftSchema,hasPoolShiftSwap,poolShiftSwap,markPoolMatchStarted,deleteShiftSchema,setShiftDone,savePlayerCoachMap:failWrite,subscribeTruppen:async()=>({unsubscribe(){}})};
})();
