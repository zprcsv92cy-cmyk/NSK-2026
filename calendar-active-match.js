// Confirm a live match from persisted shift data, not planned start time or stale session state.
(() => {
 const stockholm=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'});
 const day=()=>stockholm.format(new Date());
 const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
 const todayActive=(pool,today)=>!!pool&&positive(pool.id)&&pool.active!==false&&!pool.removed&&!pool.removedPermanent&&!pool.deleting&&String(pool.pool_date||'').slice(0,10)===today;
 function liveMatches(snapshot,today){
  const {pool,configs,shifts}=snapshot||{};
  if(!todayActive(pool,today)||!Array.isArray(configs)||!Array.isArray(shifts))return [];
  const checked=new Map();
  for(const s of shifts){
   if(!positive(s?.lag_no)||!positive(s?.match_no))continue;
   const key=s.lag_no+':'+s.match_no;
   const state=checked.get(key)||{done:false,pending:false};
   if(s.done===true)state.done=true;
   if(s.done===false)state.pending=true;
   checked.set(key,state);
  }
  const found=new Map(),ownTeams=Number(pool.teams),limit=Number(pool.matches);
  for(const c of configs){
   const lag=Number(c.lag_no),match=Number(c.match_no),key=lag+':'+match;
   if(!positive(lag)||!positive(match)||positive(ownTeams)&&lag>ownTeams||positive(limit)&&match>limit)continue;
   const progress=checked.get(key);
   if(progress?.done&&progress?.pending)found.set(key,{poolId:Number(pool.id),lag,match,opponent:String(c.opponent||'').trim()});
  }
  return [...found.values()].sort((a,b)=>a.lag-b.lag||a.match-b.match);
 }

 const root=document.getElementById('calendarActiveMatches');
 const actions=document.getElementById('calendarActiveMatchActions');
 const status=document.getElementById('calendarActiveMatchStatus');
 let pools=[],scope=[],request=0,opening=false,shown=[],lastCheck=0;
 const identity=()=>[window.Auth?.getToken?.(),window.Auth?.activeTeam?.()];
 const sameScope=([token,team])=>{const [nowToken,nowTeam]=identity();return !!token&&!!team&&token===nowToken&&team===nowTeam;};
 const visible=()=>!document.hidden&&window.NSKShellActive!==false;
 function paint(matches){
  shown=matches;
  for(const child of [...actions.children]){
   if(!matches.some(m=>child.dataset.matchKey===[m.poolId,m.lag,m.match].join(':')))child.remove();
  }
  for(const m of matches){
   const key=[m.poolId,m.lag,m.match].join(':');
   if([...actions.children].some(child=>child.dataset.matchKey===key))continue;
   const button=document.createElement('button');button.type='button';button.className='nsk-action nsk-action--primary';button.dataset.matchKey=key;
   button.textContent='Till pågående match';
   const label=document.createElement('small');label.textContent='Lag '+m.lag+' · Match '+m.match+(m.opponent?' · '+m.opponent:'');
   button.append(label);button.addEventListener('click',()=>void open(m));actions.append(button);
  }
  root.hidden=!matches.length&&!status.textContent;
  window.dispatchEvent(new Event("nsk:calendar-live-changed"));
 }
 async function refresh(force=false){
  if(!root||opening||!visible()||!sameScope(scope)||typeof window.DB?.readCalendarMatchReadiness!=='function')return;
  if(!force&&Date.now()-lastCheck<10000)return;
  lastCheck=Date.now();const run=++request,today=day(),activeScope=scope;
  const ids=[...new Set(pools.filter(p=>todayActive(p,today)).map(p=>Number(p.id)))].slice(0,4);
  if(!ids.length){status.textContent='';paint([]);return;}
  const checks=await Promise.allSettled(ids.map(id=>window.DB.readCalendarMatchReadiness(id)));
  if(run!==request||!sameScope(activeScope)||day()!==today||!visible()||opening)return;
  status.textContent='';
  paint(checks.flatMap((r,i)=>r.status==='fulfilled'&&Number(r.value?.pool?.id)===ids[i]?liveMatches(r.value,today):[]));
 }
 async function open(candidate){
  if(opening||!candidate||!sameScope(scope)||!shown.some(m=>m.poolId===candidate.poolId&&m.lag===candidate.lag&&m.match===candidate.match))return false;
  const activeScope=scope;opening=true;request++;
  for(const button of actions.children)button.disabled=true;
  status.textContent='Kontrollerar matchen…';
  try{
   const fresh=await window.DB.readCalendarMatchReadiness(candidate.poolId);
   if(!sameScope(activeScope)){status.textContent='';paint([]);return;}
   const current=liveMatches(fresh,day()).find(m=>m.poolId===candidate.poolId&&m.lag===candidate.lag&&m.match===candidate.match);
   if(!current){status.textContent='Matchen pågår inte längre. Välj ett poolspel i kalendern.';paint(shown.filter(m=>m.poolId!==candidate.poolId||m.lag!==candidate.lag||m.match!==candidate.match));return;}
   const {poolId,lag,match}=current;
   sessionStorage.setItem('nsk2_pool_id',String(poolId));sessionStorage.setItem('nsk2_lag_nr',String(lag));sessionStorage.setItem('nsk2_match_no',String(match));
   status.textContent='';
   (window.NSKNavigate||((url)=>location.assign(url)))('../matchvy/');return true;
  }catch{status.textContent='Kunde inte bekräfta matchen. Försök igen.';}
  finally{opening=false;for(const button of actions.children)button.disabled=false;}
 }
 function setPools(data){if(!root)return;scope=identity();pools=Array.isArray(data)?data:[];request++;status.textContent='';paint([]);void refresh(true);}
 window.NSKCalendarActiveMatch={liveMatches,setPools,open,shown:()=>shown.slice()};
 if(!root)return;
 window.addEventListener('focus',()=>void refresh());
 document.addEventListener('nsk:shell-visible',()=>void refresh(true));
 document.addEventListener('visibilitychange',()=>void refresh());
 window.addEventListener('nsk:session-changed',()=>setPools([]));
 setInterval(refresh,20000);
})();
