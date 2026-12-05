import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
const getFile=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const distinct=['Anna Berg','Moa Lund','Erik Gran','Lisa Nord','Alva Ström','Noah Frost','Nora Frisk','Adam Nordin','Ebba Rask','Hugo Karlsson'];
const roster=[...distinct,'Alex Lund','Alex Larsson'].map((full_name,i)=>({id:String(i+1),full_name}));
const source=(tail='Alex L',heading='11 + 2')=>['Anmälda','Kommer '+heading,...distinct,tail,'Sam Ek','Kim Dahl'].join('\n');
async function page(t){
 const dom=new JSDOM(getFile('../traningsgrupper/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://synthetic.invalid/traningsgrupper/?date=2026-12-10',runScripts:'outside-only'});
 const w=dom.window;t.after(()=>w.close());
 await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
 const $=id=>w.document.getElementById(id);
 w.structuredClone=structuredClone;w.setInterval=()=>0;
 let team='NSK Team 18',calls=[],confirmCount=0;
 w.confirm=()=>{confirmCount++;return true;};
 w.Auth={init:async()=>({user:{id:'fixture'}}),activeTeam:()=>team,getToken:()=> 'synthetic'};
 const blank={selected:['12'],selectedCoaches:[],allocation:[['12'],[],[]],goalies:[],goalieCount:0,shirtColorCount:3,hall:'Lilla Hallen'};
 w.SharedTraining={listPlayers:async()=>roster,listCoaches:async()=>[{id:'C1',full_name:'Sam Ek'}],listEquipment:async()=>[{id:'E1',full_name:'Sam Ek',coach_id:'C1'},{id:'E2',full_name:'Kim Dahl'}],listLeaders:async()=>[],calendarTrainings:async()=>[],upcomingDates:()=>[],get:async()=>({session:{...blank,revision:0}}),snapshotSession:async s=>s,calendarHall:async()=>'',save:async(date,draft)=>{calls.push({date,draft});const {base,revision,...session}=draft;return {session,revision:1};},warmImageOcr(){}};
 w.eval(getFile('../nsk-training-draft.js'));w.eval(getFile('../training-groups.js'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 const until=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error($('trainingStatus').textContent+' '+$('trainingImportStatus').textContent);};
 await until(()=>$('trainingRoster').children.length===12);
 const status=()=> $('trainingImportStatus').textContent;
 const read=text=>{$('trainingImportText').value=text;$('trainingImportText').dispatchEvent(new w.Event('input'));$('trainingImportRead').click();};
 const choose=value=>{const select=$('trainingImportIssues').querySelector('select');select.value=value;select.dispatchEvent(new w.Event('change'));};
 return {w,$,read,choose,until,status,calls,confirmCount:()=>confirmCount,swapTeam:()=>{team='Another team';}};
}
test('12 of 13 in the existing form; immediate correction and role-safe save',async t=>{
 const p=await page(t);p.read(source());
 assert.match(p.status(),/^12 av 13 matchade/);
 const root=p.$('trainingImportIssues');assert.equal(root.querySelectorAll('select').length,1);assert.match(root.textContent,/Alex L/);assert.doesNotMatch(root.textContent,/Kontrollera igen|Moa Lund/);
 assert.equal(p.$('trainingImportApply').disabled,true);assert.equal(p.calls.length,0);
 p.choose('player:11');
 assert.match(p.status(),/^13 av 13 matchade/);assert.equal(root.querySelectorAll('select').length,0);
 assert.equal(p.$('trainingImportApply').disabled,false);assert.equal(p.calls.length,0);
 assert.match(p.$('trainingImportEffect').textContent,/2026-12-10/);
 p.$('trainingImportApply').click();await p.until(()=>p.status().includes('Närvaron är sparad'));
 assert.equal(p.confirmCount(),0);assert.equal(p.calls.length,1);
 assert.deepEqual([...p.calls[0].draft.selected],Array.from({length:11},(_,i)=>String(i+1)));
 assert.deepEqual([...p.calls[0].draft.selectedCoaches],['C1','equipment:E1','equipment:E2']);
});
test('undo, explicit unknown lookup and earlier date reset do not save attendance',async t=>{
 const p=await page(t);p.read(source());
 p.choose('player:11');p.$('trainingImportIssues').querySelector('button').click();
 assert.match(p.status(),/^12 av 13/);
 p.read('Alex L\nOkänt Namn');
 p.choose('player:11');
 const rest=p.$('trainingImportIssues').querySelector('select');
 assert(!Array.from(rest.options).some(o=>o.value==='player:11'));
 p.choose('player:12');assert.match(p.status(),/^2 matchade/);
 p.$('trainingDate').value='2026-12-11';p.$('trainingDate').dispatchEvent(new p.w.Event('change'));
 assert(p.$('trainingImportApply').disabled);assert.equal(p.calls.length,0);
 await p.until(()=>p.$('trainingStatus').textContent.includes('2026-12-11'));
});
test('no save when count per role differs, someone declined, or team changed',async t=>{
 const p=await page(t);p.read(source('Alex Lund','10 + 3'));assert(p.$('trainingImportApply').disabled);
 p.read(source('Alex Lund | Kan ej','11 + 2'));assert(p.$('trainingImportApply').disabled);assert.match(p.status(),/pausad/);
 p.read(source());p.swapTeam();p.choose('player:11');assert(p.$('trainingImportApply').disabled);assert.match(p.status(),/Laget har ändrats/);assert.equal(p.calls.length,0);
});
test('OCR accepts no guessed name; a typo can only be fixed with explicit known ID',async t=>{
 const p=await page(t);const parse=p.w.NSKAttendanceImport.importCandidates,known=[{kind:'player',id:'11',full_name:'Alex Lund'}];
 const unknown=[];const text='Anmälda\nKommer 1 + 0\nAlxe Lund';
 assert.equal(parse(text,known,{reviewUnknown:true,onUnmatched:(name)=>unknown.push(name)}).length,0);
 assert.deepEqual(unknown,['Alxe Lund']);
 assert.equal(parse(text,known,{reviewUnknown:true,ocrCorrections:new Map([['Alxe Lund','player:12']])}).length,0);
 assert.equal(parse(text,known,{reviewUnknown:true,ocrCorrections:new Map([['Alxe Lund','player:11']])})[0].id,'11');
 assert.equal(parse('Anmälda\nKommer 1 + 0\nAlxe Lund | Kan ej',known,{reviewUnknown:true,ocrCorrections:new Map([['Alxe Lund | Kan ej','player:11']])}).length,0);
});
