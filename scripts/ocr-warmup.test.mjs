import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

function fixture(){
  const nodes=new Map();
  const scripts=[];
  const workers=[];
  const get=id=>{
    if(!nodes.has(id)){
      const events=new Map();
      nodes.set(id,{
        files:[],
        addEventListener(event,listener){events.set(event,[...(events.get(event)||[]),listener]);},
        dispatch(event){for(const listener of events.get(event)||[])listener();},
        replaceChildren(){},
        querySelector:get
      });
    }
    return nodes.get(id);
  };
  const window={addEventListener(){}};
  const context=vm.createContext({window,$:get,document:{
    getElementById(id){return id==='poolTeamEditor'?null:get(id);},
    createElement(tag){assert.equal(tag,'script');return {remove(){this.removed=true;}};},
    head:{appendChild(script){scripts.push(script);}}
  },Auth:{init:async()=>{},activeTeam:()=>'',getToken:()=>'',checkTeamFeature:async()=>false}});
  vm.runInContext(read('shared-training.js'),context);
  return {get,context,scripts,workers,window};
}

for(const {path,initStart,initEnd,method,input,version,single=true} of [
  {path:'home-training.js',initStart:'  function setupCalendarImport(){',initEnd:"  document.addEventListener('DOMContentLoaded'",method:'setupCalendarImport',input:'trainingCalendarImage',version:'6.0.1'},
  {path:'training-groups.js',initStart:'  function initImport(){',initEnd:'  window.NSKAttendanceImport=',method:'initImport',input:'trainingImportImages',version:'5.1.1'},
  {path:'pool-team-editor.js',input:'selectionImportImages',version:'5.1.1',single:false}
]){
  test(input+' only warms its current OCR version on a valid image selection',async()=>{
    const {get,context,scripts,workers,window}=fixture();
    const source=read(path);
    if(method){
      const start=source.indexOf(initStart),end=source.indexOf(initEnd,start);
      assert.ok(start>=0&&end>start);
      vm.runInContext('let importMatches,importSourceCount,importDate,importCropped;\n'+source.slice(start,end)+';'+method+'();',context);
    }else{
      vm.runInContext(source,context);
    }
    const chooser=get(input);
    assert.equal(scripts.length,0,'opening the view makes no OCR request');
    chooser.dispatch('change');
    chooser.files=[{type:'text/plain',name:'test.txt'}];
    chooser.dispatch('change');
    assert.equal(scripts.length,0);
    if(single){
      chooser.files=[{type:'image/png'},{type:'image/png'}];
      chooser.dispatch('change');
      assert.equal(scripts.length,0,'inputs intended for one image do not warm up for an invalid selection');
    }
    chooser.files=[{type:'',name:'iphone.HEIC'},...(single?[]:[{type:'image/jpeg'}])];
    chooser.dispatch('change');
    chooser.dispatch('change');
    assert.equal(scripts.length,1,'file changes share the pending script request');
    assert.equal(scripts[0].src,'https://cdn.jsdelivr.net/npm/tesseract.js@'+version+'/dist/tesseract.min.js');
    scripts[0].onerror();
    assert.equal(await window.SharedTraining.loadImageOcr(version),false);
    assert.equal(scripts[0].removed,true);
    const retry=window.SharedTraining.loadImageOcr(version);
    assert.equal(scripts.length,2,'a failed warm-up does not stop the import from retrying');
    window.Tesseract={createWorker(...args){workers.push(args);}};
    scripts[1].onload();
    assert.equal(await retry,true);
    chooser.dispatch('change');
    assert.equal(scripts.length,2);
    assert.equal(workers.length,0,'selection loads the library but does not process a file');
  });
}
