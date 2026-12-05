import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {photoFixture,photoRequest} from './fixtures/person-photos-fixture.mjs';
import {jpeg} from './fixtures/photo-jpeg.mjs';
import {digest,validFullPhoto,pruneFullPhotos} from '../worker/person-photo-full.mjs';

const schema=readFileSync(new URL('../migrations/20261205_person_photo_full.sql',import.meta.url),'utf8');
const req=(method='GET',data,{team='18',kind='player',id='101',token='test-user',image='profile'}={})=>new Request('https://api.example.test/api/person-photo-full?kind='+kind+'&person_id='+id+'&team_id='+team+'&image='+encodeURIComponent(image),{method,headers:token?{Authorization:'Bearer '+token}:undefined,...(data===undefined?{}:{body:JSON.stringify(data)})});
function sized(w,h){
 const b=Buffer.from(jpeg,'base64'),i=b.findIndex((v,j)=>v===255&&[192,193,194].includes(b[j+1]));
 assert.ok(i>=0);b.writeUInt16BE(h,i+5);b.writeUInt16BE(w,i+7);return b.toString('base64');
}
test('only the authorized person scope can read the HD sidecar; standard photo reads stay small',async()=>{
 const f=photoFixture();f.sqlite.exec(schema);
 assert.equal((await f.handler(req('GET',undefined,{token:null}))).status,401);
 assert.equal((await f.handler(req('GET',undefined,{team:'19'}))).status,403);
 assert.equal((await f.handler(req('GET',undefined,{id:'123'}))).status,404);
 assert.equal((await f.handler(photoRequest('PUT',{photo:jpeg,revision:0}))).status,200);
 const full=sized(1600,900);
 assert.equal(validFullPhoto(full),true);assert.equal(validFullPhoto(sized(1601,900)),false);
 const payload={digest:await digest(jpeg),photo:full};
 f.setPermissions(['read']);assert.equal((await f.handler(req('PUT',payload))).status,403);
 f.setPermissions(['read','photos:manage']);
 assert.equal((await f.handler(req('PUT',{...payload,digest:'a'.repeat(64)}))).status,409);
 assert.equal((await f.handler(req('PUT',{...payload,photo:sized(1601,900)}))).status,400);
 assert.equal((await f.handler(req('PUT',payload))).status,200);
 const res=await f.handler(req());assert.equal(res.headers.get('cache-control'),'private, no-store');assert.equal((await res.json()).photo,full);
 assert.equal((await (await f.handler(photoRequest())).json()).photo,jpeg);
 assert.equal((await (await f.handler(photoRequest('GET',undefined,{manifest:true}))).json()).photos[0].hasPhoto,true);
 await f.handler(photoRequest('PUT',{photo:null,revision:1}));
 assert.equal((await (await f.handler(req())).json()).photo,null);
});
test('HD follows coach photos by content across gallery moves and is pruned after removal',async()=>{
 const f=photoFixture();f.sqlite.exec(schema);
 const coach={kind:'coach',id:'201',gallery:true};
 assert.equal((await f.handler(photoRequest('PUT',{action:'add',photo:jpeg,revision:0},coach))).status,200);
 const full=sized(900,1600);
 assert.equal((await f.handler(req('PUT',{digest:await digest(jpeg),photo:full},coach))).status,200);
 f.sqlite.prepare('UPDATE person_photos SET photo=NULL,coach_gallery=?,revision=2').run(JSON.stringify([{id:'alternate',photo:jpeg}]));
 const db={prepare(sql){const stmt=f.sqlite.prepare(sql);return {bind(...values){return {first:async()=>stmt.get(...values),run:async()=>({meta:{changes:Number(stmt.run(...values).changes)}})};}}}};
 const url=new URL(req('GET',undefined,coach).url);
 await pruneFullPhotos(url,{AUTH_DB:db});
 assert.equal((await (await f.handler(req('GET',undefined,{...coach,image:'alternate'}))).json()).photo,full);
 f.sqlite.exec("UPDATE person_photos SET coach_gallery='[]',revision=3");
 await pruneFullPhotos(url,{AUTH_DB:db});
 assert.equal(f.sqlite.prepare('SELECT count(*) AS total FROM nsk_full_photos').get().total,0);
});
