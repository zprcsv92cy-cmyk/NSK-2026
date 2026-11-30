export function trainingSessionKey(team,date){if(!team||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Invalid training date');return [String(team),date];}
export function validateTrainingPayload(data){
 if(!data||typeof data!=='object'||Array.isArray(data))return false;
 const keys=['selected','selectedCoaches','goalies','goalieCount','allocation','revision','shirtColorCount','hall'];
 if(Object.keys(data).some(k=>!keys.includes(k)))return false;
 const ids=a=>Array.isArray(a)&&a.length<=200&&a.every(x=>typeof x==='string'&&/^[1-9][0-9]*$/.test(x))&&new Set(a).size===a.length;
 return (data.hall===undefined||['','Lilla Hallen','Stora hallen'].includes(data.hall))&&
 (data.shirtColorCount===undefined||[2,3,4,5,6].includes(data.shirtColorCount))&&ids(data.selected)&&Array.isArray(data.selectedCoaches)&&data.selectedCoaches.length<=200&&new Set(data.selectedCoaches).size===data.selectedCoaches.length&&data.selectedCoaches.every(id=>typeof id==='string'&&(/^[1-9][0-9]*$/.test(id)||/^equipment:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))&&ids(data.goalies)&&data.goalies.every(id=>data.selected.includes(id))&&
 Number.isInteger(data.goalieCount)&&data.goalieCount>=0&&data.goalieCount<=2&&data.goalies.length<=data.goalieCount&&
 Number.isInteger(data.revision)&&data.revision>=0&&Array.isArray(data.allocation)&&data.allocation.length<=6&&data.allocation.every(group=>ids(group)&&group.every(id=>data.selected.includes(id)&&!data.goalies.includes(id)))&&new Set(data.allocation.flat()).size===data.allocation.flat().length;
}
