import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyPrize, type EventProgress } from '../../shared/rewards';
import { closing, emptyStats, festivalPending, opening, second } from '../../shared/festival';
import { nextRefresh, taskIndicators } from '../src/task-indicators';

const now = Date.parse('2026-12-28T12:00:00+08:00');
const done = {now, signed:true, festivalPending:false, events:[]};
const challenge: EventProgress = {
  id:1, title:'初战', mode:'duel', hero:0, games:1, wins:0, gifts:0, stock:1,
  prize:{...emptyPrize(), power:0, skin:1}, starts:now-1, ends:now+100, deadline:now+200,
  paused:0, remaining:1, played:0, won:0, delivered:0, reserved:0, claimed:null,
};
function check(change: Partial<EventProgress>) {
  return taskIndicators({...done, events:[{...challenge,...change}]});
}

test('task indicators distinguish guest, daily and finite festival goals', () => {
  assert.equal(taskIndicators().tasks,false);
  assert.equal(taskIndicators(done).tasks,false);
  assert.equal(taskIndicators({...done,signed:false}).tasks,true);
  assert.equal(taskIndicators({...done,festivalPending:true}).tasks,true);
  assert.equal(check({}).tasks,true);
  assert.equal(check({}).roles.size,0);
  for (const change of [{paused:1},{remaining:0},{starts:now+1},{ends:now}]) {
    assert.equal(check(change).tasks,false);
  }
});

test('repeatable goals and future festival stages do not leave a permanent reminder', () => {
  const stats = {...emptyStats(),games:40,gifts:30,kills:30,reversals:1,dodges:5,mvp:3,repeat:3,roles:5,duels:3,snow:1};
  assert.equal(festivalPending(emptyStats(),opening),true);
  assert.equal(festivalPending(stats,second-1),false);
  assert.equal(festivalPending(stats,second),true);
  assert.equal(festivalPending({...stats,newYear:1},second),false);
  assert.equal(festivalPending(emptyStats(),closing),false);
});

test('only reserved and unclaimed character rewards light the character entry', () => {
  const reserved = {reserved:1,remaining:0,paused:1,ends:now};
  assert.deepEqual([...check(reserved).roles.keys()],[0]);
  assert.equal(check({...reserved,prize:{...emptyPrize(),coins:100}}).roles.size,0);
  assert.equal(check({...reserved,prize:{...emptyPrize(),coins:100}}).tasks,true);
  for (const change of [{claimed:now},{deadline:now}]) {
    const result = check({...reserved,...change});
    assert.equal(result.tasks,false);
    assert.equal(result.roles.size,0);
  }
});

test('refresh at the next activity boundary or Beijing midnight', () => {
  assert.equal(nextRefresh(done),Date.parse('2026-12-29T00:00:00+08:00'));
  assert.equal(nextRefresh({...done,events:[challenge]}),challenge.ends);
  assert.equal(nextRefresh({...done,events:[{...challenge,reserved:1}]}),challenge.deadline);
  assert.equal(nextRefresh({...done,events:[challenge],nextEvent:now+50}),now+50);
});
