import test from 'node:test';
import assert from 'node:assert/strict';
import {trainingBase as base,trainingClientFixture as fixture} from './helpers/training-client-fixture.mjs';
test('removing attendance saves remaining color assignments instead of clearing all groups',async()=>{
 const f=fixture();f.toggle('2',false);await f.api.queue();assert.deepEqual(f.saved().selected,['1','3']);assert.deepEqual(f.saved().allocation,[['1'],[],['3']]);assert.equal(f.writes(),1);
});
test('new attendance automatically receives a color and remains manually editable',async()=>{
 const f=fixture();f.toggle('4',true);await f.api.queue();assert.deepEqual(f.saved().allocation,[['1','4'],['2'],['3']]);assert(!f.get('trainingGroups').children.some(g=>g.dataset.colorIndex==='-1'));const group=f.get('trainingGroups').children.find(g=>g.dataset.colorIndex==='0');const choose=group.children[1].children[1].children[1];choose.value='1';choose.fire('change');await f.api.queue();assert.deepEqual(f.saved().allocation,[['1'],['2','4'],['3']]);
});
test('attendance already assigns colors so distribution is unnecessary and does not reshuffle',async()=>{
 const f=fixture();f.toggle('4',true);await f.api.queue();f.api.distribute();await f.api.queue();assert.deepEqual(f.saved().allocation,[['1','4'],['2'],['3']]);const writes=f.writes();f.api.distribute();await f.api.queue();assert.equal(f.writes(),writes);
});
test('changing goalie preserves other groups and automatically colors the previous goalie',async()=>{
 const f=fixture({...base(),goalies:['1'],goalieCount:1,allocation:[[],['2'],['3']]});f.api.renderGoalieSelectors();const choose=f.get('trainingGoalies').children[0].children[0];choose.value='2';choose.fire('change');await f.api.queue();assert.deepEqual(f.saved().goalies,['2']);assert.deepEqual(f.saved().allocation,[['1'],[],['3']]);assert(!f.get('trainingGroups').children.some(g=>g.dataset.colorIndex==='-1'));
});
test('replacing imported attendance keeps colors for remaining players',async()=>{
 const f=fixture();f.api.initImport();f.api.import(['1','3','4']);f.get('trainingImportApply').fire('click');await f.api.queue();assert.deepEqual(f.saved().selected,['1','3','4']);assert.deepEqual(f.saved().allocation,[['1'],['4'],['3']]);
});

test('removing an attending goalie saves presence and keeps the remaining skater colors',async()=>{
 const f=fixture({...base(),goalies:['2'],goalieCount:1,allocation:[['1'],[],['3']]});f.toggle('2',false);await f.api.queue();assert.equal(f.saved().goalieCount,0);assert.deepEqual(f.saved().goalies,[]);assert.deepEqual(f.saved().allocation,[['1'],[],['3']]);
});

test('automatic attendance colors respect two and four configured groups',async()=>{
 for(const [count,allocation,expected] of [[2,[['1'],['2']],[['1','3'],['2','4']]],[4,[['1'],['2'],['3'],[]],[['1'],['2'],['3'],['4']]]]){
  const f=fixture({...base(),shirtColorCount:count,allocation});f.toggle('4',true);await f.api.queue();assert.deepEqual(f.saved().allocation,expected);
 }
});

test('distribution evens out assigned groups with minimal moves and excludes goalies',async()=>{
 const f=fixture({...base(),selected:['1','2','3','4','5'],goalies:['5'],goalieCount:1,
  allocation:[['1','2','3','4'],[],[]]});
 f.api.distribute();
 await f.api.queue();
 assert.deepEqual(f.saved().allocation,[['1','2'],['4'],['3']]);
 assert.deepEqual(f.saved().goalies,['5']);
 assert.equal(f.writes(),1);
});

test('changing the color count balances all selected groups including yellow and blue',async()=>{
 const f=fixture({...base(),selected:['1','2','3','4','5'],allocation:[['1','2','3','4','5'],[],[]]});
 f.api.initImport();
 const picker=f.get('trainingShirtColorCount');
 for(const count of [5,6,2]){
  picker.value=String(count);
  picker.fire('change');
  await f.api.queue();
  const saved=f.saved(),sizes=saved.allocation.map(group=>group.length);
  assert.equal(saved.shirtColorCount,count);
  assert.equal(sizes.length,count);
  assert(Math.max(...sizes)-Math.min(...sizes)<=1);
  assert.deepEqual(saved.allocation.flat().sort(),['1','2','3','4','5']);
 }
});

test('attendance import rebalances when the previous players are mostly in one group',async()=>{
 const f=fixture({...base(),allocation:[['1','2','3'],[],[]]});
 f.api.initImport();
 f.api.import(['1','2','3','4']);
 f.get('trainingImportApply').fire('click');
 await f.api.queue();
 assert.deepEqual(f.saved().allocation,[['1','2'],['4'],['3']]);
});

test('color summary reflects visible skaters only and refreshes when a player is moved',async()=>{
 const f=fixture({...base(),selected:['1','2','3','4'],goalies:['3'],goalieCount:1,
  allocation:[['1','3'],['2'],['4'],[],[],[]],shirtColorCount:6});
 f.api.renderGroups();
 const summary=f.get('trainingGroupCounts');
 const chips=()=>summary.children.slice(1).map(chip=>chip.textContent);
 assert.deepEqual(chips(),['Röd 1','Vit 1','Svart 1','Grön 0','Gul 0','Blå 0']);
 assert.equal(f.writes(),0);
 const move=f.get('trainingGroups').children[0].children[1].children[0].children[1];
 move.value='4';move.fire('change');await f.api.queue();
 assert.deepEqual(chips(),['Röd 0','Vit 1','Svart 1','Grön 0','Gul 1','Blå 0']);
 assert.equal(f.writes(),1);
 assert.deepEqual(f.saved().goalies,['3']);
});

test('color summary includes unassigned skaters and has a useful empty state',()=>{
 const f=fixture({...base(),selected:['1'],allocation:[[],[],[]]});
 f.api.renderGroups();
 assert.equal(f.get('trainingGroupCounts').children.at(-1).textContent,'Utan tröjfärg 1');
 assert.equal(f.writes(),0);
 const empty=fixture({...base(),selected:[],allocation:[[],[],[]]});
 empty.api.renderGroups();
 assert.equal(empty.get('trainingGroupCounts').textContent,'Inga utespelare valda.');
});

test('arrow controls reorder within a color, persist the exact order, and leave all other fields alone',async()=>{
 const initial={...base(),selected:['1','2','3','4','5'],goalies:['5'],goalieCount:1,
  allocation:[['1','2','3'],['4'],[]]};
 const f=fixture(initial);
 const rows=()=>f.get('trainingGroups').children[0].children[1].children;
 const labels=()=>rows().map(row=>row.children[0].textContent);
 const arrows=position=>rows()[position].children[2].children;
 f.api.renderGroups();
 assert.equal(arrows(0)[0].disabled,true);
 assert.equal(arrows(2)[1].disabled,true);
 assert.equal(f.get('trainingGroups').children[1].children[1].children[0].children.length,2);
 arrows(0)[0].fire('click');
 assert.equal(f.writes(),0);
 arrows(2)[0].fire('click');
 arrows(1)[0].fire('click');
 await f.api.queue();
 assert.deepEqual(labels(),['Player 3','Player 1','Player 2']);
 assert.deepEqual(f.saved(),{...initial,allocation:[['3','1','2'],['4'],[]]});
 const reopened=fixture(f.saved());reopened.api.renderGroups();
 assert.deepEqual(reopened.get('trainingGroups').children[0].children[1].children.map(row=>row.children[0].textContent),labels());
});
