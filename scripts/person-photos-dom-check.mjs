// Optional DOM check: install jsdom@26 outside the application, then set NSK_JSDOM_MODULE.
const {JSDOM}=await import(process.env.NSK_JSDOM_MODULE||'jsdom');
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {photoFixture} from './fixtures/person-photos-fixture.mjs';
import {jpeg} from './fixtures/photo-jpeg.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const f=photoFixture();let canEditPhoto=true;
const dom=new JSDOM('<!doctype html><html><head></head><body><div id="playersList"><button data-roster-name="player:101" data-roster-team="18">Testspelare</button><button data-roster-name="coach:201" data-roster-team="18">Testtränare</button><img id="row-player"><img id="row-coach"></div></body></html>',{url:'https://isolated.example.test/truppen/',runScripts:'outside-only'}),w=dom.window;
w.confirm=()=>true;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};w.APP_CONFIG={API_URL:'https://api.example.test'};w.Auth={getToken:()=> 'synthetic-session',activeTeam:()=> 'NSK Testlag'};w.Blob=Blob;w.AbortSignal=AbortSignal;let urls=0;w.URL.createObjectURL=()=> 'blob:synthetic-'+(++urls);w.URL.revokeObjectURL=()=>{};
w.fetch=async(url,options={})=>{const u=new URL(url);if(u.pathname==='/api/person-card')return Response.json({ok:true,revision:0,name:'Syntetisk person',card:{number:'18',position:'',hand:'',model:'',hollow:'17 mm',profile:'',radius:'',notes:'',goalieEnabled:false,goalie:{model:'',hollow:'17 mm',profile:'',notes:''}},canEditPhoto,canEditProfile:!canEditPhoto,canEditSkates:!canEditPhoto,canRequest:false});return f.handler(new Request(url,options));};
for(const file of ['skate-fields.js','person-photos.js','person-cards.js'])w.eval(fs.readFileSync(root+file,'utf8'));
const styles=w.document.createElement('style');
styles.textContent=fs.readFileSync(root+'app.css','utf8');
w.document.head.append(styles);
const fullscreenChanges=[];
w.NSKShellHost={fullscreen(source,on){
 assert.equal(source,w);
 fullscreenChanges.push(on);
}};
const photoArea=w.document.querySelector('.person-photo-viewer-image');
let size=[390,844];
Object.defineProperties(photoArea,{
 clientWidth:{get:()=>size[0]},
 clientHeight:{get:()=>size[1]}
});
const resize=(width,height)=>{
 size=[width,height];
 w.dispatchEvent(new w.Event('resize'));
};
function finger(type,id,x,y){
 const event=new w.MouseEvent(type,{bubbles:true,clientX:x,clientY:y});
 Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'}});
 photoArea.dispatchEvent(event);
}
const assertFitted=(viewer,photo)=>{
 assert.equal(viewer.open,true);
 assert.equal(viewer.querySelector('img'),photo);
 assert.equal(photo.style.transform.replaceAll(' ',''),'translate(0px,0px)scale(1)');
 assert.equal(photoArea.dataset.zoomed,'false');
 assert.equal(w.getComputedStyle(photo).objectFit,'contain');
};
function checkPhotoRotation(viewer,kind){
 const photo=viewer.querySelector('img');
 Object.defineProperties(photo,{
  naturalWidth:{value:kind==='player'?1200:800},
  naturalHeight:{value:kind==='player'?800:1200}
 });
 photo.dispatchEvent(new w.Event('load'));
 assertFitted(viewer,photo);
 assert.equal(viewer.querySelectorAll('button').length,1);
 assert.equal(w.document.body.classList.contains('app-fullscreen'),true);
 assert.equal(fullscreenChanges.at(-1),true);
 finger('pointerdown',1,130,220);finger('pointerdown',2,210,220);
 finger('pointermove',1,90,220);finger('pointerup',1,90,220);finger('pointerup',2,210,220);
 assert.match(photo.style.transform,/scale\(1\.5\)$/);
 assert.equal(photoArea.dataset.zoomed,'true');
 resize(390,790); // A change in the browser chrome must not reset zoom.
 assert.match(photo.style.transform,/scale\(1\.5\)$/);
 resize(844,390);
 assertFitted(viewer,photo);
 photoArea.dispatchEvent(new w.MouseEvent('dblclick',{bubbles:true,clientX:420,clientY:180}));
 assert.match(photo.style.transform,/scale\(2\)$/);
 resize(390,844);
 assertFitted(viewer,photo);
}

const wait=async()=>{for(let i=0;i<12;i++)await new Promise(r=>setTimeout(r,0));};
w.PersonPhotos.compress=async()=>jpeg;
w.PersonPhotos.prepareFullUpload=async()=>({photo:jpeg,full:null});
for(const [kind,id] of [['player','101'],['coach','201']]){
 const row=w.document.getElementById('row-'+kind);w.PersonPhotos.mount(row,'18',kind,id);w.document.querySelector('[data-roster-name="'+kind+':'+id+'"]').click();await wait();
 assert.equal(w.document.querySelector('.person-card-photo-actions').hidden,false);assert.equal(w.document.getElementById('personCardEdit').hidden,true);assert.equal(w.document.getElementById('personPhotoCameraInput').getAttribute('capture'),'environment');
 const input=w.document.getElementById('personPhotoLibraryInput');Object.defineProperty(input,'files',{value:[new w.File(['synthetic'],'synthetic.jpg',{type:'image/jpeg'})],configurable:true});input.dispatchEvent(new w.Event('change'));await wait();assert.match(row.src,/blob:/);assert.equal(w.document.querySelector('#personCardAvatar img').src,row.src);
 const avatar=w.document.getElementById('personCardAvatar'),viewer=w.document.querySelector('.person-photo-viewer');
 assert.equal(avatar.tagName,'BUTTON');avatar.click();await wait();assert.equal(viewer.open,true);assert.equal(viewer.querySelector('img').src,row.src);assert.equal(viewer.querySelector('h2').textContent,'Syntetisk person');
 checkPhotoRotation(viewer,kind);
 viewer.querySelector('button').click();assert.equal(viewer.open,false);assert.equal(w.document.querySelector('.person-card-dialog').open,true);assert.equal(viewer.querySelector('img'),null);
 assert.equal(w.document.body.classList.contains('app-fullscreen'),false);
 assert.equal(fullscreenChanges.at(-1),false);
 assert.equal(w.document.activeElement,avatar);

 avatar.click();await wait();viewer.dispatchEvent(new w.Event('cancel',{cancelable:true}));assert.equal(viewer.open,false);
 if(kind==='coach'){
  assert.equal(w.document.getElementById('personPhotoRemove').hidden,true);
  const primary=row.src;
  input.dispatchEvent(new w.Event('change'));await wait();assert.equal(w.document.querySelectorAll('.coach-photo-preview').length,2);
  assert.equal(w.document.querySelector('.coach-photo-preview span').textContent,'Profilbild');
  w.document.querySelector('[data-gallery-action="select"]').click();await wait();
  assert.notEqual(row.src,primary);assert.equal(w.document.querySelectorAll('.coach-photo-preview').length,2);
  w.document.querySelector('[data-gallery-action="remove"]').click();await wait();
  assert.equal(w.document.querySelectorAll('.coach-photo-preview').length,1);
  w.document.querySelector('[data-gallery-action="remove"]').click();await wait();
 }else w.document.getElementById('personPhotoRemove').click();
 await wait();assert.match(row.src,/icon-192.png$/);assert.match(w.document.querySelector('#personCardAvatar img').src,/icon-192.png$/);w.document.getElementById('personCardClose').click();
}
canEditPhoto=false;w.document.querySelector('[data-roster-name="player:101"]').click();await wait();assert.equal(w.document.querySelector('.person-card-photo-actions').hidden,true);assert.equal(w.document.getElementById('personCardEdit').hidden,false);w.document.getElementById('personCardAvatar').click();await wait();assert.equal(w.document.querySelector('.person-photo-viewer').open,true);assert.match(w.document.querySelector('.person-photo-viewer img').src,/icon-192.png$/);w.dispatchEvent(new w.Event('nsk:session-changed'));assert.equal(w.document.querySelector('.person-photo-viewer').open,false);w.document.getElementById('personCardClose').click();f.setRole('viewer');w.document.querySelector('[data-roster-name="coach:201"]').click();await wait();
assert.equal(w.document.querySelector('.person-card-photo-actions').hidden,true);
assert.equal(w.document.querySelector('.coach-photo-gallery').hidden,false);
w.dispatchEvent(new w.Event('nsk:team-changed'));
assert.equal(w.document.querySelector('.coach-photo-gallery').hidden,true);
assert.equal(w.document.querySelector('.coach-photo-preview'),null);
dom.window.close();console.log('DOM integration passed: player/coach upload, row/card synchronization, removal, camera input, independent permission controls, and fullscreen image fit after zoom and rotation.');
