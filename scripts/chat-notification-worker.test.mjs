import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../sw.js',import.meta.url),'utf8');

test('club chat notifications show a popup and open the protected chat on tap',async()=>{
 const listeners={},notices=[],windows=[];
 const self={registration:{scope:'https://demo.invalid/NSK-2026/',showNotification:async(...a)=>notices.push(a)},
   clients:{matchAll:async()=>[],openWindow:async url=>windows.push(url)},addEventListener:(name,fn)=>listeners[name]=fn};
 vm.runInNewContext(source,{self,URL});
 let waiting;
 listeners.push({data:{json:()=>({title:'NSK · Lagchatt',body:'Nytt meddelande i lagchatten.'})},waitUntil:p=>{waiting=p;}});
 await waiting;assert.equal(notices.length,1);assert.equal(notices[0][1].body,'Nytt meddelande i lagchatten.');
 let closed=false;
 listeners.notificationclick({notification:{close:()=>{closed=true;},data:notices[0][1].data},waitUntil:p=>{waiting=p;}});
 await waiting;
 assert(closed);assert.deepEqual(windows,['https://demo.invalid/NSK-2026/chatt/']);
});
