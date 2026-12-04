import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const context={window:{},document:{addEventListener(){}}};
vm.runInNewContext(readFileSync(new URL('../calendar-list.js',import.meta.url),'utf8'),context);
test('calendar interleaves pools and training and puts completed activities after upcoming',()=>{
 const entries=[{kind:'pool',date:'20261108',time:'',finished:false},{kind:'training',date:'20261027',time:'18:00',finished:false},{kind:'training',date:'20261025',time:'',finished:true},{kind:'pool',date:'20261024',time:'',finished:true},{kind:'training',date:'20261107',time:'18:00',finished:false}];
 const result=context.window.NSKCalendarList.sortEntries(entries);
 assert.deepEqual(Array.from(result,item=>item.date),['20261027','20261107','20261108','20261025','20261024']);
 assert.equal(entries[0].date,'20261108');
});

test('start card points at the first valid uncompleted calendar activity',()=>{
 const next=context.window.NSKCalendarList.nextActivity;
 const past={kind:'training',date:'20261101',time:'19:00',finished:true};
 const bad={kind:'training',date:'',time:'',finished:false};
 const first={kind:'pool',date:'20261108',time:'09:00',finished:false};
 const second={kind:'training',date:'20261108',time:'18:00',finished:false};
 assert.equal(next([second,past,bad,first]),first);
 assert.equal(next([past,bad]),null);
});

test('stacked Swedish date is calendar-stable and rejects invalid days',()=>{
 const parts=context.window.NSKCalendarList.calendarDateParts;
 const date=parts('20261206');
 assert.equal(date.iso,'2026-12-06');
 assert.deepEqual([date.weekday,date.day,date.month],['SÖN','06','DEC']);
 assert.match(date.label,/söndag 6 december 2026/);
 assert.equal(parts('2026-02-29'),null);
 assert.equal(parts('2026-13-06'),null);
 assert.equal(parts('2024-02-29').day,'29');
});
test('date tile replaces only the redundant prefix and keeps the venue text',()=>{
 const {calendarActivityName:title,calendarDateParts:parts}=context.window.NSKCalendarList;
 const date=parts('20261206');
 assert.equal(title('Söndag • Poolspel i NSK Arena • 2026-12-06',date),'Poolspel i NSK Arena');
 assert.equal(title('Söndag • 2026-12-06',date),'');
 assert.equal(title('Ort med • internt avskiljare',date),'Ort med • internt avskiljare');
});

test('collapsed pool shows the earliest known start across teams without inventing a time',()=>{
 const first=context.window.NSKCalendarList.poolFirstStart;
 assert.equal(first(['10:20','09:30:00','11:00']),'Första matchstart: 09:30');
 assert.equal(first(['10:20','Tid ej angiven','00:00:00','09:30']),'Tidigaste angivna start: 09:30');
 assert.equal(first(['','00:00','24:25','07:92','12:34:62']),'');
 assert.equal(first([]),'');
});

test('the lazy SvenskaLag pool summary supplies match starts before opening',()=>{
 const src=readFileSync(new URL('../svenskalag-home.js',import.meta.url),'utf8');
 const start=src.indexOf('row.dataset.poolMatchStarts=matches.map');
 assert.ok(start>=0&&start<src.indexOf('appendLazyCalendarCard(row,summary,()=>{',start));
});

test('pool gathering is presented separately without recalculating it or dropping the venue',()=>{
 const split=context.window.NSKCalendarList.poolLocationParts;
 const known=split('Stora hallen • Samling kl 08:30','Samling kl 08:30');
 assert.equal(known.hall,'Stora hallen');
 assert.equal(known.gathering,'Samling kl 08:30');
 assert.equal(split(known.hall,known.gathering).hall,known.hall);
 assert.equal(split('Hallen • Plan 2','').hall,'Hallen • Plan 2');
 assert.equal(split('Samling kl 23:30','Samling kl 23:30').hall,'');
 assert.equal(split('Stora hallen','').gathering,'');
});
