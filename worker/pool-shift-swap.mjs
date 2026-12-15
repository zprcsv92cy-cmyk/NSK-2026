const int = n => Number.isSafeInteger(n) && n > 0;
const ids = xs => Array.isArray(xs) ? xs.map(x => Number(x?.id ?? x)) : [];
const sameSet = (a,b) => a.length===b.length && new Set(a).size===a.length && new Set(b).size===b.length && a.every(x=>b.includes(x));
const denied = message => {throw Object.assign(new Error(message), {status:409});};
const localParts = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

function lockReason(pool, config, rows, started, now) {
  if (Number(config.Matchnummer)===1) return 'Utgångspunkt';
  if (rows.length && rows.every(r=>r.Genomfört===true)) return 'Avslutad';
  if (started || rows.some(r=>r.Genomfört===true)) return 'Startad';
  const date = String(pool.Datum||'').slice(0,10), time=String(config.Starttid||'').slice(0,5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Matchdatum saknas';
  const parts = Object.fromEntries(localParts.formatToParts(now).map(p=>[p.type,p.value]));
  const today = [parts.year,parts.month,parts.day].join('-');
  if (date<today) return 'Matchdatum passerat';
  if (date===today) {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || time==='00:00') return 'Starttid saknas';
    if (time<=parts.hour+':'+parts.minute) return 'Starttiden har passerat';
  }
  return '';
}

export function inspectSwap({pool,configs,shifts,lag,started=[],now=new Date(),manual=false}) {
  const owns = r => sameSet(ids(r.Poolspel), [Number(pool.id)]) && Number(r.Lagnummer)===lag;
  const matches = configs.filter(owns).sort((a,b)=>a.Matchnummer-b.Matchnummer);
  const scope = shifts.filter(owns);
  const numbers = matches.map(r=>Number(r.Matchnummer));
  const size=Number(pool['Antal matcher']);
  if (!numbers.length || numbers[0]!==1 || new Set(numbers).size!==numbers.length ||
      numbers.some(n=>!int(n)||n>size) || (manual && numbers.length!==size) ||
      scope.some(r=>!numbers.includes(Number(r.Matchnummer)))) denied('Spara laguppställning och bytesschema för alla matcher i laget först.');
  const roster = m => ids(m['Spelare på plan']).filter(id=>id!==ids(m.Målvakt)[0]);
  const players=roster(matches[0]);
  if(players.length<2 || players.some(n=>!int(n)) || new Set(players).size!==players.length) denied('Match 1 saknar en giltig uppställning.');
  const seconds=Number(pool.Periodtid)*60, interval=Number(pool.Bytestid), periods=Number(pool.Perioder), onIce=Number(pool['Spelare på plan']);
  if (![seconds,interval,periods,onIce].every(int)) denied('Matchens speltider är inte sparade.');
  const perPeriod=Math.ceil(seconds/interval), count=perPeriod*periods;
  if(count>200) denied('Bytesschemat är för stort.');
  const state=[];
  for(const config of matches) {
    const no=Number(config.Matchnummer), rows=scope.filter(r=>Number(r.Matchnummer)===no).sort((a,b)=>a.Bytenummer-b.Bytenummer);
    if (!sameSet(roster(config), players) || !int(ids(config.Målvakt)[0]) || Number(config['Antal spelare'])!==players.length)
      denied('Alla matcher måste ha samma utespelare som match 1. Inget har ändrats.');
    const lock=lockReason(pool,config,rows,started.includes(no),now);
    if (rows.length!==count) denied('Spara ett fullständigt bytesschema för match '+no+' först.');
    const schedule=rows.map((r,i)=>{
      const left=seconds-(i%perPeriod)*interval, mins=String(Math.floor(left/60)).padStart(2,'0'), secs=String(left%60).padStart(2,'0');
      const p=ids(r['Spelare på plan']);
      if (Number(r.Bytenummer)!==i+1 || Number(r.Periodnummer)!==Math.floor(i/perPeriod)+1 ||
          !/^\d{2,3}:\d{2}$/.test(String(r['Tid kvar'])) ||
          String(r['Tid kvar'])!==mins+':'+secs ||
          (r.Genomfört!==true && r.Genomfört!==false) || p.length!==onIce ||
          new Set(p).size!==p.length || p.some(x=>!players.includes(x)) || !int(Number(r.id))) {
        denied('Kontrollera bytesschemat för match '+no+'. Inget har ändrats.');
      }
      return {id:Number(r.id),duration:Math.min(interval,left),players:p,done:r.Genomfört};
    });
    state.push({no,lock,schedule});
  }
  const all=state.flatMap(m=>m.schedule.map(s=>s.id));
  if(new Set(all).size!==all.length) denied('Dubbla byten finns. Inget har ändrats.');
  return {players,state};
}

export async function swapRevision(inspection) {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(inspection)));
  return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
}

export function planSwap(inspection, pair, requested) {
  const {players,state}=inspection;
  if (!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||pair.some(id=>!players.includes(id)) ||
      !Array.isArray(requested)||!requested.length||requested.length>3||
      new Set(requested).size!==requested.length||requested.some(n=>![2,3,4].includes(n))) denied('Välj två olika utespelare och minst en match.');
  const eligible = state.filter(m=>[2,3,4].includes(m.no)&&!m.lock).map(m=>m.no);
  if(requested.some(n=>!eligible.includes(n))) denied('En vald match är låst eller saknas. Inget har ändrats.');
  const [a,b]=pair;
  const calculate=apply=>{
    const totals=new Map(players.map(id=>[id,0])), patches=[];
    for(const match of state) for(const row of match.schedule) {
      const lineup=apply.includes(match.no)&&row.players.includes(a)!==row.players.includes(b)
        ? row.players.map(id=>id===a?b:id===b?a:id):row.players;
      if(lineup!==row.players) patches.push({id:row.id,'Spelare på plan':lineup});
      for (const id of lineup) totals.set(id, totals.get(id)+row.duration);
    }
    const seconds=players.map(id=>[id,totals.get(id)]);
    const equal=new Set(totals.values()).size===1;
    return {equal,seconds,patches};
  };
  const draft=calculate(requested);
  let compensation=[];
  const possible=eligible.filter(n=>!requested.includes(n));
  if(!draft.equal && draft.patches.length) {
    const variants=possible.map(n=>[n]);
    if(possible.length===2) variants.push(possible);
    compensation=variants.find(extra=>calculate([...requested,...extra]).equal)||[];
  }
  return {...draft,compensation};
}
