(()=>{
'use strict';
let dlg, restore, permitted;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const friendly=iso=>/^\d{4}-\d{2}-\d{2}$/.test(String(iso||''))?
 new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(iso+'T12:00Z')):'Datum saknas';
function clear(){
 if(dlg?.open)dlg.close();
 dlg?.querySelector('[data-stats-body]')?.replaceChildren();
 permitted=null;
}
function ensure(){
 if(dlg)return dlg;
 dlg=el('dialog',null,'nsk-stats-dialog');
 dlg.setAttribute('aria-labelledby','nskStatsDetailsTitle');
 const close=el('button','Stäng','nsk-stats-close');close.type='button';
 close.addEventListener('click',clear);
 const top=el('header');const title=el('h2','Underlag');title.id='nskStatsDetailsTitle';top.append(title,close);
 const body=el('div');body.setAttribute('data-stats-body','');
 dlg.append(top,body);
 dlg.addEventListener('close',()=>{body.replaceChildren();if(restore?.isConnected)restore.focus({preventScroll:true});restore=null;permitted=null;});
 dlg.addEventListener('click',e=>{if(e.target===dlg){const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)clear();}});
 window.addEventListener('pagehide',clear);
 window.addEventListener('pageshow',()=>{if(permitted&&!permitted())clear();});
 const verify=()=>{if(permitted&&!permitted())clear();};
 for(const target of [window,document])for(const event of ['storage','nsk:team-change','nsk:team-changed','nsk:auth-changed','nsk:session-changed','visibilitychange'])target.addEventListener(event,verify);
 document.body.append(dlg);return dlg;
}
function rows(body,title,items,empty){
 body.append(el('h3',title));
 if(!items.length){body.append(el('p',empty,'small'));return;}
 const list=el('ul',null,'nsk-stats-events');
 for(const item of items){const row=el('li');row.append(el('strong',item[0]),el('span',item[1]));list.append(row);}
 body.append(list);
}
function show(player,{attendance=null,summary='',allowed}={},button){
 if(allowed&&!allowed())return;
 const d=ensure();
 restore=button;permitted=allowed;
 d.querySelector('h2').textContent=player.name;
 const b=d.querySelector('[data-stats-body]');
 b.replaceChildren(el('p',summary||player.total_matches+' matcher i statistiken','nsk-stats-intro'));
 const matches=[...(player.match_details||[])].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||a.lag-b.lag||a.match-b.match);
 rows(b,'Matcher som räknas ('+matches.length+')',matches.map(m=>[
   m.opponent?'Mot '+m.opponent:(m.pool||'Poolspel'),
   [friendly(m.date),m.opponent&&m.pool,m.lag?'Lag '+m.lag:'',m.match?'Match '+m.match:'',m.role==='goalie_matches'?'Målvakt':'Utespelare',
    m.basis==='legacy'?'Äldre avslutad match · sparad uppställning':m.basis==='lineup'?'Avslutad match · sparad uppställning':'Genomförda byten'].filter(Boolean).join(' · ')
 ]),'Inga matcher räknas.');
 if(attendance){
   const entries=[...attendance].sort((a,b)=>b.date.localeCompare(a.date));
   rows(b,'Träningar i uttagningsunderlaget ('+entries.length+')',entries.map(t=>[friendly(t.date),t.players.has(String(player.id))?'Med i sparad närvaro':'Inte med i sparad närvaro']),'Ingen sparad träningsnärvaro räknas.');
   if(entries.length)b.append(el('p','Listan visar bara träningar med sparad spelarnärvaro i det här förslaget.','small'));
 }
 if(!d.open)d.showModal();
 d.querySelector('button').focus();
}
function button(label,player,options,accessible){
 const b=el('button',label,'nsk-stats-trigger');b.type='button';b.setAttribute('aria-haspopup','dialog');
 if(accessible)b.setAttribute('aria-label',accessible);
 b.addEventListener('click',()=>show(player,typeof options==='function'?options():options,b));
 return b;
}
window.NSKStatsDetails=Object.freeze({button});
})();
