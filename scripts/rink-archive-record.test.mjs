import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
const w={window:{},Blob,Uint8Array,btoa,atob,crypto:webcrypto,Date};
runInNewContext(readFileSync(new URL('../rink-archive-record.js',import.meta.url),'utf8')+
 readFileSync(new URL('../exercise-backup.js',import.meta.url),'utf8'),w);
const ark=w.window.NSKRinkArchive,backup=w.window.NSKExerciseBackup;
const id='7cd7e4f0-da78-4a81-900a-21d5b02ce411';
const fixture=()=>({id,origin:'rink-drawer',title:'Ritövning',description:'En längre beskrivning '.repeat(60),category:'Skott och avslut',categories:['Skott och avslut'],filename:'hockeyovning.svg',blob:new Blob(['<svg/>'],{type:'image/svg+xml'}),drawing:{version:1,marks:[{id:'p1',type:'player',x:120,y:150,color:'#b11226'}]}});
test('editable copies are independent, and older SVG or invalid IDs remain view-only',()=>{
 const entry=fixture();
 assert.equal(ark.canEdit(entry),true);assert.equal(ark.canEdit({...entry,id:'../login'}),false);
 assert.equal(ark.isDrawing({...entry,drawing:undefined}),true);assert.equal(ark.canEdit({...entry,drawing:undefined}),false);
 const copy=ark.copy(entry.drawing);entry.drawing.marks[0].x=240;
 assert.equal(copy.marks[0].x,120);
 assert.equal(ark.copy({version:1,marks:Array(251).fill({type:'player'})}),null);
});
test('backup round-trip preserves renderable SVG and editable marks, but assigns a new record ID',async()=>{
 const entry=fixture();
 const portable=await backup.encode([entry]),[restored]=backup.decode(portable);
 assert.equal(portable.version,1);assert.notEqual(restored.id,entry.id);
 assert.equal(ark.canEdit(restored),true);
 assert.equal(await restored.blob.text(),'<svg/>');
 assert.equal(restored.description,entry.description);
 assert.equal(restored.drawing.marks[0].x,120);
 assert.deepEqual([...restored.categories],entry.categories);
 const old=backup.decode({...portable,files:portable.files.map(({drawing,categories,...file})=>file)})[0];
 assert.equal(ark.canEdit(old),false);assert.equal(await old.blob.text(),'<svg/>');
 const bad=structuredClone(portable);bad.files[0].drawing.marks=[null];
 assert.throws(()=>backup.decode(bad),/ogiltig ritning/);
});
