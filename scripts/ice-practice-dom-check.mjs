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
  await new Promise(resolve=>setImmediate(resolve));
 }finally{w.close();}
});
