import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const home=read('home-training.js');
const prefix=home.slice(home.indexOf('  function setupPoolScheduleEditor('),home.indexOf('  function setupCalendarImport('))
 .replace('import(source.href)','loadEditor(source.href)');
function fixture(loadEditor){
 let click;const dialogs=[],controls=new Map();
 const document={
  addEventListener(type,fn){assert.equal(type,'click');click=fn;},
  body:{append(){}},createElement(tag){assert.equal(tag,'dialog');
   const dialog={open:false,showModal(){this.open=true;},close(){this.open=false;},remove(){this.removed=true;},
    querySelector(s){if(!controls.has(s))controls.set(s,{});return controls.get(s);}};
   dialogs.push(dialog);return dialog;}
 };
 vm.runInNewContext(prefix+'\nsetupPoolScheduleEditor();',
  {document,window:{NSK_VERSION:'12'},URL,nskVersionRoot:()=>new URL('https://nsk.test/NSK-2026/'),loadEditor});
 const press=(trigger={disabled:false})=>click({target:{closest:()=>trigger},preventDefault(){},stopPropagation(){}});
 return {dialogs,controls,press};
}

test('calendar does not request the optional editor script at startup',()=>{
 assert.doesNotMatch(read('startsida/index.html'),/pool-schedule-editor\.js/);
 let loads=0;fixture(()=>{loads++;});
 assert.equal(loads,0);
 assert.match(read('pool-schedule-editor.js'),/export async function fillPoolScheduleEditor/);
});

test('first edit click synchronously opens a cancellable loading dialog and then fills it',async()=>{
 let release;let filled;const urls=[];
 const f=fixture(url=>{urls.push(url);return new Promise(resolve=>{release=resolve;});});
 const trigger={disabled:false,dataset:{editMatchSchedule:'17'}};
 const pending=f.press(trigger);
 const dialog=f.dialogs[0];
 assert.equal(dialog.open,true);assert.match(dialog.innerHTML,/Hämtar matchuppgifter/);
 assert.equal(typeof f.controls.get('[data-loading-cancel]').onclick,'function');
 assert.equal(trigger.disabled,true);
 await f.press();
 assert.deepEqual(urls,['https://nsk.test/NSK-2026/pool-schedule-editor.js?v=12']);
 release({fillPoolScheduleEditor:(...args)=>{filled=args;}});
 await pending;
 assert.deepEqual(filled,[dialog,trigger]);
 assert.equal(trigger.disabled,false);
});

test('cancelling while code loads leaves dialog closed and never opens or fills it again',async()=>{
 let release;let fills=0;
 const f=fixture(()=>new Promise(resolve=>{release=resolve;}));
 const trigger={disabled:false};const pending=f.press(trigger);
 f.controls.get('[data-loading-cancel]').onclick();
 release({fillPoolScheduleEditor:()=>{fills++;}});
 await pending;
 assert.equal(f.dialogs[0].open,false);
 assert.equal(fills,0);
 assert.equal(trigger.disabled,false);
});

test('a failed optional load stays cancellable and a later click can retry',async()=>{
 let count=0;let fills=0;
 const urls=[];const f=fixture(async url=>{urls.push(url);if(++count===1)throw Error('Offline');return {fillPoolScheduleEditor:()=>{fills++;}};});
 const trigger={disabled:false};
 await f.press(trigger);
 assert.equal(f.controls.get('[role=status]').textContent,'Offline');
 assert.equal(trigger.disabled,false);
 f.controls.get('[data-loading-cancel]').onclick();
 await f.press(trigger);
 assert.equal(f.dialogs[0].removed,true);
 assert.equal(f.dialogs[1].open,true);
 assert.equal(fills,1);
 assert.match(urls[0],/v=12$/);assert.match(urls[1],/v=12&retry=1$/);
});
