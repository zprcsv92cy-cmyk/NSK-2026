import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('Mer is a real signed-in route in browser, installed app, login and public build',()=>{
 for(const path of ['shell-entry.js','app-shell.js','account-access.js','scripts/assemble-frontend.mjs'])assert.match(read(path),/\bmer\b/,path);
 const html=read('mer/index.html');assert.match(html,/<h1>Mer<\/h1>/);assert.match(html,/login-gate\.js/);assert.match(html,/menuDirectory/);
 assert.doesNotMatch(read('navigation.js'),/createElement\('details'\);more.className='arena-more'/);
});
test('only matches with confirmed completed and remaining shifts are live',()=>{
 const window={};vm.runInNewContext(read('calendar-active-match.js'),{window,document:{getElementById:()=>null},Intl});
 const {liveMatches}=window.NSKCalendarActiveMatch;
 const pool={id:11,pool_date:'2026-12-04',active:true,teams:2,matches:3};
 const configs=[{lag_no:2,match_no:3,opponent:'Grön'},{lag_no:1,match_no:1,opponent:'Röd'},{lag_no:3,match_no:2,opponent:'Blå'}];
 const shifts=[{lag_no:2,match_no:3,done:false},{lag_no:1,match_no:1,done:true},{lag_no:3,match_no:2,done:true},{lag_no:3,match_no:2,done:false}];
 const count=(other={},date='2026-12-04')=>liveMatches({pool,configs,shifts,...other},date).length;
 assert.equal(count(),0,'different matches do not combine');
 const partial=[...shifts,{lag_no:2,match_no:3,done:true}];
 assert.equal(count({shifts:partial}),1);
 assert.equal(liveMatches({pool,configs,shifts:partial},'2026-12-04')[0].match,3);
 assert.equal(count({shifts:partial},'2026-12-05'),0);
 for(const change of [{active:false},{removed:true},{deleting:true},{removedPermanent:true}])assert.equal(count({pool:{...pool,...change},shifts:partial}),0);
 assert.equal(count({configs:[],shifts:partial}),0);
});
