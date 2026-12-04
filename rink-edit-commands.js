// Local Swedish commands. Returns an explicit group and a translation, never edits the drawing.
(() => {
 const targetPattern='(?:(?:det )?(?:(vänstra|högra|översta|nedersta|markerade|vänster|höger|övre|nedre) )?(?:spelarledet|ledet|spelarled)|(?:det )?markerade (?:gruppen|spelarledet))';
 const actionPattern=new RegExp('^(?:kan du )?(?:flytta|förskjut|förflytta) '+targetPattern+'(?: (.*))?$','u');
 const directions={vänster:'left',höger:'right',uppåt:'up',nedåt:'down',upp:'up',ner:'down',ned:'down'};
 const selectors={vänstra:'left',vänster:'left',högra:'right',höger:'right',översta:'up',övre:'up',nedersta:'down',nedre:'down',markerade:'selected'};
 const midpoint={x:240,y:430};
 // Map real distances onto the visible 30 m × 60 m ice surface.
 const scale={x:436/30,y:820/60};
 const error=(message)=>({ok:false,message});
 const normalized=value=>String(value||'').normalize('NFC').toLocaleLowerCase('sv-SE').trim().replace(/[.!?]+$/u,'').replace(/\s+/gu,' ').trim();
 const towardSide=(x)=>x<midpoint.x-24?'left':x>midpoint.x+24?'right':null;
 const sourceHint='Prova ”Flytta vänstra ledet närmare sargen” eller markera ett led och skriv ”Flytta markerade ledet 2 meter uppåt”.';
 function playerGroups(marks){
  const found=new Map();
  for(const mark of marks){
   if(mark.type!=='player'||mark.patternType!=='players'||!mark.patternId||!mark.id||!Number.isFinite(mark.x)||!Number.isFinite(mark.y))continue;
   if(!found.has(mark.patternId))found.set(mark.patternId,[]);
   found.get(mark.patternId).push(mark);
  }
  return [...found.values()].filter(items=>items.length>1).map(items=>({
   items,x:items.reduce((sum,m)=>sum+m.x,0)/items.length,y:items.reduce((sum,m)=>sum+m.y,0)/items.length
  }));
 }
 function resolveTarget(groups,selector,selectedId){
  if(!groups.length)return error('Det finns inget spelarled ännu. Lägg till ett led på rinken först.');
  if(selector==='selected')return groups.find(g=>g.items.some(m=>m.id===selectedId))||error('Markera först en spelare i det led du vill flytta.');
  if(!selector){
   if(groups.length===1)return groups[0];
   return error('Vilket led menar du? Skriv vänstra, högra, översta eller nedersta ledet, eller markera ledet på rinken.');
  }
  const axis=selector==='left'||selector==='right'?'x':'y',sign=selector==='left'||selector==='up'?1:-1;
  const ranked=[...groups].sort((a,b)=>sign*(a[axis]-b[axis]));
  if(ranked.length>1&&Math.abs(ranked[0][axis]-ranked[1][axis])<24)
   return error('Flera led ligger nästan lika långt åt det hållet. Markera ledet på rinken så flyttas rätt led.');
  return ranked[0];
 }
 function displacement(phrase,group){
  if(!phrase)return error('Vart ska ledet flyttas? Skriv till exempel ”närmare sargen” eller ”2 meter uppåt”.');
  if(/^(?:till|mot) mitten$/u.test(phrase))
   return {dx:(midpoint.x-group.x)*(phrase.startsWith('till')?1:.5),dy:(midpoint.y-group.y)*(phrase.startsWith('till')?1:.5)};
  const board=/^(närmare|mot|till) (?:den )?(?:(vänster|vänstra|höger|högra) )?sarg(?:en)?$/u.exec(phrase);
  if(board){
   const side=board[2]?directions[board[2].startsWith('vänst')?'vänster':'höger']:towardSide(group.x);
   if(!side)return error('Vilken sarg menar du? Skriv vänster eller höger sarg.');
   const limit=side==='left'?40:440;
   if(board[1]!=='till'&&(side==='left'?group.x<=limit:group.x>=limit))
    return error('Ledet är redan nära den sargen.');
   return {dx:board[1]==='till'?limit-group.x:(side==='left'?-1:1)*2.5*scale.x,dy:0};
  }
  const step=/^(?:(\d{1,2}(?:[.,]\d)?)\s*(?:meter|m)\s+|lite )?(?:(?:åt|till) )?(vänster|höger|uppåt|nedåt|upp|ner|ned)$/u.exec(phrase);
  if(!step)return error('Jag förstår inte vart ledet ska flyttas. '+sourceHint);
  const metres=step[1]?Number(step[1].replace(',','.')):2.5;
  if(metres<.5||metres>12)return error('Ange ett avstånd mellan 0,5 och 12 meter.');
  const direction=directions[step[2]];
  return {dx:direction==='left'?-metres*scale.x:direction==='right'?metres*scale.x:0,
   dy:direction==='up'?-metres*scale.y:direction==='down'?metres*scale.y:0};
 }
 function parse(command,marks,selectedId){
  const input=normalized(command),syntax=input.length<=240?actionPattern.exec(input):null;
  if(!syntax)return error(sourceHint);
  const group=resolveTarget(playerGroups(marks),selectors[syntax[1]]||(/markerade gruppen/u.test(input)?'selected':null),selectedId);
  if(!group.items)return group;
  const movement=displacement(syntax[2],group);
  if(!Number.isFinite(movement.dx))return movement;
  return {ok:true,ids:group.items.map(m=>m.id),...movement};
 }
 window.NskRinkEditCommands=Object.freeze({parse});
})();
