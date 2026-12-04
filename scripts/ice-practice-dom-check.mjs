import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {JSDOM}=await import(pathToFileURL(process.env.NSK_JSDOM_MODULE));
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('local practice planner does not save until explicitly instructed, and reopens modified plans',async()=>{
 const dom=new JSDOM(read('ovningsarkiv/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://test.invalid/ovningsarkiv/?visa=ispass',runScripts:'outside-only'});
 const w=dom.window,$=id=>w.document.getElementById(id);
 try{
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  w.confirm=()=>true;
  for(const name of ['rink-exercise-library.js','ice-practice-planner.js'])w.eval(read(name));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  assert.equal($('icePlannerPage').hidden,false);assert.equal($('exerciseArchiveMain').hidden,true);
  $('iceBrief').value='45 minuter för 16 U9-spelare, två stationer, fokus på passningar.';
  $('iceBriefRead').click();
  assert.equal($('iceAge').value,'U9');assert.equal($('icePlayers').value,'16');
  $('iceForm').dispatchEvent(new w.Event('submit',{cancelable:true}));
  assert.match($('iceRotation').textContent,/8 \+ 8/);
  assert.equal(w.localStorage.getItem('nsk_ispass_local_v1'),null);
  const two=$('iceExercises').children[2].querySelector('select');
  two.value='shoot';two.dispatchEvent(new w.Event('change'));
  assert.match($('iceExercises').children[2].textContent,/Skott från nära håll/);
  $('iceSave').click();
  assert.match($('iceSaveStatus').textContent,/sparat/);
  assert.equal(JSON.parse(w.localStorage.getItem('nsk_ispass_local_v1'))[0].plan.exercises[2].id,'shoot');
  $('iceSaved').querySelector('button').click();
  assert.match($('iceExercises').children[2].textContent,/Skott från nära håll/);
  const before=w.localStorage.getItem('nsk_ispass_local_v1');
  $('icePlayers').value='20';$('icePlayers').dispatchEvent(new w.Event('input'));
  assert.equal($('iceFormMismatch').hidden,false);
  assert.match($('iceMismatchFields').textContent,/16 i förslaget, 20 i formuläret/);
  assert.match($('icePlanSummary').textContent,/16 spelare/);
  assert.equal($('iceSave').disabled,true);
  $('iceSave').click();
  assert.equal(w.localStorage.getItem('nsk_ispass_local_v1'),before);
  $('iceUsePlanSettings').click();
  assert.equal($('icePlayers').value,'16');assert.equal($('iceSave').disabled,false);
  assert.match($('iceExercises').children[2].textContent,/Skott från nära håll/);
  $('iceBrief').value='40 minuter för 20 spelare, fyra stationer och fokus på skott med högt tempo';
  $('iceBriefRead').click();
  assert.match($('iceBriefReadout').textContent,/Spelare: 20.*Istid: 40 min.*Fokus: Skott/);
  assert.match($('iceBriefKept').textContent,/Ålder: U9.*Stationer: 2/);
  assert.match($('iceBriefIssues').textContent,/Stationer: ange 1–3/);
  assert.match($('iceBriefIssues').textContent,/högt tempo/);
  assert.equal($('iceSave').disabled,true);
  $('iceMakeUpdated').click();
  assert.match($('icePlanSummary').textContent,/40 min · 20 spelare/);
  assert.equal($('iceMismatch').hidden,true);
  assert.equal($('iceSave').disabled,false);
  assert.equal(w.localStorage.getItem('nsk_ispass_local_v1'),before);
  await new Promise(resolve=>setImmediate(resolve));
 }finally{w.close();}
});

test('opening a saved pass reveals the selected exercise action in the pass without saving changes',async()=>{
 const dom=new JSDOM(read('ovningsarkiv/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{
  url:'https://test.invalid/ovningsarkiv/?visa=ispass&mall=tvapass-till-mal&niva=U9&grupp=8&isyta=quarter',runScripts:'outside-only'});
 const w=dom.window,$=id=>w.document.getElementById(id);
 try{
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  w.localStorage.setItem('nsk_ispass_local_v1',JSON.stringify([{id:'demo',title:'Testpass',plan:{settings:{age:'U9',players:8,minutes:45,stations:1,focus:'pass'},exercises:[]}}]));
  let reveals=0;$('iceResult').scrollIntoView=()=>reveals++;
  for(const name of ['rink-exercise-library.js','nsk-drill-templates.js','ice-practice-planner.js'])w.eval(read(name));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const before=w.localStorage.getItem('nsk_ispass_local_v1');
  const panel=$('iceSelectedDrillInPlan'),button=$('iceUseSelectedDrill');
  assert.equal(panel.hidden,true);
  $('iceSaved').querySelector('button').click();
  assert.equal(reveals,1);
  assert.equal(w.document.activeElement.id,'iceResultHeading');
  assert.equal(panel.hidden,false);
  assert.ok($('iceResult').contains(button));
  assert.equal($('iceSelectedDrillAction').hidden,false);
  assert.equal($('iceSelectedDrillInPlanTitle').textContent,'Två pass före mål');
  button.click();
  assert.match($('iceSelectedDrillResult').textContent,/finns i avslut/);
  assert.equal($('iceSelectedDrillAction').hidden,true);
  assert.equal(w.localStorage.getItem('nsk_ispass_local_v1'),before);
  $('iceSave').click();
  assert.equal(JSON.parse(w.localStorage.getItem('nsk_ispass_local_v1'))[0].plan.exercises.at(-1).title,'Två pass före mål');
 }finally{w.close();}
});
