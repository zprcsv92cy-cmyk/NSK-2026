(() => {
  const missingGoalie='Saknar sparad målvakt';
  const validId=value=>/^[1-9]\d*$/.test(String(value))&&Number.isSafeInteger(Number(value));
  function describe(pool, config, rows, lag, match){
    if(!pool||pool.removed||pool.deleting)return ['unknown','Status saknas'];
    if(pool.active===false)return ['done','Poolspel avslutat'];
    if(!config?.goalie_player_id)return ['missing',missingGoalie];
    if(pool.pending_matches?.some(row=>Number(row.lag_no)===lag&&Number(row.match_no)===match))
      return ['missing','Sparning inte klar'];
    const ids=new Set((config.players_on_field||[]).filter(id=>id!==config.goalie_player_id));
    if(!config.player_count||ids.size!==config.player_count)return ['missing','Spelarval saknas'];
    if(!rows.length)return ['missing','Bytesschema saknas'];
    const periodSeconds=pool.period_time*60, interval=pool.sub_time, perPeriod=Math.ceil(periodSeconds/interval);
    if(!(periodSeconds>0&&interval>0&&pool.periods>0&&pool.players_on_field>0)||
      rows.length!==pool.periods*perPeriod)return ['missing','Kontrollera bytesschema'];
    for(let i=0;i<rows.length;i++){
      const row=rows[i], left=periodSeconds-i%perPeriod*interval;
      const time=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
      if(row.shift_no!==i+1||row.period_no!==Math.floor(i/perPeriod)+1||row.time_left.trim()!==time||
        row.players_json.length!==pool.players_on_field||new Set(row.players_json).size!==row.players_json.length||
        row.players_json.some(id=>!ids.has(id)))return ['missing','Kontrollera bytesschema'];
    }
    if(rows.every(row=>row.done))return ['done','Avslutad'];
    if(rows.some(row=>row.done))return ['ready','Pågår'];
    return ['ready','Bytesschema klart'];
  }
  window.NSKCalendarMatchReadiness={describe};
  const active=new WeakSet();
  const selector='details[data-readiness-pool]';
  function paint(node,state,text,action){
    node.dataset.state=state;node.textContent=text;node.hidden=false;
    node.classList?.toggle('has-goalie-shortcut',Boolean(action));
    if(!action)return;
    const button=document.createElement('button');button.type='button';button.className='nsk-match-goalie-shortcut';
    button.textContent='Öppna laguppställningen';
    button.setAttribute('aria-label','Öppna laguppställningen för lag '+action.lag+', match '+action.match);
    button.addEventListener('click',()=>{
      if(!button.isConnected||!action.canOpen())return;
      const {poolId,lag,match}=action;
      sessionStorage.setItem('nsk2_pool_id',String(poolId));
      sessionStorage.setItem('nsk2_lag_nr',String(lag));
      sessionStorage.setItem('nsk2_match_no',String(match));
      sessionStorage.setItem('nsk2_lineup_match_'+poolId+'_'+lag,String(match));
      (window.NSKNavigate||((url)=>{location.href=url;}))('../laguppstallning/',{focus:true});
    });
    node.append(button);
  }
  async function load(card){
    if(!card?.open||!card.isConnected||active.has(card)||!window.DB?.readCalendarMatchReadiness)return;
    const chips=[...card.querySelectorAll('[data-readiness-match]')];
    if(!chips.length)return;
    if(card.dataset.poolFinished==='true'){for(const chip of chips)paint(chip,'done','Poolspel avslutat');return;}
    const poolId=card.dataset.readinessPool,token=window.Auth?.getToken?.(),club=window.Auth?.activeTeam?.();
    const current=()=>card.isConnected&&card.open&&window.Auth?.getToken?.()===token&&window.Auth?.activeTeam?.()===club;
    active.add(card);
    for(const chip of chips)paint(chip,'unknown','Hämtar status…');
    try{
      const data=await window.DB.readCalendarMatchReadiness(poolId);
      if(!current())return;
      for(const chip of chips){
        const lag=Number(chip.dataset.readinessLag),match=Number(chip.dataset.readinessMatch);
        const configs=data.configs.filter(row=>row.lag_no===lag&&row.match_no===match);
        if(data.pool?.active!==false&&configs.length!==1){paint(chip,'unknown','Status saknas');continue;}
        const rows=data.shifts.filter(row=>row.lag_no===lag&&row.match_no===match).sort((a,b)=>a.shift_no-b.shift_no);
        const [state,text]=describe(data.pool,configs[0],rows,lag,match);
        const canOpen=()=>Boolean(token&&club&&current()&&card.contains(chip)&&
          window.Auth?.can?.('lineup:edit',club)===true&&card.dataset.poolFinished!=='true');
        const action=text===missingGoalie&&[poolId,lag,match].every(validId)&&canOpen()
          ?{poolId,lag,match,canOpen}:null;
        paint(chip,state,text,action);
      }
    }catch{
      if(current())for(const chip of chips)paint(chip,'unknown','Status kunde inte hämtas');
    }finally{active.delete(card);}
  }
  document.addEventListener('toggle',event=>{if(event.target.matches?.(selector))void load(event.target);},true);
  const refresh=()=>{
    if(document.hidden||window.NSKShellActive===false)return;
    for(const card of document.querySelectorAll(selector+'[open]'))void load(card);
  };
  window.addEventListener('nsk:saved-pools-rendered',refresh);
  window.addEventListener('focus',refresh);
  window.addEventListener('online',refresh);
})();
