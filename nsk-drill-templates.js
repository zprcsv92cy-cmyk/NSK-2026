/* Original NSK exercises. Local templates, not downloaded diagrams. */
(() => {
 const blue='#2563eb',red='#b11226',dark='#111827';
 const point=(type,x,y,color=dark,extra={})=>({type,x,y,color,...extra});
 const player=(x,y,n,color=blue)=>point('player',x,y,color,{number:String(n)});
 const cone=(x,y)=>point('cone',x,y);
 const goal=(x,y,angle=0)=>point('goal',x,y,red,{angle});
 const line=(type,x,y,x2,y2,color=dark)=>point(type,x,y,color,{x2,y2});
 const curve=(coords)=>point('curve',...coords[0],blue,{points:coords.map(([x,y])=>({x,y}))});
 const ages=['U9','U10','U11','U12'];
 const entries=[
  {
   id:'sargbagen',title:'Sargbågen',category:'Skridskoteknik',editorCategory:'Skridskoåkning',tag:'skate',phase:'main',
   ages,min:4,max:10,ice:'quarter',minutes:7,style:'Teknikbana',
   description:'Två parallella banor. Åk runt konerna på ytter- och innerskär och bromsa vid sista konen. Åk tillbaka längs varsin utsida.',
   equipment:'6 koner, puckar för nästa nivå.',
   coaching:'Starta nästa åkare först när den förra är förbi första konen.',
   variation:'Enklare: raka bågar utan puck. Svårare: puck och växla vilket skär du bromsar på.',
   marks:[...[105,194].flatMap((x,i)=>[cone(x,215),cone(x+(i?-17:17),165),cone(x,110),curve([[x,274],[x-24,224],[x+(i?18:28),192],[x-13,151],[x+22,124],[x,91]])]),player(105,278,1),player(194,278,2)]
  },
  {
   id:'bredd-till-skott',title:'Breddpass till skott',category:'Passningar',editorCategory:'Passningar och mottagningar',tag:'pass',phase:'main',
   ages,min:4,max:8,ice:'quarter',minutes:8,style:'Passning + avslut',
   description:'Blå 1 passar från sidan. Blå 2 åker mot mål, tar emot i fart och skjuter. Åk ut åt sidan och byt led efter avslutet.',
   equipment:'1 mål, puckar och 2 koner.',
   coaching:'Blå 1 väntar tills skytten är klar. Blå 2 visar bladet och tittar upp före skottet.',
   variation:'Enklare: ta emot stillastående. Svårare: avsluta efter en mottagning i fart utan extra tillslag.',
   marks:[goal(145,79),cone(53,249),cone(210,249),curve([[198,266],[188,225],[155,193],[143,143]]),line('pass',70,254,157,191,blue),line('shot',143,143,145,85,red),player(64,260,1),player(204,272,2),point('puck',81,270)]
  },
  {
   id:'tvapass-till-mal',title:'Två pass före mål',category:'Smålagsspel',editorCategory:'Smålagsspel',tag:'game',phase:'finish',
   ages,min:6,max:8,ice:'quarter',minutes:8,style:'Smålagsspel',
   description:'Spela 3 mot 3 med ett mål per lag. Två pass inom laget krävs före avslut. Räkna om från noll vid varje puckvinst.',
   equipment:'2 småmål, västar och puckar.',
   coaching:'Titta efter spelare som gör sig spelbara utan puck. Kör korta omgångar och byt de två vilande ofta om ni är åtta. Är ni sju, rotera den som vilar.',
   variation:'Enklare: ett pass före avslut. Svårare: minst en passning måste gå till andra sidan av spelytan.',
   marks:[goal(134,82),goal(134,284,180),player(75,115,1),player(170,147,2),player(119,176,3),player(165,250,1,red),player(85,228,2,red),player(147,201,3,red),point('puck',137,185)]
  }
 ].map(entry=>Object.freeze({...entry,ages:Object.freeze([...entry.ages]),marks:Object.freeze(entry.marks.map((mark,i)=>{
  const points=mark.points?.map(p=>Object.freeze(p));
  return Object.freeze({...mark,...(points?{points:Object.freeze(points)}:{}),id:entry.id+'-'+i});
 }))}));
 const get=id=>entries.find(entry=>entry.id===id)||null;
 const iceLabel=value=>({quarter:'Kvartsis',half:'Halvis',full:'Helis'})[value]||'';
 const filters=params=>{
  const age=params.get('niva'),players=Number(params.get('grupp')),ice=params.get('isyta');
  return {age:ages.includes(age)?age:'',players:Number.isInteger(players)&&players>=1&&players<=40?players:0,ice:['quarter','half','full'].includes(ice)?ice:''};
 };
 const matches=(e,{age,players,ice}={})=>(!age||e.ages.includes(age))&&(!players||(players>=e.min&&players<=e.max))&&(!ice||e.ice===ice);
 function query(input){
  const out=new URLSearchParams();
  if(input.age)out.set('niva',input.age);
  if(input.players)out.set('grupp',String(input.players));
  if(input.ice)out.set('isyta',input.ice);
  return out;
 }
 function snapshot(entry){
  return {version:1,goalsVersion:1,title:entry.title,description:[entry.description,entry.coaching,entry.variation].join('\n\n'),category:entry.editorCategory,categories:[entry.editorCategory],marks:entry.marks.map(mark=>({...mark,...(mark.points?{points:mark.points.map(p=>({...p}))}:{})}))};
 }
 const practiceEntry=entry=>({id:'mall-'+entry.id,templateId:entry.id,source:'template',phase:entry.phase,title:entry.title,category:entry.category,tag:entry.tag,description:entry.description,equipment:entry.equipment});
 function diagram(entry){
  const make=(tag,attrs,parent)=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);parent?.append(node);return node;};
  const svg=make('svg',{viewBox:'24 52 207 255',role:'img','aria-label':'Ritning: '+entry.title,focusable:'false'});
  make('rect',{x:25,y:53,width:204,height:252,rx:14,fill:'#f2faff',stroke:'#9baebc','stroke-width':2},svg);
  make('path',{d:'M 25 297 H 229 M 26 79 H 229',stroke:'#e49295','stroke-width':2,fill:'none'},svg);
  const defs=make('defs',{},svg);
  for(const [type,color] of [['curve',blue],['pass',blue],['shot',red]]){
   const marker=make('marker',{id:'drill-'+entry.id+'-'+type,viewBox:'0 0 10 10',refX:'8',refY:'5',markerWidth:'4',markerHeight:'4',orient:'auto'},defs);
   make('path',{d:'M0 0 L9 5 L0 10 Z',fill:color},marker);
  }
  for(const m of entry.marks){
   const {x,y,type,color}=m;
   if(type==='curve'||type==='pass'||type==='shot'){
    const points=type==='curve'?m.points:[m,{x:m.x2,y:m.y2}];
    const d=points.map(({x,y},i)=>(i?'L':'M')+x+' '+y).join(' ');
    make('path',{d,fill:'none',stroke:color,'stroke-width':4,'stroke-linecap':'round','stroke-linejoin':'round',
     ...(type==='pass'?{'stroke-dasharray':'7 7'}:{}),'marker-end':'url(#drill-'+entry.id+'-'+type+')'},svg);
   }else if(type==='player'){
    make('circle',{cx:x,cy:y,r:12,fill:color,stroke:'#fff','stroke-width':2},svg);
    make('text',{x,y:y+4,fill:'white','text-anchor':'middle','font-size':11,'font-weight':700},svg).textContent=m.number;
   }else if(type==='cone')make('path',{d:'M'+x+' '+(y-10)+' l8 17 h-16 z',fill:'#e65c20'},svg);
   else if(type==='puck')make('ellipse',{cx:x,cy:y,rx:7,ry:5,fill:dark},svg);
   else if(type==='goal')make('path',{d:'M -19 0 L -15 -10 Q 0 -18 15 -10 L 19 0 Z',transform:'translate('+x+' '+y+') rotate('+m.angle+')',fill:'white',stroke:red,'stroke-width':3},svg);
  }
  return svg;
 }
 window.NSKDrillTemplates=Object.freeze({entries:Object.freeze(entries),get,iceLabel,filters,matches,query,snapshot,practiceEntry,diagram});
})();
