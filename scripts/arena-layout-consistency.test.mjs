import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');

test('training overview and work stages keep the existing unique controls',()=>{
 const html=read('traningsgrupper/index.html');
 const ids=['trainingCalendar','trainingHall','trainingPersonCount','trainingAttendance','trainingRoster','trainingGoalieHeading','trainingGoalieCount','trainingGoalies','trainingColorsHeading','trainingShirtColorCount','trainingSaveColors','trainingColorStatus','trainingGroups'];
 let previous=0;
 for(const id of ids){
  const token='id="'+id+'"',position=html.indexOf(token);
  assert(position>previous,id);assert.equal(html.indexOf(token,position+1),-1,id);
  previous=position;
 }
 assert.match(html,/id="trainingAttendance" open/);
 assert.match(html,/id="trainingColorStatus"[^>]+role="status"/);
});

test('match instructions and status keep one fixed action group and remain printable without controls',()=>{
 const html=read('matchvy/index.html'),css=read('arena-theme.css');
 const order=['id="currentPlayers"','id="nextPlayers"','class="matchview-controls no-print"','id="matchSaveStatus"','id="prevShiftBtn"','id="nextShiftBtn"','id="matchFinishedPanel"'];
 let previous=0;
 for(const token of order){const position=html.indexOf(token);assert(position>previous,token);previous=position;}
 assert.match(css,/\.matchview-controls\{position:sticky;bottom:0/);
 assert.match(css,/@media print\{\.matchview-controls\{display:none!important\}\}/);
});

test('calendar separates event colors and leads with the existing start action',()=>{
 const app=read('app.js'),css=read('arena-theme.css'),imported=read('svenskalag-home.js');
 assert(app.indexOf('nsk-calendar-primary')<app.indexOf('class="nsk-pool-grid"'));
 assert.match(imported,/primary\.append\(create\)/);
 assert.match(css,/details\[data-date\] \.calendar-kind\{\s*color:#afe0ff/);
});
