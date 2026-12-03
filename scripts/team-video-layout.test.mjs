import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const js=read('team-video.js'),html=read('chatt/index.html'),css=read('team-video.css');
const scss=read('arena-theme.css');
function classes(){
 const all=new Set();
 return {has:key=>all.has(key),toggle(key,enabled){if(enabled)all.add(key);else all.delete(key);}};
}
function tile(id,name){
 const attrs={};
 return {dataset:{id,name},classList:classes(),attrs,querySelector:()=>({setAttribute:(key,value)=>{attrs[key]=value;},querySelector:()=>null})};
}
test('pinning focuses one participant only and releases focus state when they leave',()=>{
 const a=tile('a','En ledare'),b=tile('b','En annan ledare'),tiles={children:[a,b],classList:classes(),dataset:{}};
 const body=js.slice(js.indexOf('function controlsLabel('),js.indexOf('function meetingIcon('));
 const vm={tiles,pinnedId:'b'};runInNewContext(body+'pinLayout();',vm);
 assert.equal(tiles.dataset.count,'2');assert(tiles.classList.has('has-pinned'));
 assert.equal(a.attrs['aria-pressed'],'false');assert.equal(a.attrs['aria-label'],'Fäst En ledare');
 assert(b.classList.has('is-pinned'));assert.equal(b.attrs['aria-label'],'Lossa En annan ledare');
 tiles.children.pop();runInNewContext('pinLayout()',vm);
 assert.equal(tiles.dataset.count,'1');assert.equal(vm.pinnedId,null);assert(!tiles.classList.has('has-pinned'));
});
test('fullscreen keeps a labelled control strip and both presentations and participants on the stage',()=>{
 for(const id of ['mic','cam','share','fullscreen','leave']){
  assert.match(html,new RegExp('<button id="'+id+'"[^>]+aria-label='));
 }
 assert.match(html,/id="presentation"[\s\S]*id="tiles"[\s\S]*aria-label="Samtalskontroller"/);
 assert.match(css,/#meetingCard:is\(:fullscreen,\.is-app-fullscreen\) #call\{display:grid/);
 assert.match(css,/\.is-presenting #mediaViews\{grid-template-rows:minmax\(0,1fr\)/);
 assert.match(scss,/shell-fullscreen:has\(iframe\.shell-view\[data-active="true"\]\[src\*="\/chatt\/"\]\)/);
});
