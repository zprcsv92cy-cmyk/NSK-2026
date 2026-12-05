import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../person-photos.js',import.meta.url),'utf8');

function fixture(width,height,encode=()=>2000){
 const attempts=[],draws=[],released=[];
 const draw={fillRect(){},drawImage(_image,...box){draws.push(box);}};
 const canvas={width:0,height:0,getContext:()=>draw,toDataURL(type,quality){
  attempts.push([this.width,this.height,quality]);
  return 'data:'+type+';base64,'+'A'.repeat(encode(this.width,this.height,quality));
 }};
 const ctx={window:{addEventListener(){}},document:{addEventListener(){},createElement:()=>canvas},
  setInterval(){},Image:class {constructor(){this.naturalWidth=width;this.naturalHeight=height;}async decode(){}},
  URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:url=>released.push(url)}};
 vm.runInNewContext(source,ctx);
 return {run:ctx.window.PersonPhotos.compress,attempts,draws,released};
}
const file={type:'image/png',size:5000};
test('uploads scale to 512 on the longest side and preserve the original framing',async()=>{
 for(const [w,h,a,b] of [[1600,1200,512,384],[1200,1600,384,512],[1500,1500,512,512],[200,100,200,100]]){
  const f=fixture(w,h);
  assert.equal((await f.run(file)).length,2000);
  assert.deepEqual(f.attempts,[[a,b,.9]]);
  assert.deepEqual(f.draws,[[0,0,a,b]]);
  assert.deepEqual(f.released,['blob:fixture']);
 }
});
test('a detailed image gets a smaller version instead of exceeding the existing JPEG budget',async()=>{
 const f=fixture(1500,1000,w=>w>448?135000:131072);
 assert.equal((await f.run(file)).length,131072);
 assert.deepEqual(f.attempts.map(x=>x[0]),[512,512,512,512,448]);
 assert.equal(f.attempts.at(-1)[1],299);
 assert.deepEqual(f.released,['blob:fixture']);
});
test('an image that still does not fit is rejected and its temporary URL is revoked',async()=>{
 const f=fixture(900,600,()=>135000);
 await assert.rejects(f.run(file),/komprimeras/);
 assert.equal(f.attempts.at(-1)[0],384);
 assert.deepEqual(f.released,['blob:fixture']);
});
