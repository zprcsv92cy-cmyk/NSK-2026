import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {JSDOM}=await import(pathToFileURL(process.env.NSK_JSDOM_MODULE));
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');

test('Lagchatt renders safe text, shares a selected PDF and uses separate camera control',async t=>{
 const dom=new JSDOM(read('chatt/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''),{url:'https://synthetic.invalid/chatt/',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window;t.after(()=>w.close());
 await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve,{once:true}));
 const $=id=>w.document.getElementById(id);
 const sent=[],own={id:1};let finishSend,latest,scrollHeight=0;
 w.Auth={init:async()=>({}),getToken:()=> 'synthetic',activeTeam:()=> 'NSK Team 18',getSession:()=>({user:own})};
 w.APP_CONFIG={AUTH_URL:'https://auth.invalid'};
 w.setInterval=()=>0;
 const row={id:1,text:'<img src=x onerror=alert(1)>',author:'En ledare',sent_at:'2026-12-01T10:00:00Z',mine:false};
 w.fetch=async (url,options)=>{
  assert.equal(new URL(url).pathname,'/api/auth/team-chat');
  if(new URL(url).searchParams.has('badge')){
   const last=JSON.parse(options.body).seen;return Response.json({ok:true,badge:{account:own.id,seen:last,latest:last,count:0}});
  }
  if(options.method==='POST'){
   const data=JSON.parse(options.body);sent.push(data);
   if(data.text)await new Promise(resolve=>{finishSend=resolve;});
   return Response.json({ok:true,message:{...row,id:sent.length+1,mine:true,text:data.text,...(data.attachment?{attachment:{name:data.attachment.name,kind:data.attachment.kind}}:{})}});
  }
  return Response.json({ok:true,has_older:false,messages:latest||[row]});
 };
 w.eval(read('team-chat.js'));w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 const until=async fn=>{for(let i=0;i<80;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error($('chatStatus').textContent);};
 await until(()=>!$('chatText').disabled);
 assert.equal($('chatMessages').querySelector('img'),null);
 assert.equal($('chatMessages').querySelector('p').textContent,row.text);
 assert.equal($('chatMessages').querySelector('.chat-avatar').textContent,'EL');
 assert.equal($('chatMessages').querySelector('li').hasAttribute('data-day-start'),true);
 assert.equal($('chatMessages').querySelector('.chat-meta time').textContent,'11:00');
 assert.equal($('chatAttachmentMenu').hidden,true);
 $('chatMore').click();
 assert.equal($('chatAttachmentMenu').hidden,false);
 assert.equal($('chatMore').getAttribute('aria-expanded'),'true');
 w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 assert.equal($('chatAttachmentMenu').hidden,true);
 assert.equal(w.document.activeElement,$('chatMore'));
 $('chatNotifyToggle').click();
 assert.equal($('chatNotificationPanel').hidden,false);
 $('chatNotifyToggle').click();
 assert.equal($('chatNotificationPanel').hidden,true);

 assert.equal($('chatCameraInput').getAttribute('capture'),'environment');
 const file=new Blob(['%PDF-1.6 test'],{type:'application/pdf'});file.name='Fiktivt.pdf';
 Object.defineProperty($('chatFileInput'),'files',{value:[file]});
 $('chatFileInput').dispatchEvent(new w.Event('change'));
 await until(()=>!$('chatAttachmentPreview').hidden&&!$('chatSend').disabled);
 $('chatSend').click();await until(()=>$('chatMessages').children.length===2);
 assert.equal(sent[0].attachment.name,'Fiktivt.pdf');assert.equal(sent[0].attachment.kind,'file');
 assert.equal($('chatMessages').querySelector('button').textContent,'Hämta Fiktivt.pdf');
 assert.equal($('chatAttachmentPreview').hidden,true);
 w.createImageBitmap=async()=>({width:2000,height:1000,close(){}});
 w.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}});
 let resized;
 w.HTMLCanvasElement.prototype.toBlob=function(cb,type){resized=[this.width,this.height];cb(new Blob([Uint8Array.of(255,216,255,1,255,217)],{type}));};
 w.URL.createObjectURL=()=> 'blob:https://synthetic.invalid/image';w.URL.revokeObjectURL=()=>{};
 const photo=new Blob(['synthetic source image'],{type:'image/png'});photo.name='Kamera.png';
 Object.defineProperty($('chatCameraInput'),'files',{value:[photo]});
 $('chatCameraInput').dispatchEvent(new w.Event('change'));
 await until(()=>!$('chatLocalPhoto').hidden&&!$('chatSend').disabled);
 assert.deepEqual(resized,[1500,750]);
 $('chatSend').click();await until(()=>sent.length===2&&!$('chatSend').disabled||sent.length===2&&$('chatAttachmentPreview').hidden);
 assert.equal(sent[1].attachment.kind,'image');assert.equal(sent[1].attachment.name,'Bild.jpg');
 $('chatText').focus();$('chatText').value='Första meddelandet';
 $('chatText').dispatchEvent(new w.Event('input'));
 $('chatSend').click();await until(()=>!!finishSend);
 assert.equal($('chatText').disabled,false);
 assert.equal(w.document.activeElement,$('chatText'));
 assert.equal($('chatSend').getAttribute('aria-busy'),'true');
 $('chatText').value='Nästa utkast';$('chatText').dispatchEvent(new w.Event('input'));
 finishSend();await until(()=>$('chatSend').getAttribute('aria-busy')==='false');
 assert.equal($('chatText').value,'Nästa utkast');
 assert.equal(w.document.activeElement,$('chatText'));
 assert.equal(sent[2].text,'Första meddelandet');
 // A new message must not pull the reader away from the earlier conversation.
 const feed=$('chatFeed');
 Object.defineProperty(feed,'scrollHeight',{get:()=>scrollHeight});
 scrollHeight=700;feed.scrollTop=180;
 feed.dispatchEvent(new w.Event('scroll'));
 latest=[row,{...row,id:7,text:'Nytt medan du läser',sent_at:'2026-12-02T10:00:00Z'}];
 w.dispatchEvent(new w.Event('focus'));
 await until(()=>!$('chatLatest').hidden);
 assert.equal(feed.scrollTop,180);
 assert.equal(w.localStorage.getItem('nsk_chat_seen_v1:1'),'4');
 $('chatLatest').click();
 assert.equal(feed.scrollTop,700);
 assert.equal($('chatLatest').hidden,true);
 assert.equal(w.localStorage.getItem('nsk_chat_seen_v1:1'),'7');


});
