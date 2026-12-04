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
 const catalogAges=['TKH',...ages,'U13'];
 const ageLabel=value=>value==='U13'?'U13–U16':value;
 function ageSpan(entry){
  const first=entry.ages[0],last=entry.ages.at(-1),end=last==='U13'?'U16':last;
  return first===last?ageLabel(first):first+'–'+end;
 }
 function archiveAge(entry){
  return [entry.ages.includes('TKH')?'TKH':'',entry.ages.some(a=>ages.includes(a))?'U9-U12':'',entry.ages.includes('U13')?'U13-U16':''].filter(Boolean).join(' ');
 }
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
  },
  {
   id:'stopp-i-porten',title:'Stopp i porten',category:'Skridskoteknik',editorCategory:'Skridskoåkning',tag:'skate',phase:'main',
   ages:['TKH',...ages],min:4,max:8,ice:'quarter',minutes:6,style:'Broms och balans',
   description:'Två led åker rakt fram till varsin konport och stannar helt. Vänd och åk tillbaka på utsidan. Byt bromssida nästa gång.',
   equipment:'4 koner.',
   coaching:'Visa en låg grundställning. Starta nästa först när porten är fri.',
   variation:'Enklare: börja nära porten. Svårare: bromsa precis mellan konerna med puck.',
   marks:[cone(70,148),cone(107,148),cone(154,148),cone(191,148),
    curve([[89,257],[89,218],[89,171]]),curve([[173,257],[173,218],[173,171]]),player(89,267,1),player(173,267,2)]
  },
  {
   id:'puckvaxeln',title:'Puckväxeln',category:'Puckkontroll',editorCategory:'Puckkontroll',tag:'puck',phase:'main',
   ages:['TKH',...ages],min:4,max:8,ice:'quarter',minutes:7,style:'Puckföring',
   description:'Åk slalom med puck i två separata banor. Vid varje däck flyttas pucken framför kroppen till andra sidan. Åk tillbaka längs utsidan.',
   equipment:'6 däck eller koner och en puck per åkare.',
   coaching:'Låt skridskorna gå framåt medan händerna jobbar i sidled. Be spelarna titta upp mellan däcken.',
   variation:'Enklare: placera däcken glesare. Svårare: åk med små drag och titta på tränaren mellan svängarna.',
   marks:[...[85,172].flatMap(x=>[point('tire',x,218),point('tire',x,170),point('tire',x,121),
    curve([[x,266],[x-24,231],[x+23,197],[x-23,145],[x+18,108],[x,87]]),player(x,276,x===85?1:2)]),point('puck',105,269),point('puck',193,269)]
  },
  {
   id:'spegelduellen',title:'Spegelduellen 1 mot 1',category:'Spelsituationer',editorCategory:'Spelförståelse',tag:'puck',phase:'main',
   ages:['U10','U11','U12','U13'],min:4,max:8,ice:'quarter',minutes:8,style:'1 mot 1 utan kroppstackling',
   description:'Blå börjar med puck och väljer en av två konportar att driva igenom. Röd får skära av vägen och bryta med klubban. Byt uppgift efter en omgång.',
   equipment:'6 koner, västar och puckar.',
   coaching:'En duell i taget. Håll huvudet uppe. Avbryt om pucken går utanför ytan eller när rundan pågått cirka 15 sekunder.',
   variation:'Enklare: ge anfallaren ett försprång. Svårare: låt försvararen kontra över startlinjen efter puckvinst.',
   marks:[cone(57,113),cone(97,113),cone(163,113),cone(203,113),cone(57,257),cone(203,257),
    player(111,245,1),player(134,177,1,red),point('puck',128,239)]
  },
  {
   id:'triangelpass-i-fart',title:'Triangelpass i fart',category:'Passningar',editorCategory:'Passningar och mottagningar',tag:'pass',phase:'main',
   ages,min:6,max:12,ice:'half',minutes:8,style:'Passning och rörelse',
   description:'Bygg en triangel på varje sida. Passa till nästa kon, följ passningen och ta emot i rörelse på nästa varv. Börja med en puck per triangel.',
   equipment:'6 koner och 2 puckar i spel, plus reservpuckar.',
   coaching:'Vänd blicken mot mottagaren och visa bladet. Håll varje triangel på sin sida så att åkvägarna inte korsas.',
   variation:'Enklare: stå kvar efter passningen. Svårare: byt rotationsriktning på tränarens signal.',
   marks:[...[57,275].flatMap(x=>[cone(x,292),cone(x+57,131),cone(x+124,292),player(x,318,1),player(x+57,153,2),player(x+124,318,3),
    line('pass',x+9,301,x+53,166,blue),line('pass',x+68,160,x+117,301,blue),line('pass',x+105,324,x+18,324,blue)])]
  },
  {
   id:'retur-pa-bortre',title:'Retur på bortre',category:'Skott',editorCategory:'Skott och avslut',tag:'shoot',phase:'main',
   ages:['U10','U11','U12','U13'],min:6,max:12,ice:'half',minutes:8,style:'Skott och retur',
   description:'En skytt kommer in från sidan och skjuter längs isen mot bortre sidan. En medspelare kommer från andra sidan för returen. Starta om från motsatt sida.',
   equipment:'1 mål, 2 koner, puckar. Målvakt är valfri.',
   coaching:'Utan målvakt lägger tränaren ut en extra puck åt returspelaren. Inga nya skott innan de båda spelarna lämnat området framför mål.',
   variation:'Enklare: lägg ut en lös retur i förväg. Svårare: låt returspelaren välja mellan skott och kort pass tillbaka.',
   marks:[goal(240,78),cone(76,306),cone(390,306),player(83,326,1),player(386,326,2),point('puck',105,323),
    curve([[91,308],[128,244],[172,184],[181,168]]),curve([[370,312],[337,248],[293,180],[273,125]]),line('shot',180,165,258,84,red)]
  },
  {
   id:'kantstod-tre-mot-tva',title:'Kantstöd 3 mot 2',category:'Smålagsspel',editorCategory:'Smålagsspel',tag:'game',phase:'main',
   ages:['U11','U12','U13'],min:5,max:10,ice:'half',minutes:9,style:'Numerärt överläge',
   description:'Tre blå anfaller mot två röda. Minst en blå håller bredd nära en av kantmarkeringarna. Efter puckvinst får röd en poäng genom att driva ut över startlinjen.',
   equipment:'1 mål, 4 koner, västar och puckar.',
   coaching:'Byt roller mellan omgångarna och håll dem korta. Flytta pucken i sidled för att få försvararna att välja.',
   variation:'Enklare: lägg till en neutral passare vid sargen. Svårare: låt blå spela vidare efter avslut så länge pucken är kvar i ytan.',
   marks:[goal(240,78),cone(55,216),cone(423,216),cone(55,357),cone(423,357),
    player(75,278,1),player(242,327,2),player(405,278,3),player(173,197,1,red),player(306,197,2,red),point('puck',265,316)]
  },
  {
   id:'tva-mot-en-jagare',title:'2 mot 1 med jagare',category:'Spelsituationer',editorCategory:'Spelförståelse',tag:'game',phase:'main',
   ages:['U12','U13'],min:6,max:12,ice:'half',minutes:9,style:'Anfall och hemjobb',
   description:'Två blå startar med puck mot en försvarare. En röd jagare släpps från den bakre konen på tränarens signal. Anfallarna väljer pass eller eget avslut.',
   equipment:'1 mål, 3 koner, västar och puckar.',
   coaching:'Släpp jagaren lite senare i början. Försvararen försöker hålla anfallarna på utsidan och spela på pucken.',
   variation:'Enklare: kör först utan jagare. Svårare: starta jagaren tidigare eller från motsatt sida.',
   marks:[goal(240,78),cone(123,287),cone(343,287),cone(234,387),
    player(125,309,1),player(340,309,2),player(232,188,1,red),player(234,401,2,red),point('puck',145,302)]
  },
  {
   id:'portval-helis',title:'Uppspel genom två portar',category:'Passningar',editorCategory:'Passningar och mottagningar',tag:'pass',phase:'main',
   ages:['U11','U12','U13'],min:8,max:14,ice:'full',minutes:10,style:'Uppspel och spelbarhet',
   description:'Tre blå spelar sig från egen zon genom en valfri konport i mittzon. En röd styr mot en sida och får bryta. Fortsätt till avslut om blå kommer igenom.',
   equipment:'1 mål, 4 koner, västar och puckar.',
   coaching:'Sätt igång en grupp i taget. De som väntar håller sig vid startänden. Spela med bredd före porten, välj den öppna vägen.',
   variation:'Enklare: försvararen markerar en port utan att bryta. Svårare: lägg in en andra försvarare efter portarna.',
   marks:[goal(240,78),cone(78,429),cone(160,429),cone(323,429),cone(405,429),
    player(242,734,1),player(99,653,2),player(387,653,3),player(236,444,1,red),point('puck',224,716)]
  },
  {
   id:'tre-mot-tre-omstallning',title:'3 mot 3: snabb omställning',category:'Smålagsspel',editorCategory:'Smålagsspel',tag:'game',phase:'finish',
   ages:['U12','U13'],min:8,max:14,ice:'full',minutes:10,style:'Smålagsspel på helis',
   description:'Spela 3 mot 3 med två mål. Vid puckvinst ska den egna gruppen snabbt få en spelare på varsin sida om puckhållaren. Vid mål sätter tränaren in en ny puck.',
   equipment:'2 mål, västar och reservpuckar vid mittlinjen. Målvakter är valfria.',
   coaching:'Kör korta byten. Ha minst en avbytare per lag och låt nästa grupp starta nära mitten.',
   variation:'Enklare: låt laget samla sig bakom egen blålinje efter mål. Svårare: sätt in nästa puck på den sida där färre spelare finns.',
   marks:[goal(240,78),goal(240,786,180),player(114,350,1),player(263,312,2),player(362,377,3),
    player(372,493,1,red),player(215,548,2,red),player(113,472,3,red),point('puck',238,430)]
  }
 ].map(entry=>Object.freeze({...entry,ages:Object.freeze([...entry.ages]),marks:Object.freeze(entry.marks.map((mark,i)=>{
  const points=mark.points?.map(p=>Object.freeze(p));
  return Object.freeze({...mark,...(points?{points:Object.freeze(points)}:{}),id:entry.id+'-'+i});
 }))}));
 const get=id=>entries.find(entry=>entry.id===id)||null;
 const iceLabel=value=>({quarter:'Kvartsis',half:'Halvis',full:'Helis'})[value]||'';
 const filters=params=>{
  const age=params.get('niva'),players=Number(params.get('grupp')),ice=params.get('isyta');
  return {age:catalogAges.includes(age)?age:'',players:Number.isInteger(players)&&players>=1&&players<=40?players:0,ice:['quarter','half','full'].includes(ice)?ice:''};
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
 const practiceEntry=entry=>({id:'mall-'+entry.id,templateId:entry.id,source:'template',phase:entry.phase,title:entry.title,category:entry.category,tag:entry.tag,description:entry.description,equipment:entry.equipment,ice:entry.ice});
 function diagram(entry,compact=false){
  const make=(tag,attrs,parent)=>{const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);parent?.append(node);return node;};
  const quarter=entry.ice==='quarter',full=entry.ice==='full';
  const w=quarter?204:436,h=quarter?252:full?824:406,x=quarter?25:22,y=quarter?53:18;
  const svg=make('svg',{viewBox:[x-2,y-2,w+4,h+4].join(' '),focusable:'false',
   ...(compact?{'aria-hidden':'true'}:{role:'img','aria-label':'Ritning: '+entry.title+' på '+iceLabel(entry.ice).toLocaleLowerCase('sv-SE')})});
  make('rect',{x,y,width:w,height:h,rx:quarter?14:38,fill:'#f2faff',stroke:'#9baebc','stroke-width':2},svg);
  const stripes=quarter?[79]:full?[78,285,430,575,786]:[78,285];
  for(const stripe of stripes)make('path',{d:'M '+(x+2)+' '+stripe+' H '+(x+w-2),stroke:[285,575].includes(stripe)?'#96b7e5':'#e49295','stroke-width':quarter?2:4},svg);
  if(!quarter)for(const cy of (full?[181,430,683]:[181]))for(const cx of (cy===430?[240]:[117,363]))
   make('circle',{cx,cy,r:cy===430?44:50,stroke:cy===430?'#96b7e5':'#edbcbf',fill:'none','stroke-width':2},svg);
  const markerId=type=>'drill-'+entry.id+'-'+(compact?'thumb':'detail')+'-'+type;
  const defs=make('defs',{},svg);
  for(const [type,color] of [['curve',dark],['pass',blue],['shot',red]]){
   const marker=make('marker',{id:markerId(type),viewBox:'0 0 10 10',refX:'8',refY:'5',markerWidth:'4',markerHeight:'4',orient:'auto'},defs);
   make('path',{d:'M0 0 L9 5 L0 10 Z',fill:color},marker);
  }
  for(const m of entry.marks){
   const {x,y,type,color}=m;
   if(type==='curve'||type==='pass'||type==='shot'){
    const points=type==='curve'?m.points:[m,{x:m.x2,y:m.y2}];
    const d=points.map(({x,y},i)=>(i?'L':'M')+x+' '+y).join(' ');
    make('path',{d,fill:'none',stroke:type==='curve'?dark:color,'stroke-width':type==='shot'?7:4,'stroke-linecap':'round','stroke-linejoin':'round',
     ...(type==='pass'?{'stroke-dasharray':'7 7'}:{}),'marker-end':'url(#'+markerId(type)+')'},svg);
   }else if(type==='player'){
    make('circle',{cx:x,cy:y,r:12,fill:color,stroke:'#fff','stroke-width':2},svg);
    make('text',{x,y:y+4,fill:'white','text-anchor':'middle','font-size':11,'font-weight':700},svg).textContent=m.number;
   }else if(type==='cone')make('path',{d:'M'+x+' '+(y-10)+' l8 17 h-16 z',fill:'#e65c20'},svg);
   else if(type==='tire')make('circle',{cx:x,cy:y,r:9,fill:'none',stroke:dark,'stroke-width':4},svg);
   else if(type==='puck')make('ellipse',{cx:x,cy:y,rx:7,ry:5,fill:dark},svg);
   else if(type==='goal')make('path',{d:'M -19 0 L -15 -10 Q 0 -18 15 -10 L 19 0 Z',transform:'translate('+x+' '+y+') rotate('+m.angle+')',fill:'white',stroke:red,'stroke-width':3},svg);
  }
  return svg;
 }
 window.NSKDrillTemplates=Object.freeze({entries:Object.freeze(entries),get,iceLabel,ageSpan,archiveAge,filters,matches,query,snapshot,practiceEntry,diagram});
})();
