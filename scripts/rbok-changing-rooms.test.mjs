import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseChangingRooms,fetchChangingRooms,runChangingRoomCheck,refreshChangingRooms} from '../worker/rbok-changing-rooms.js';
const context={};vm.runInNewContext(readFileSync(new URL('../changing-rooms.js',import.meta.url),'utf8'),context);
const match=context.NSKChangingRooms.match;
const row=(team='NSK 18',room='10',day='Sön 25 Okt',assignedTo='Ishockey',hall='Lilla')=>`<tr><td>${day}</td><td>12:45 - 15:30</td><td>Rosvalla / ${hall} ishallen / Omkl. ${room}</td><td>Nyk&#xF6;pings Sportklubb <div>${team}</div></td><td>${assignedTo}</td></tr>`;
const board=(...rows)=>'<table><tbody>'+rows.join('')+'</tbody></table>';
test('board entities, dates and explicit Team 18 are parsed; other teams and generic club ignored',()=>{
 const rows=parseChangingRooms(board(row(),row('J18 Allettan'),row(''),row('NSK 16, NSK 15'),row('NSK 18','11')),'2026-10-25');
 assert.equal(rows.length,2);assert.equal(rows[0].date,'2026-10-25');assert.equal(rows[0].room,'10');
 assert.equal(match(rows,'2026-10-25','Lilla Hallen','13:45–15:00'),' Omkl. 10 och 11');
});
test('missing time, wrong hall/date and bookings not covering training never match',()=>{
 const rows=parseChangingRooms(board(row()),'2026-10-25');
 for(const args of [['2026-10-25','Stora hallen','13:45–15:00'],['2026-10-26','Lilla hallen','13:45–15:00'],['2026-10-25','Lilla hallen',''],['2026-10-25','Lilla hallen','15:00–16:00']])assert.equal(match(rows,...args),'');
});
test('duplicate rows collapse, two rooms sort numerically, excess conflicts hidden',()=>{
 const rows=parseChangingRooms(board(row('NSK 18','11'),row(),row()),'2026-10-25');
 assert.equal(match(rows,'2026-10-25','Lilla hallen','13:45–15:00'),' Omkl. 10 och 11');
 rows.push({...rows[0],room:'12'});assert.equal(match(rows,'2026-10-25','Lilla hallen','13:45–15:00'),'');
});
test('year rollover resolves only near the check date; malformed/old dates fail closed',()=>{
 assert.equal(parseChangingRooms(board(row('NSK 18','10','Fre 1 Jan')),'2026-12-31')[0].date,'2027-01-01');
 assert.equal(parseChangingRooms(board(row('NSK 18','10','Sön 25 Okt')),'2026-12-31').length,0);
 assert.throws(()=>parseChangingRooms('<html>Error</html>','2026-10-25'));
});
test('bounded fetch rejects bad responses and oversized streamed bodies',async()=>{
 await assert.rejects(fetchChangingRooms(async()=>new Response('oops',{status:500}),null));
 await assert.rejects(fetchChangingRooms(async()=>new Response('x'.repeat(524289),{headers:{'content-type':'text/html'}}),null),/large/);
});
function envWith(items=[]){let saved=null;return {env:{NSK_ENABLE_SVENSKALAG_AUTO_SYNC:'true',NSK_SVENSKALAG_TEAM_ID:'NSK Team 18',NSK_TRAINERS:{get:async()=>saved,put:async(_,v)=>{saved=JSON.parse(v);}},AUTH_DB:{prepare:()=>({bind:()=>({all:async()=>({results:items.map(x=>({event_json:JSON.stringify(x)}))})})})}},get:()=>saved};}
const fetchBoard=async()=>new Response(board(row()),{headers:{'content-type':'text/html'}});
test('10:00 check follows Stockholm winter and summer time, duplicates skipped',async()=>{
 for(const instant of ['2026-10-25T09:00:00Z','2026-07-01T08:00:00Z']){
  const fixture=envWith();assert.equal((await runChangingRoomCheck(fixture.env,new Date(instant),fetchBoard)).checked,true);
  assert.equal((await runChangingRoomCheck(fixture.env,new Date(instant),fetchBoard)).skipped,'already checked');
 }
});
test('extra check approximately two hours before calendar training; no fetch when not due',async()=>{
 const fixture=envWith([{startTime:'17:45'}]);
 assert.equal((await runChangingRoomCheck(fixture.env,new Date('2026-10-26T14:45:00Z'),fetchBoard)).checked,true);
 const other=envWith([{startTime:'17:45'}]);assert.equal((await runChangingRoomCheck(other.env,new Date('2026-10-26T12:00:00Z'),()=>{throw Error('Must not fetch');})).skipped,'not due');
});
test('failed fetch preserves prior snapshot and isolated deployments cannot scrape',async()=>{
 assert.equal((await runChangingRoomCheck({NSK_ISOLATED_MODE:'true'})).skipped,'disabled');
 const fixture=envWith();await assert.rejects(runChangingRoomCheck(fixture.env,new Date('2026-10-25T09:00:00Z'),async()=>{throw Error('offline');}));assert.equal(fixture.get(),null);
});

test('manual room refresh bypasses saved snapshots and preserves them on failure',async()=>{
 const writes=[];let calls=0;
 const env={NSK_TRAINERS:{get:async()=>{throw Error('Must not use old snapshot');},put:async(...args)=>writes.push(args)}};
 const now=new Date('2026-10-25T08:00:00Z');
 const data=await refreshChangingRooms(env,now,async()=>{calls++;return new Response(board(row()),{headers:{'content-type':'text/html'}});});
 assert.equal(calls,1);assert.equal(writes.length,1);assert.equal(data.checkedAt,now.toISOString());
 await assert.rejects(refreshChangingRooms(env,now,async()=>{throw Error('unavailable');}));
 assert.equal(writes.length,1);
});

test('Cloudflare fetch uses manual redirects and rejects upstream redirects',async()=>{
 let mode;
 await assert.rejects(fetchChangingRooms(async(url,options)=>{mode=options.redirect;return new Response('',{status:302,headers:{location:'https://example.invalid/'}});},null,new Date('2026-10-26T08:00:00Z')));
 assert.equal(mode,'manual');
});

test('shared NSK 18 and NSK 17 bookings include both rooms without matching J18 or NSK 180',()=>{
 const rows=parseChangingRooms(board(row('NSK 18, NSK 17','4','Tis 27 Okt'),row('NSK 17, NSK 18','5','Tis 27 Okt'),row('J18, NSK 17'),row('NSK 180, NSK 17')),'2026-10-26');
 assert.deepEqual(rows.map(item=>item.room),['4','5']);
 assert.equal(match(rows,'2026-10-27','Lilla Hallen','13:45–15:00'),' Omkl. 4 och 5');
});

test('Rbok Thursday spelling and room-specific team assignment match the live board format',()=>{
 const rows=parseChangingRooms(board(
  row('NSK 19, NSK 18','1','Tors 17 Dec','NSK 19','Stora'),
  row('NSK 19, NSK 18','3','Tors 17 Dec','NSK 18','Stora'),
  row('NSK 19, NSK 18','4','Tors 17 Dec','J18','Stora'),
  row('NSK 19','5','Tors 17 Dec','NSK 18','Stora')
 ),'2026-12-16');
 assert.deepEqual(rows.map(item=>item.room),['3']);
 assert.equal(match(rows,'2026-12-17','Stora hallen','13:45–15:00'),' Omkl. 3');
 assert.equal(match(rows,'2026-12-17','Lilla hallen','13:45–15:00'),'');
});

test('NSK 18 in Lilla Hallen uses both explicitly assigned Stadion rooms from the 21 Dec board',()=>{
 const stadium=(team,number,day='Mån 21 Dec')=>row(team,number,day)
  .replace('12:45 - 15:30','17:35 - 20:00')
  .replace('Lilla ishallen / Omkl.','Stadion Omkl.');
 const rows=parseChangingRooms(board(stadium('NSK 18','18'),stadium('NSK 18','17'),stadium('NSK 16, NSK 15','19'),stadium('J18','20'),stadium('NSK 18','21','Tis 22 Dec')),'2026-12-21');
 assert.deepEqual(rows.slice(0,2).map(b=>[b.hall,b.room]),[['stadion','18'],['stadion','17']]);
 assert.equal(rows.length,3);
 assert.equal(match(rows,'2026-12-21','Lilla Hallen','18:20–19:20'),' · Stadion omkl. 17 och 18');
 assert.equal(match(rows,'2026-12-21','Lilla Hallen','18:20–20:05'),'');
 assert.equal(match(rows,'2026-12-21','Stadion','18:20–19:20'),'');
});
