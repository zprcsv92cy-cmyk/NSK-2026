import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const all=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const code=all.slice(all.indexOf('  async function readPoolCloseReview'),all.indexOf('  let matchvySaving'));
function harness(){
 const match=(lag_no,match_no,id,opponent)=>({lag_no,match_no,id,opponent});
 const byMatch={
  '1:1':[{done:true},{done:true}],
  '1:2':[{done:true},{done:false}],
  '1:3':[{done:false},{done:false}],
  '2:1':[],
  '2:2':[{done:true}]
 };
 let reads=[],prompts=[],accept=true,team='NSK';
 const s=vm.createContext({window:{Auth:{getToken:()=> 'fiktiv',activeTeam:()=>team}},confirm(m){prompts.push(m);return typeof accept==='function'?accept():accept;},
 DB:{listPoolMatchPlan:async()=>[match(1,1,1),match(1,2,2),match(1,3,3),match(2,1,4),match(2,2,null)],
 listPoolTeamMatchConfigs:async()=>[match(1,1,1,'Islag   Nord'),match(1,2,2),match(1,3,3),match(2,1,4)],
 listShiftSchema:async(id,l,m,o)=>{reads.push([id,l,m,o.fresh]);return byMatch[l+':'+m];}}});
 vm.runInContext(code+'\nthis.review=readPoolCloseReview;this.confirmReview=confirmPoolCloseReview;',s);
 return {s,reads,prompts,byMatch,changeTeam:()=>{team='Another';},choose:x=>{accept=x;}};
}
test('poäng/statistik: avslutad plus påbörjad, aldrig tom eller ospelad',async()=>{
 const h=harness();const r=await h.s.review('10');
 assert.match(r.message,/Räknas i statistiken \(2\):\nLag 1, match 1 · Islag Nord · avslutad\nLag 1, match 2 · påbörjad, 1 av 2/);
 assert.match(r.message,/Räknas inte i statistiken \(3\):\nLag 1, match 3 · inga genomförda byten sparade\nLag 2, match 1 · inget bytesschema sparat\nLag 2, match 2 · saknar sparad matchuppställning/);
 assert.equal(h.reads.length,5);assert(h.reads.every(x=>x[3]));
});
test('en ny markering från en annan ledare gör att avslutet måste granskas på nytt',async()=>{
 const h=harness();h.choose(()=>{h.byMatch['1:3'][0].done=true;return true;});
 await assert.rejects(h.s.confirmReview('10'),/Matchläget har ändrats/);
 assert.equal(h.prompts.length,1);assert.equal(h.reads.length,10);
});
test('avbryt läser inte en gång till och en misslyckad läsning ger ingen bekräftelse',async()=>{
 const h=harness();h.choose(false);
 assert.equal(await h.s.confirmReview('10'),false);assert.equal(h.reads.length,5);
 const failing=harness();failing.s.DB.listShiftSchema=async()=>{throw Error('offline');};
 await assert.rejects(failing.s.confirmReview('10'),/offline/);assert.equal(failing.prompts.length,0);
});
test('ett lagbyte under bekräftelsen tillåter inte avslut',async()=>{
 const h=harness();h.choose(()=>{h.changeTeam();return true;});
 await assert.rejects(h.s.confirmReview('10'),/Matchläget har ändrats/);
});
