(()=>{
'use strict';
const prefix='nsk.training.draft.v1:';
const maxAge=12*60*60*1000;
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
const safeId=s=>typeof s==='string'&&/^(?:equipment:)?[\w-]{1,60}$/.test(s);
const ids=x=>Array.isArray(x)&&x.length<=400&&x.every(safeId);
const valid=x=>x&&ids(x.selected)&&ids(x.selectedCoaches)&&ids(x.goalies)&&
 Array.isArray(x.allocation)&&x.allocation.length<=6&&x.allocation.every(ids)&&
 [0,1,2].includes(x.goalieCount)&&Number.isInteger(x.shirtColorCount)&&x.shirtColorCount>=2&&x.shirtColorCount<=6&&
 ['', 'Lilla Hallen','Stora hallen'].includes(x.hall);
const fields=x=>({selected:x.selected,selectedCoaches:x.selectedCoaches,goalies:x.goalies,allocation:x.allocation,goalieCount:x.goalieCount,shirtColorCount:x.shirtColorCount,hall:x.hall});
function equal(a,b){
 if(!a||!b)return false;
 const snapshot=x=>({...fields(x),selected:[...x.selected].sort(),selectedCoaches:[...x.selectedCoaches].sort()});
 return JSON.stringify(snapshot(a))===JSON.stringify(snapshot(b));
}
function attach(userId,team){
 if((typeof userId!=='string'&&typeof userId!=='number')||!String(userId)||typeof team!=='string'||!team)return null;
 const scope=prefix+encodeURIComponent(JSON.stringify([String(userId),team]))+':';
 const key=d=>scope+d;
 const remove=d=>{try{sessionStorage.removeItem(key(d));}catch{}};
 function get(d){
  if(!validDate(d))return null;
  try{
   const r=JSON.parse(sessionStorage.getItem(key(d)));
   if(!r)return null;
   if(!Number.isSafeInteger(r.revision)||r.revision<0||!Number.isFinite(r.at)||Date.now()-r.at>maxAge||r.at>Date.now()+60000||!valid(r.base)||!valid(r.snapshot)){remove(d);return null;}
   return r;
  }catch{return null;}
 }
 function put(d,revision,base,snapshot){
  if(!validDate(d)||!Number.isSafeInteger(revision)||revision<0||!valid(base)||!valid(snapshot))return false;
  try{sessionStorage.setItem(key(d),JSON.stringify({revision,base:fields(base),snapshot:fields(snapshot),at:Date.now()}));return true;}catch{return false;}
 }
 function dates(){
  try{return Object.keys(sessionStorage).filter(k=>k.startsWith(scope)).map(k=>k.slice(scope.length)).filter(d=>get(d)).sort();}catch{return [];}
 }
 return {get,put,remove,dates};
}
window.NSKTrainingDraft=Object.freeze({attach,equal});
})();
