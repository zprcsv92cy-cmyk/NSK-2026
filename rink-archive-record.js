// Device-local metadata for editable drawings. The SVG stays independent of the edit source.
(() => {
 const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 const isId=value=>typeof value==='string'&&idPattern.test(value);
 const isDrawing=entry=>entry?.origin==='rink-drawer'||entry?.filename==='hockeyovning.svg';
 const isSnapshot=value=>value?.version===1&&Array.isArray(value.marks)&&value.marks.length>0&&value.marks.length<=250;
 const canEdit=entry=>isDrawing(entry)&&isId(entry.id)&&isSnapshot(entry.drawing);
 function copy(value){
  if(!isSnapshot(value))return null;
  try{
   const json=JSON.stringify({version:1,goalsVersion:1,marks:value.marks});
   // The editor also sanitizes each mark before drawing it.
   if(json.length>1024*1024)return null;
   const safe=JSON.parse(json);
   if(safe.marks.some(mark=>!mark||typeof mark!=='object'||Array.isArray(mark)))return null;
   return safe;
  }catch{return null;}
 }
 function get(id){
  if(!isId(id))return Promise.resolve(null);
  return new Promise((resolve,reject)=>{
   const open=indexedDB.open('nsk_exercise_files_v1',1);
   open.onupgradeneeded=()=>{if(!open.result.objectStoreNames.contains('files'))open.result.createObjectStore('files',{keyPath:'id'});};
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,transaction=db.transaction('files','readonly'),request=transaction.objectStore('files').get(id);
    transaction.oncomplete=()=>{db.close();resolve(request.result||null);};
    transaction.onabort=transaction.onerror=()=>{db.close();reject(transaction.error);};
   };
  });
 }
 window.NSKRinkArchive=Object.freeze({isId,isDrawing,canEdit,copy,get});
})();
