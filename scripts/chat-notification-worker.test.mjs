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

test('service worker updates a closed app; stale and signed-out pushes cannot restore badge',async()=>{
 const state=new Map(),h={},badges=[],notices=[];
 const base='https://isolated.invalid/';
 const cache={match:async k=>state.get(k)?.clone(),put:async(k,v)=>state.set(k,v.clone())};
 const self={registration:{scope:base,showNotification:async (...a)=>notices.push(a)},navigator:{setAppBadge:async n=>badges.push(n),clearAppBadge:async()=>badges.push(0)},addEventListener:(k,v)=>h[k]=v};
 vm.runInNewContext(source,{cache,caches:{open:async()=>cache},self,URL,Response});
 let p;const run=async(k,e)=>{h[k]({...e,waitUntil:x=>p=x});await p;};
 const msg=(data)=>run('message',{source:{url:base},data:{type:'nsk-chat-icon-badge',...data}});
 const push=(badge)=>run('push',{data:{json:()=>({title:'NSK · Lagchatt',badge})}});
 const rec=(latest,seen,count,account='alice')=>({latest,seen,count,account});
 await msg({badge:rec(1,1,0)});await push(rec(4,1,3));await msg({badge:rec(4,4,0)});await push(rec(4,1,3));
 await msg({clear:true});await push(rec(5,4,1));await msg({badge:rec(5,5,0,'bob')});await push(rec(6,4,2));
 assert.deepEqual(badges,[0,3,0,0,0]);assert.equal(notices.length,4);
});
