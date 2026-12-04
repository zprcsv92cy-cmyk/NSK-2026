const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const js=fs.readFileSync('training-groups.js','utf8');
const begin=js.indexOf('  const normalized =');
const end=js.indexOf('  async function readImageText(',begin);
function parse(text,players,coaches=[]){
 const context={players,coaches,equipment:[],leaders:[]};
 vm.createContext(context);
 vm.runInContext(js.slice(begin,end)+';globalThis.parse=importCandidates;',context);
 return context.parse(text);
}
test('23 November: invitation August is excluded; abbreviated names require review',()=>{
 const people=[
 {id:1,full_name:'August Hasselberg'},
 {id:2,full_name:'Noé Bonnafous Sand'},
 {id:3,full_name:'Oliver Johansson Zoumblios'},
 {id:4,full_name:'Lea Svedlund'},
 {id:5,full_name:'Theo Ydrenius'}];
 const result=parse('Anmälan\nAugust H Kallad\nAnmälda\nKommer 18+6\nNoé BS\nOliver JZ\nLea S\nTheo Y\nKan ej 1+1',people);
 assert.deepEqual([...result.map(p=>p.id)].sort((a,b)=>a-b),[2,3,4,5]);
 assert(result.every(p=>p.exact===false));
});
test('missing attendance headings must not import invited players',()=>{
 const people=[{id:1,full_name:'August Hasselberg'}];
 assert.equal(parse('Anmälan\nAugust Hasselberg Kallad',people).length,0);
});
test('full exact names may be accepted without manual initials review',()=>{
 const people=[{id:1,full_name:'Lea Svedlund'}];
 const result=parse('Anmälda\nKommer 1+0\nLea Svedlund',people);
 assert.equal(result.length,1);assert.equal(result[0].exact,true);
});
test('ambiguous same-name initials are not auto-imported',()=>{
 const people=[{id:1,full_name:'Oliver Johansson'},{id:2,full_name:'Oliver Jansson'}];
 assert.equal(parse('Anmälda\nKommer 1+0\nOliver J',people).length,0);
});

test('23 November: first surname initial resolves compound names only for unique candidates',()=>{
 const people=[{id:1,full_name:'Noé Bonnafous Sand'},{id:2,full_name:'Oliver Johansson Zoumblios'},{id:3,full_name:'Lea Svedlund'},{id:4,full_name:'August Hasselberg'}];
 const result=parse('Anmälan\nAugust H Kallad\nAnmälda\nKommer 18+6\nAugust H\nNoé B\nOliver J\nLea S\nKan ej',people);
 assert.deepEqual([...result.map(p=>p.id)].sort((a,b)=>a-b),[1,2,3,4]);
 assert(result.every(p=>p.exact===false));
});
test('compound surname prefix stays unselected when multiple players share it',()=>{
 const people=[{id:1,full_name:'Oliver Johansson Zoumblios'},{id:2,full_name:'Oliver Jansson'}];
 assert.equal(parse('Anmälda\nKommer 1+0\nOliver J',people).length,0);
});

test('23 November screenshot transcription against synthetic abbreviated roster: 18 players and 6 staff',()=>{
 const attending=["Oliver JZ","Emil T","August H","Måns Å","William Å","Melker A","Lea S","Gunnar E","Tommy E","Enzo O","Noé BS","Agnes D","Adrian E","Olle Å","Pelle Å","Henry G","Niklas G","Oliver E","Nikola K","Viggo K","Jood M","Theo Y","Joakim L","Peter H"];
 const coaches=["William Å","Tommy E","Olle Å","Niklas G","Joakim L","Peter H"];
 const players=attending.filter(name=>!coaches.includes(name)).map((name,i)=>({id:i+1,full_name:name}));
 const staff=coaches.map((name,i)=>({id:100+i,full_name:name}));
 const source='Anmälan\nAugust H Kallad Kommer\nPeter H Kallad Kommer\nSara B Ej svarat\nAnmälda\nKommer 18+6\n'+attending.join('\n')+'\nKan ej 1+1';
 const result=parse(source,players,staff);
 assert.equal(result.filter(p=>p.kind==='player').length,18);
 assert.equal(result.filter(p=>p.kind==='coach').length,6);
 assert.equal(result.length,24);
 assert(result.every(p=>p.exact===true));
});

test('mobile screenshot response tabs precede all 24 Kommer names',()=>{
 const names=["Oliver JZ","Emil T","August H","Måns Å","William Å","Melker A","Lea S","Gunnar E","Tommy E","Enzo O","Noé BS","Agnes D","Adrian E","Olle Å","Pelle Å","Henry G","Niklas G","Oliver E","Nikola K","Viggo K","Jood M","Theo Y","Joakim L","Peter H"];
 const staff=new Set(["William Å","Tommy E","Olle Å","Niklas G","Joakim L","Peter H"]);
 const players=names.filter(n=>!staff.has(n)).map((full_name,i)=>({id:i+1,full_name}));
 const coaches=names.filter(n=>staff.has(n)).map((full_name,i)=>({id:i+101,full_name}));
 const source=['Anmälan','August H Kallad Kommer','Sara B Ej svarat','Anmälda','Kommer','18+6','Kan ej','1+1','Kallade','6+6',...names,'Kan ej','Sara B'].join('\n');
 const result=parse(source,players,coaches);
 assert.equal(result.length,24);
 assert.equal(result.filter(p=>p.kind==='player').length,18);
 assert.equal(result.filter(p=>p.kind==='coach').length,6);
});

test('23 November mobile tabs with full-name roster candidates require manual initials review',()=>{
 const players=[
  {id:1,full_name:'Noé Bonnafous Sand'},
  {id:2,full_name:'Oliver Johansson Zoumblios'},
  {id:3,full_name:'Lea Svedlund'},
  {id:4,full_name:'August Hasselberg'},
  {id:5,full_name:'Oliver Eriksson'}
 ];
 const source=['Anmälan','August H Kallad Kommer','Anmälda','Kommer','18+6','Kan ej','1+1','Kallade','6+6','Oliver JZ','August H','Noé BS','Lea S','Oliver E','Kan ej','1+1','Sara B'].join('\n');
 const result=parse(source,players);
 assert.equal(result.length,5);
 assert(result.every(p=>p.exact===false));
 assert.deepEqual([...result.map(p=>p.id)].sort((a,b)=>a-b),[1,2,3,4,5]);
});

test('mobile OCR reads horizontal tab counts and joins split-name candidates safely',()=>{
 const players=[
  {id:1,full_name:'Alex Lind'},
  {id:2,full_name:'Bo Dahl'},
  {id:3,full_name:'Bo Danielsson'},
  {id:4,full_name:'Kim Lund'}
 ];
 const coaches=[{id:5,full_name:'Sam Ek'}];
 const context={players,coaches,equipment:[],leaders:[]};
 vm.createContext(context);
 vm.runInContext(js.slice(begin,end)+';globalThis.verify=text=>({matches:importCandidates(text),count:readAttendanceHeader(text)});',context);
 const source=[
  'Anmälan','Kim L Kallad','Anmälda','Kommer Kan ej Kallade','2+1 1+1 6+6',
  'AlexL','BoD','SamE | Ass. tränare','Kan ej','Kim L'
 ].join('\n');
 const {matches,count}=context.verify(source);
 assert.deepEqual([...count.slice(1)],['2','1']);
 assert.deepEqual([...matches.map(({id,exact})=>[id,exact])],[[1,false],[5,false]]);
});

test('mobile tab counters can be inline or split without importing declined names',()=>{
 const players=[{id:1,full_name:'Alex Lind'},{id:2,full_name:'Kim Lund'}];
 for(const tabs of ['Kan ej 1+0\nKallade 2+0','Kan ej\n1+0\nKallade 2+0']){
  const result=parse('Anmälda\nKommer 1+0\n'+tabs+'\nAlex L\nKan ej 1+0\nKim L',players);
  assert.deepEqual([...result.map(person=>person.id)],[1]);
 }
});

test('manually pasted names work without making headerless image scans eligible',()=>{
 const roster=[{id:1,kind:'player',full_name:'Alex Lind'},{id:2,kind:'coach',full_name:'Kim Lund'}];
 const context={players:[],coaches:[],equipment:[]};
 vm.createContext(context);
 vm.runInContext(js.slice(begin,end)+';globalThis.parse=importCandidates;',context);
 const names='Alex L\nKim Lund';
 assert.deepEqual([...context.parse(names,roster,{manual:true}).map(person=>person.id)],[1,2]);
 assert.equal(context.parse(names,roster).length,0);
 assert.equal(context.parse('Alex L\nKim Lund Kallad',roster,{manual:true}).length,0);
});

test('mobile image requires the green underline under Kommer, irrespective of matching counts',()=>{
 const start=js.indexOf('  function verifyAttendanceTab(');
 const end=js.indexOf('  async function verifyAttendanceImage(',start);
 const context={};
 vm.createContext(context);
 vm.runInContext(js.slice(begin,js.indexOf('  function equipmentCoach(',begin))+js.slice(start,end)+';this.verify=verifyAttendanceTab;',context);
 const width=300,height=160;
 const tsv=['Kommer','Kan','ej','Kallade'].map((name,i)=>[5,1,1,1,1,i+1,[30,130,153,225][i],70,20,10,95,name].join('\t')).join('\n');
 const simulate=tabs=>context.verify(tsv,width,height,(top,length)=>{
  const rgba=new Uint8ClampedArray(width*length*4);
  for(const [tab,y] of tabs){
   for(let x=tab*100;x<(tab+1)*100;x++)rgba[4*((y-top)*width+x)+1]=170;
  }
  return rgba;
 });
 assert.equal(simulate([[0,94]]),true);
 assert.equal(simulate([[1,94]]),false);
 assert.equal(simulate([[2,94]]),false);
 assert.equal(simulate([[0,94],[1,94]]),false);
 assert.equal(simulate([[0,94],[1,95]]),false);
 assert.equal(simulate([]),false);
 assert.equal(context.verify('',width,height,()=>assert.fail('unable to locate tabs')),false);
});

test('cropped Kommer lists preserve roster matching and reject other response labels',()=>{
 const context={players:[{id:1,full_name:'Ada Holm'}],coaches:[{id:2,full_name:'Sam Ek'}],equipment:[{id:'material-3',full_name:'Kim Lund'}]};
 const start=js.indexOf('  function croppedAttendanceText(');
 const end=js.indexOf('  async function readImageText(',start);
 vm.createContext(context);
 vm.runInContext(js.slice(begin,end)+';this.prepare=croppedAttendanceText;this.parse=importCandidates;',context);
 const text='Ada H\nSam E | Tränare\nKim L | Materialförvaltare';
 assert.deepEqual([...context.parse(context.prepare(text)).map(p=>p.kind)],['player','coach','equipment']);
 for(const header of ['Kan ej','Kallade','Anmälan','Kommer Kan ej Kallade']){
  assert.equal(context.prepare(header+'\n'+text),null);
 }
});

test('explicit inline responses are rejected before attendance normalization strips columns',()=>{
 const roster=[{id:1,full_name:'Nina Nordin'},{id:2,full_name:'Mira Sand'},{id:3,full_name:'Klara Kihl'}];
 const context={players:roster,coaches:[],equipment:[],leaders:[]};
 vm.createContext(context);
 vm.runInContext(js.slice(begin,end)+';this.analyze=analyzeAttendanceInputs;',context);
 const positives='Anmälda\nKommer 2+0\nMira Sand\nKlara Kihl';
 const marked=[
  'Nina Nordin | Kan ej','Nina Nordin\tKommer inte','Nina Nordin; Nej',
  'Nina Nordin – Kommer ej','Nina Nordin (Kan ej)','Nina Nordin kan inte',
  'Nina Nordin | Spelare | Ej svarat','Nina Nordin | Kallad','Nina Nordin | Kan ej: sjuk',
  'Nina Nordin | (Avböjt)'
 ];
 for(const line of marked){
  const r=context.analyze(positives+'\n'+line,'');
  assert.equal(r.nonAttending.length,1,line);
  assert.deepEqual([...r.matches.map(p=>p.id)],[2,3],line);
 }
 const conflict=context.analyze('','Anmälda\nKommer 1+0\nNina Nordin | Kan ej\n__OCR_PASS__\nAnmälda\nKommer 1+0\nNina Nordin');
 assert.equal(conflict.nonAttending.length,1,'an alternate OCR pass must not erase the contradictory response');
 const normal=context.analyze(positives+' | kan ej köra till träningen\nKan ej 1+0\nNina Nordin','');
 assert.equal(normal.nonAttending.length,0,'ignore comments and non-attending sections below the Kommer list');
 assert.deepEqual([...normal.matches.map(p=>p.id)],[2,3]);
});
