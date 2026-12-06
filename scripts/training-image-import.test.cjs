const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const js=fs.readFileSync('training-groups.js','utf8');
const html=fs.readFileSync('traningsgrupper/index.html','utf8');
test('image import requires explicit confirmation',()=>{
 for(const id of ['trainingImportImages','trainingImportText','trainingImportApply'])assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(html,/id="trainingImportApply" disabled/);
 assert.match(js,/trainingImportApply'\)\.addEventListener\('click'/);
});
test('attendance import replaces old attendance with confirmed unique names',()=>{
 assert.match(js,/if\(uniqueIds\.size===1\)/);
 assert.match(js,/selected=new Set\(approved\.filter\(p=>p\.kind==='player'\)/);
 assert.match(js,/selectedCoaches=new Set\(approved\.filter\(p=>p\.kind==='coach'\)/);
});
test('OCR uses local worker and releases it',()=>{
 assert.match(js,/Tesseract\.createWorker\('swe'(?:,|\))/);
 assert.match(js,/await worker\.setParameters\(\{tessedit_pageseg_mode:'3'\}\)/);
 assert.match(js,/await worker\.terminate\(\)/);
 assert.match(js,/worker\.recognize\(files\[i\],\{\}, \{tsv:verifyTab\}\)/);
});
test('manual text fallback and shared attendance saving remain available',()=>{
 assert.match(js,/trainingImportText/);
 assert.match(js,/SharedTraining\.save\(date/);
 assert.doesNotMatch(js,/localStorage\.setItem\(/);
});

test('selected screenshots are discarded and never previewed or stored',()=>{
 assert.doesNotMatch(html,/id="trainingImportPreviews"/);
 assert.doesNotMatch(js,/createObjectURL\(/);
 assert.match(js,/function clearImportImages\(\)/);
 assert.match(js,/trainingImportImages'\)\.value=''/);
 assert.match(js,/finally\s*\{\s*if\(sequence===readSequence\)clearImportImages\(\)/);
 assert.doesNotMatch(js,/trainingImportText'\)\.value=text/);
});

test('privacy: image input is cleared on early exit and when replacing selection',()=>{
 assert.match(js,/if\(!players\.length&&!coaches\.length&&!equipment\.length\)\{clearImportImages\(\)/);
 assert.match(js,/trainingImportImages'\)\.addEventListener\('change',resetImport\)/);
});

test('training restore remains async for shared API loading',()=>{
 assert.match(js,/async function restore\(\)/);
 assert.match(js,/await SharedTraining\.get\(/);
});

test('queued training saves snapshot group and goalie arrays',()=>{
 assert.match(js,/allocation:allocation\.map\(group=>\[\.\.\.group\]\)/);
 assert.match(js,/goalies:goalies\.filter\(Boolean\)/);
});




test('failed shared save blocks subsequent writes and date changes',()=>{
 assert.match(js,/let saveBlocked=false/);
 assert.match(js,/saveBlocked=true/);
 assert.match(js,/if\(saveBlocked\)return/);
 assert.match(js,/if\(saveBlocked\)\{/);
});

test('unnamed goalie places do not block saving',()=>{
 assert.doesNotMatch(js,/Välj namn för alla målvakter/);
});




test('import uses a summary and asks before applying incomplete attendance',()=>{
 assert.doesNotMatch(html,/id="trainingImportReview"/);
 assert.match(js,/const approved=importMatches\.filter\(person=>person\.kind!=='leader'\)/);
 assert.match(js,/matchedPlayers!==result\.count\.players/);
 assert.match(js,/matchedStaff!==result\.count\.staff/);
 assert.match(js,/window\.confirm\(/);
});

test('OCR matches first name and surname initial within noisy lines',()=>{
 assert.match(js,/const initials=parts\.slice\(1\)/);
 assert.match(js,/uniqueIds\.size===1/);
 assert.match(js,/fullMatch\|\|shortMatch/);
});

test('attendance parsing matches abbreviated Swedish names and excludes non-attendees',()=>{
 const vm=require('node:vm');
 const begin=js.indexOf('  const normalized =');
 const end=js.indexOf('  async function readImageText(',begin);
 assert.ok(begin>=0&&end>begin);
 const roster=[
  {id:1,full_name:'Peter Hasselberg'},
  {id:2,full_name:'Viggo Kronvall'},
  {id:3,full_name:'Olle Åstrand'},
  {id:4,full_name:'Oliver Englund'},
  {id:5,full_name:'Oliver Johansson'}
 ];
 const context={players:roster,equipment:[],coaches:[]};
 vm.createContext(context);
 vm.runInContext(js.slice(begin,end)+';globalThis.parseAttendance=importCandidates;',context);
 const matches=context.parseAttendance('Anmälan\nPeter H Kommer\nAnmälda\nKommer 14+9\nPeter H\nViggo K\nOlle Å | Huvudtränare\nOliver E\nOliver J\nKan ej 4+4\nPeter H');
 assert.equal(matches.length,5);
 assert.deepEqual([...matches.map(p=>p.id)].sort((a,b)=>a-b),[1,2,3,4,5]);
});

test('SvenskaLag 14+9 count accepts inline or wrapped whitespace',()=>{
 const vm=require('node:vm');
 const begin=js.indexOf('  function readAttendanceHeader(');
 const end=js.indexOf('  function importCandidates(',begin);
 const read=vm.runInNewContext(js.slice(begin,end)+';readAttendanceHeader;');
 for(const input of ['Kommer 14+9','Kommer\n14 + 9','Kommer\t14+9']){
  assert.deepEqual([...read(input).slice(1)],['14','9']);
 }
});

test('SvenskaLag initials resolve compound surnames and Swedish names',()=>{
 const vm=require('node:vm');
 const begin=js.indexOf('  const normalized =');
 const end=js.indexOf('  async function readImageText(',begin);
 const context={players:[
  {id:1,full_name:'Noé Bonnafous Sand'},
  {id:2,full_name:'Oliver Johansson Zoumblios'},
  {id:3,full_name:'Agnes Danielsson'},
  {id:4,full_name:'Theo Ydrenius'}
 ],equipment:[],coaches:[]};
 vm.createContext(context);
 vm.runInContext(js.slice(begin,end)+';globalThis.parseAttendance=importCandidates;',context);
 const matches=context.parseAttendance('Anmälda\nKommer 14+9\nNoé BS\nOliver JZ\nAgnes D\nTheo Y');
 assert.equal(matches.length,4);
 assert.ok(matches.every(p=>!p.exact));
});

test('shirt colors support red, white, black, green, yellow and blue in order',()=>{
 assert.match(js,/let shirtColorCount = 3/);
 assert.match(js,/shirtColorCount=Number\(\$\('trainingShirtColorCount'\)\.value\)/);
 for(const n of ['2','3','4','5','6'])assert.ok(html.includes('value="'+n+'"'));
 assert.ok(js.indexOf("name:'Röd'")<js.indexOf("name:'Vit'"));
 assert.ok(js.indexOf("name:'Vit'")<js.indexOf("name:'Svart'"));
 assert.ok(js.indexOf("name:'Svart'")<js.indexOf("name:'Grön'"));
 assert.ok(js.indexOf("name:'Grön'")<js.indexOf("name:'Gul'"));
 assert.ok(js.indexOf("name:'Gul'")<js.indexOf("name:'Blå'"));
});

test('desktop table skips the response tabs and ignores a leading OCR table border',()=>{
 const vm=require('node:vm');
 const begin=js.indexOf('  const normalized ='),end=js.indexOf('  async function readImageText(',begin);
 const context={players:[{id:1,full_name:'Anna Testsson'},{id:2,full_name:'Erik Exempelsson'}],equipment:[],coaches:[{id:3,full_name:'Patrik Ledarsson'}]};
 vm.createContext(context);vm.runInContext(js.slice(begin,end)+';globalThis.parseAttendance=importCandidates;',context);
 const result=context.parseAttendance('Anmälan\nErik Exempelsson Kan ej\nAnmälda\nKan ej Kallade\n4+5 4+3\nNamn Anmäld\n| Anna Testsson 20 okt, 20:14\nPatrik Ledarsson | Tränare 20 okt, 21:00');
 assert.deepEqual([...result.map(x=>x.id)],[]); // Without a verified Kommer header, fail closed
});

test('Kommer matches equipment managers separately and excludes Kan ej',()=>{
 const vm=require('node:vm');
 const start=js.indexOf('  const normalized =');const end=js.indexOf('  async function readImageText(',start);
 const context={players:[],coaches:[],equipment:[{id:'12345678-1234-1234-1234-123456789abc',full_name:'Anna Testsson'}]};
 vm.runInNewContext(js.slice(start,end)+';this.parse=importCandidates;',context);
 const matched=context.parse('Anmälda\nKommer 0+1\nNamn\nAnna Testsson | Materialare\nKan ej\nErik Exempelsson');
 assert.equal(matched.length,1);assert.equal(matched[0].kind,'equipment');assert.equal(matched[0].full_name,'Anna Testsson');
});

test('a coach with material duties is one safe import match carrying both roles; leaders are recognized separately',()=>{
 const vm=require('node:vm'),start=js.indexOf('  const normalized ='),end=js.indexOf('  async function readImageText(',start);
 const context={players:[{id:1,full_name:'Anna Spelare'}],coaches:[{id:8,full_name:'Patrik Tränare'}],equipment:[{id:'material-8',coach_id:8,full_name:'Patrik Tränare'},{id:'material-9',full_name:'Erik Material'}],leaders:[{id:'leader-1',full_name:'Lisa Lagledare'}]};
 vm.runInNewContext(js.slice(start,end)+';this.parse=importCandidates;',context);
 const matches=context.parse('Anmälda\nKommer 1+3\nAnna Spelare\nPatrik Tränare\nErik Material\nLisa Lagledare\nKan ej\nAnnan Person');
 assert.equal(matches.length,4);const coach=matches.find(p=>p.kind==='coach');assert.equal(coach.id,8);assert.deepEqual([...coach.equipmentIds],['material-8']);assert.equal(matches.filter(p=>p.kind==='equipment').length,1);assert.equal(matches.filter(p=>p.kind==='leader').length,1);assert(matches.every(p=>p.exact));
});

test('Kommer inte and Kommer ej are negative headers, never the active Kommer list',()=>{
 const vm=require('node:vm'),start=js.indexOf('  const normalized ='),end=js.indexOf('  async function readImageText(',start);
 const context={players:[{id:1,full_name:'Spelare Ett'},{id:2,full_name:'Spelare Två'}],coaches:[],equipment:[],leaders:[]};
 vm.runInNewContext(js.slice(start,end)+';this.parse=importCandidates;this.crop=croppedAttendanceText;',context);
 for(const label of ['Kommer inte','Kommer ej']){
  assert.deepEqual([...context.parse('Anmälda\nKommer 1+0\nSpelare Ett\n'+label+'\nSpelare Två',undefined,{manual:true}).map(p=>p.id)],[1]);
  assert.equal(context.parse('Anmälda\n'+label+' 1+0\nSpelare Två',undefined,{manual:true}).length,0);
  assert.equal(context.crop(label+'\nSpelare Två'),null);
 }
});

test('Å/A collisions cannot assign another role: exact pasted names work and ambiguous OCR does not guess',()=>{
 const vm=require('node:vm'),start=js.indexOf('  const normalized ='),end=js.indexOf('  async function readImageText(',start);
 const context={players:[{id:1,full_name:'Alex Ågren'}],coaches:[{id:7,full_name:'Alex Agren'}],equipment:[{id:'m-7',coach_id:7,full_name:'Alex Agren'}],leaders:[]};
 vm.runInNewContext(js.slice(start,end)+';this.parse=importCandidates;',context);
 const ambiguous=[];
 const opts={onAmbiguous:name=>ambiguous.push(name)};
 assert.equal(context.parse('Anmälda\nKommer 1+0\nAlex Ågren',undefined,opts).length,0);
 assert.deepEqual(ambiguous,['Alex Ågren']);
 const exact=context.parse('Alex A\u030agren',undefined,{manual:true});
 assert.equal(exact.length,1);assert.equal(exact[0].kind,'player');assert.equal(exact[0].id,1);
 const coach=context.parse('Alex Agren',undefined,{manual:true});
 assert.equal(coach.length,1);assert.equal(coach[0].kind,'coach');assert.deepEqual([...coach[0].equipmentIds],['m-7']);
 context.coaches[0].full_name='Alex Ågren';
 assert.equal(context.parse('Alex Ågren',undefined,{manual:true,...opts}).length,0,'identical people in different roles still require manual selection');
});

function attendanceUi({save,ocr=[],selected=[],selectedCoaches=[],selectedEquipment=[],confirm=true}={}){
 const vm=require('node:vm');
 const parserStart=js.indexOf('  const normalized =');
 const parserEnd=js.indexOf('  let restoreGeneration=',parserStart);
 const importStart=js.indexOf('  // Import is explicitly reviewed');
 const importEnd=js.indexOf('  window.NSKAttendanceImport=',importStart);
 const nodes=new Map(),writes=[],confirmations=[];
 const element=(tag='')=>({tag,value:'',files:[],disabled:false,textContent:'',events:new Map(),children:[],
  append(...children){this.children.push(...children);},
  replaceChildren(...children){this.children=[...children];},
  get options(){return this.children;},
  querySelector(tag){return this.children.find(x=>x.tag===tag)||null;},
  setAttribute(){},
  addEventListener(event,cb){this.events.set(event,[...(this.events.get(event)||[]),cb]);}});
 const node=id=>{
  if(!nodes.has(id))nodes.set(id,element());

  return nodes.get(id);
 };
 node('trainingDate').value='2026-12-07';
 const context={
  players:[{id:1,full_name:'Ada Holm'},{id:2,full_name:'Nina Sund'}],
  coaches:[{id:7,full_name:'Sam Ek'}],
  equipment:[{id:'m-7',coach_id:7,full_name:'Sam Ek'},{id:'m-9',full_name:'Kim Lund'}],
  leaders:[{id:'l-1',full_name:'Robin Alm'}],
  selected:new Set(selected),selectedCoaches:new Set(selectedCoaches),selectedEquipment:new Set(selectedEquipment),
  loadedDate:'2026-12-07',team:'NSK Test',Auth:{activeTeam:()=>context.teamNow},
  teamNow:'NSK Test',$:node,Option:function(text,value){this.text=this.textContent=text;this.value=value;},document:{createElement:element},window:{confirm:text=>{confirmations.push(text);return confirm;}},
  captureTraining:()=>({selected:[...context.selected],selectedCoaches:[
   ...context.selectedCoaches,...[...context.selectedEquipment].map(id=>'equipment:'+id)]}),
  persist:()=>{const snapshot=context.captureTraining();writes.push(snapshot);return Promise.resolve(save?save(snapshot):snapshot);}
 };
 for(const name of ['reconcileGoalieAttendance','balanceColorGroups','renderRoster','renderCoaches','renderEquipment','renderGoalieSelectors','renderGroups'])context[name]=()=>{};
 vm.runInNewContext(js.slice(parserStart,parserEnd)+js.slice(importStart,importEnd)+
  ';readImageText=async()=>ocr.join("\\n__OCR_PASS__\\n");initImport();',Object.assign(context,{ocr}));
 const fire=async(id,event='click')=>{for(const cb of node(id).events.get(event)||[])await cb();};
 return {node,context,fire,writes,confirmations};
}

test('complete pasted Kommer list saves all three roles, counts a dual role once and skips lagledare',async()=>{
 const ui=attendanceUi();
 ui.node('trainingImportText').value='Anmälan\nKommer 9+9\nAnmälda\nKommer 1+3\nAda H\nSam E\nKim L\nRobin Alm\nKan ej\nNina Sund';
 await ui.fire('trainingImportRead');
 assert.equal(ui.node('trainingImportApply').disabled,false);
 assert.equal(ui.writes.length,0);
 await ui.fire('trainingImportApply');
 assert.deepEqual(ui.writes,[{selected:['1'],selectedCoaches:['7','equipment:m-7','equipment:m-9']}]);
 assert.equal(ui.confirmations.length,0);
 assert.match(ui.node('trainingImportStatus').textContent,/3 deltagare.*sparad/);
});

test('inline summary counts adds, removals and linked roles without opening a name list',async()=>{
 const ui=attendanceUi({selected:['2'],selectedCoaches:['7'],selectedEquipment:['m-7'],confirm:false});
 ui.node('trainingImportText').value='Ada Holm\nSam Ek\nKim Lund';
 await ui.fire('trainingImportRead');
 await ui.fire('trainingImportApply');
 assert.match(ui.node('trainingImportEffect').textContent,/2 läggs till, 1 tas bort, 1 oförändrad/);
 assert.match(ui.confirmations[0],/totalsiffra kunde inte kontrolleras/);
 assert.doesNotMatch(ui.confirmations[0],/Sam Ek|Nina Sund|Kim Lund/);
 assert.equal(ui.writes.length,0);
 assert.deepEqual([...ui.context.selected],['2']);
});

test('a material manager gaining the linked coach role is not a new attendee',async()=>{
 const ui=attendanceUi({selectedEquipment:['m-7'],confirm:false});
 ui.node('trainingImportText').value='Sam Ek';
 await ui.fire('trainingImportRead');
 await ui.fire('trainingImportApply');
 assert.match(ui.node('trainingImportEffect').textContent,/0 läggs till, 0 tas bort, 0 oförändrade, 1 med ändrad roll/);
 assert.equal(ui.writes.length,0);
});

test('pasting an unknown name or incomplete counted list cannot overwrite saved attendance',async()=>{
 const ui=attendanceUi();
 for(const [text,reason] of [['Ada Holm\nTova Vik',/1 rad behöver kontrolleras/],
  ['Anmälda\nKommer 2+0\nAda Holm',/Antalet per roll stämmer inte/]]){
  ui.node('trainingImportText').value=text;
  await ui.fire('trainingImportRead');
  assert.match(ui.node('trainingImportStatus').textContent,reason);
  if(text.includes('Tova Vik'))assert.match(ui.node('trainingImportIssues').children[0].children[0].textContent,/Tova Vik · Ingen säker match/);
  assert.equal(ui.node('trainingImportApply').disabled,true);
  await ui.fire('trainingImportApply');
 }
 assert.equal(ui.writes.length,0);
 assert.equal(ui.confirmations.length,0);
});

test('different counts from OCR passes block import even if one count matches the roster',async()=>{
 const ui=attendanceUi({ocr:['Anmälda\nKommer 1+0\nAda Holm','Anmälda\nKommer\n2+0\nAda Holm']});
 ui.node('trainingImportImages').files=[{type:'image/png'}];
 await ui.fire('trainingImportRead');
 assert.match(ui.node('trainingImportStatus').textContent,/Importen är pausad|inte läsas entydigt/);
 assert.equal(ui.node('trainingImportApply').disabled,true);
 await ui.fire('trainingImportApply');
 assert.equal(ui.writes.length,0);
});

test('team switch after reading invalidates import and write failure is never reported as saved',async()=>{
 const stale=attendanceUi();
 stale.node('trainingImportText').value='Ada Holm';
 await stale.fire('trainingImportRead');
 stale.context.teamNow='NSK Other';
 await stale.fire('trainingImportApply');
 assert.match(stale.node('trainingImportStatus').textContent,/Laget har ändrats/);
 assert.equal(stale.writes.length,0);
 const disrupted=attendanceUi({save:()=>null});
 disrupted.node('trainingImportText').value='Ada Holm';
 await disrupted.fire('trainingImportRead');
 await disrupted.fire('trainingImportApply');
 assert.match(disrupted.node('trainingImportStatus').textContent,/inte bekräftad/);
});

test('shirt-color picker has short mobile labels and retains all settings and the default',()=>{
 const picker=html.match(/<select id="trainingShirtColorCount">([\s\S]*?)<\/select>/);
 assert.ok(picker);
 const values=[...picker[1].matchAll(/<option value="([2-6])"( selected)?>([^<]+)<\/option>/g)];
 assert.deepEqual(values.map(([,value,,label])=>[value,label]),['2','3','4','5','6'].map(n=>[n,n+' färger']));
 assert.deepEqual(values.filter(([, ,selected])=>selected).map(([,value])=>value),['3']);
});

function fixtureForSplitTabs({greenTab=0, firstCount, recoveredCount='1+0', groupedFirst=false, cropped=false, focusedText}={}){
 const vm=require('node:vm');
 const modes=[], inputs=[];
 const width=300,height=160;
 const tabRow=(split)=>['Kommer','Kan','ej','Kallade'].map((word,i)=>
   [5,1,split&&i===3?2:1,1,1,i+1,[30,130,153,225][i],70,20,10,95,word].join('\t')
 ).join('\n');
 const primary=cropped?'Ari Back':firstCount
   ? 'Anmälda\nKommer '+firstCount+'\nAri Back\nKallade'
   : 'Anmälda\nKommer Kan ej\n1+0 1+0\nAri Back\nKallade\n2+0';
 const recovered='Anmälda\nKommer Kan ej Kallade\n'+recoveredCount+' 1+0 2+0\nAri Back';
 const file={type:'image/png',name:'test.png'};
 let terminated=false,needsReview=false;
 const context={
   window:{Tesseract:{createWorker:async()=>({
     setParameters:async(params)=>modes.push(params.tessedit_pageseg_mode),
     recognize:async(input,opts,output)=>{
       inputs.push([input,output?.tsv]);
       if(input!==file&&focusedText)return {data:{text:focusedText}};
       return modes.at(-1)==='3'
         ? {data:{text:groupedFirst?recovered:primary,tsv:cropped?'':tabRow(!groupedFirst)}}
         : {data:{text:recovered,tsv:tabRow(false)}};
     },
     terminate:async()=>{terminated=true}
   })}},
   createImageBitmap:async()=>({width,height,close(){}}),
   document:{createElement:()=>({getContext:()=>({
     drawImage(){},
     getImageData(x,top,w,h){
       const data=new Uint8ClampedArray(w*h*4);
       if(greenTab>=0&&top<=94&&top+h>94)
         for(let column=greenTab*100;column<(greenTab+1)*100;column++)data[4*((94-top)*w+column)+1]=170;
       return {data};
     }
   })})},
   console:{warn(){}}
 };
 vm.createContext(context);
 vm.runInContext(js.slice(js.indexOf('  const normalized ='),js.indexOf('  let importSourceCount='))+
   ';this.run=recognizeImages;this.count=attendanceSourceCount;',context);
 const run=()=>context.run([file],text=>[{kind:'player',id:1},...(text.includes('Bo Dahl')?[{kind:'player',id:2}]:[])],()=>{},{verifyTab:true,onCropped:()=>{needsReview=true}});
 return {run,modes,inputs,file,result:()=>({terminated,needsReview}),count:context.count};
}

test('split tab labels retry with row layout and only verified text is used',async()=>{
 const f=fixtureForSplitTabs();
 assert.match(await f.run(),/Kommer Kan ej Kallade\n1\+0/);
 assert.deepEqual(f.modes,['3','6']);
 assert.deepEqual(f.inputs,[[f.file,true],[f.file,true]]);
 assert.deepEqual(f.result(),{terminated:true,needsReview:false});
});

test('retry does not accept a missing green line or one under either wrong tab',async()=>{
 for(const greenTab of [-1,1,2]){
   const f=fixtureForSplitTabs({greenTab});
   await assert.rejects(f.run(),/Fliken Kommer kunde inte verifieras/);
   assert.deepEqual(f.modes,['3','6']);
   assert.equal(f.result().terminated,true);
 }
});

test('retry does not override a conflicting independently read count',async()=>{
 const f=fixtureForSplitTabs({firstCount:'2+0'});
 await assert.rejects(f.run(),/Svenskalags antal kunde inte läsas entydigt/);
 assert.equal(f.result().terminated,true);
});

test('an already verified screenshot does not take the extra pass',async()=>{
 const f=fixtureForSplitTabs({groupedFirst:true});
 assert.match(await f.run(),/Ari Back/);
 assert.deepEqual(f.modes,['3']);
 assert.deepEqual(f.result(),{terminated:true,needsReview:false});
});

test('an incomplete verified list retries only the name column below Kommer',async()=>{
 const f=fixtureForSplitTabs({groupedFirst:true,recoveredCount:'2+0',focusedText:'Ari Back\nBo Dahl'});
 assert.equal(await f.run(),'Anmälda\nKommer 2+0\nAri Back\nBo Dahl');
 assert.deepEqual(f.modes,['3','6','3']);
 assert.equal(f.inputs.length,2);
 assert.notEqual(f.inputs[1][0],f.file);
 assert.equal(f.result().terminated,true);
});
