import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {JSDOM}=await import(pathToFileURL(process.env.NSK_JSDOM_MODULE));
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('exercise archive opens compactly, filters all catalog entries, separates files and keeps sources reachable',async()=>{
 const dom=new JSDOM(read('ovningsarkiv/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://test.invalid/ovningsarkiv/',runScripts:'outside-only'});
 const w=dom.window,$=id=>w.document.getElementById(id);
 try{
  await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
  // An unavailable file store must not prevent use of the public exercise index.
  w.eval(read('hockeyakademin-catalog.js'));w.eval(read('rink-exercise-library.js'));w.eval(read('exercise-archive.js'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const button=source=>w.document.querySelector('[data-exercise-source="'+source+'"]');
  assert.equal($('exerciseUpload').hidden,true);
  assert.equal($('exerciseAcademyList').children.length,12);
  assert.equal($('exerciseList').querySelector('details').open,false);
  assert.match($('exerciseList').querySelector('details').textContent,/Material:/);
  assert.equal($('exerciseNskSection').hidden,false);
  button('academy').click();
  assert.equal(button('academy').getAttribute('aria-pressed'),'true');
  assert.equal(button('').getAttribute('aria-pressed'),'false');
  assert.equal($('exerciseNskSection').hidden,true);
  assert.equal($('exerciseFileSection').hidden,true);
  $('exerciseMore').click();
  assert.equal($('exerciseAcademyList').children.length,24);
  $('exerciseSearch').value='TKH - Fri lek';
  $('exerciseSearch').dispatchEvent(new w.Event('input'));
  assert.equal($('exerciseAcademyList').children.length,1);
  assert.equal($('exerciseAcademyList').querySelector('a').href,'https://hockeyakademin.se/ovningar/tkh-fri-lek');
  assert.equal($('exerciseMore').hidden,true);
  $('exerciseSearch').value='unmatched synthetic';
  $('exerciseSearch').dispatchEvent(new w.Event('input'));
  assert.equal($('exerciseEmpty').hidden,false);
  $('exerciseAge').value='TKH';
  $('exerciseAge').dispatchEvent(new w.Event('change'));
  assert.match($('exerciseFilterLabel').textContent,/Filter \(1\)/);
  $('exerciseResetFilters').click();assert.equal($('exerciseAge').value,'');
  $('exerciseUploadToggle').click();
  assert.equal(button('files').getAttribute('aria-pressed'),'true');
  assert.equal($('exerciseFileSection').hidden,false);
  assert.equal($('exerciseUpload').hidden,false);
  assert.equal($('exerciseUploadToggle').getAttribute('aria-expanded'),'true');
  assert.equal($('exerciseBackup').closest('details').open,false);
  $('exerciseUploadClose').click();assert.equal($('exerciseUpload').hidden,true);
  await new Promise(resolve=>setImmediate(resolve));
 }finally{w.close();}
});
