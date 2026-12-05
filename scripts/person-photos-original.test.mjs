import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deflateSync,crc32} from 'node:zlib';
import {randomBytes} from 'node:crypto';
import {photoFixture,photoRequest} from './fixtures/person-photos-fixture.mjs';
import {jpeg} from './fixtures/photo-jpeg.mjs';
import {digest} from '../worker/person-photo-full.mjs';
import {keepPixelsWithoutPrivateMetadata} from '../worker/lossless-photo.mjs';

const schema=()=>['20261205_person_photo_full.sql','20261205_person_photo_original.sql','20261205_person_photo_original_quota.sql'].map(f=>readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8')).join('\n');
const req=(method='GET',orig,{team='18',kind='player',id='101',token='test-user',image='profile',hash='',mime='image/jpeg'}={})=>new Request('https://api.example.test/api/person-photo-original?kind='+kind+'&person_id='+id+'&team_id='+team+'&image='+encodeURIComponent(image)+'&digest='+hash,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(orig?{'Content-Type':mime}:{})},...(orig?{body:orig}:{})});
function png(size){
 const data=Buffer.alloc(13);data.writeUInt32BE(size,0);data.writeUInt32BE(size,4);data[8]=8;data[9]=2;
 const raw=randomBytes((size*3+1)*size);for(let n=0;n<size;n++)raw[n*(size*3+1)]=0;
 const chunk=(name,body)=>{const a=Buffer.from(name),b=Buffer.alloc(12+body.length);b.writeUInt32BE(body.length);a.copy(b,4);body.copy(b,8);b.writeUInt32BE(crc32(Buffer.concat([a,body])),8+body.length);return b;};
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',data),chunk('tEXt',Buffer.from('Location\0Syntetisk privat metadata')),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
test('lossless metadata stripping keeps JPEG pixel data and rejects trailing non-image data',()=>{
 const raw=Buffer.from(jpeg,'base64'),comment=Buffer.from('Syntetisk privat metadata'),prefix=Buffer.from([255,254,0,comment.length+2]);
 const withMeta=Buffer.concat([raw.subarray(0,2),prefix,comment,raw.subarray(2)]);
 const clean=keepPixelsWithoutPrivateMetadata(withMeta,'image/jpeg');
 assert.deepEqual(Buffer.from(clean),Buffer.from(keepPixelsWithoutPrivateMetadata(raw,'image/jpeg')));
 assert.equal(keepPixelsWithoutPrivateMetadata(Buffer.concat([raw,Buffer.from('<html>')]),'image/jpeg'),null);
});
test('private original over 2 MB uses bounded chunks; thumbnails and photo permissions stay unchanged',async()=>{
 const f=photoFixture();f.sqlite.exec(schema());
 const data=png(900);assert.ok(data.length>2000000);
 const desired=keepPixelsWithoutPrivateMetadata(data,'image/png');
 assert.ok(desired&&desired.length<data.length);
 assert.equal((await f.handler(req('GET',undefined,{token:null}))).status,401);
 assert.equal((await f.handler(req('GET',undefined,{team:'19'}))).status,403);
 assert.equal((await f.handler(req('GET',undefined,{id:'123'}))).status,404);
 assert.equal((await f.handler(photoRequest('PUT',{photo:jpeg,revision:0}))).status,200);
 const hash=await digest(jpeg),opt={hash,mime:'image/png'};
 f.setPermissions(['read']);assert.equal((await f.handler(req('PUT',data,opt))).status,403);
 f.setPermissions(['read','photos:manage']);assert.equal((await f.handler(req('PUT',data,{...opt,hash:'a'.repeat(64)}))).status,409);
 assert.equal((await f.handler(req('PUT',Buffer.alloc(5*1024*1024+1),opt))).status,413);
 assert.equal((await f.handler(req('PUT',data,opt))).status,200);
 const sizes=f.sqlite.prepare('SELECT count(*) AS chunks, max(encoded_bytes) AS max FROM nsk_original_photo_chunks').get();
 assert.ok(sizes.chunks>5&&sizes.max<=524288);
 const result=await f.handler(req());assert.equal(result.headers.get('cache-control'),'private, no-store');assert.equal(result.headers.get('content-type'),'image/png');
 assert.deepEqual(Buffer.from(await result.arrayBuffer()),Buffer.from(desired));
 assert.equal((await (await f.handler(photoRequest())).json()).photo,jpeg);
 await f.handler(photoRequest('PUT',{photo:null,revision:1}));
 assert.equal((await f.handler(req())).status,204);
});
