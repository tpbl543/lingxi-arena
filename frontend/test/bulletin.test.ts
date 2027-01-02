import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasRead, localDay, popupDue, noticeKey, outstanding, ReadingTime, type Alert } from '../src/bulletin-policy';

test('urgent notices take precedence, previous revisions and ordinary notices do not block', () => {
  const basic = { title: '公告', body: '欢迎' };
  const one: Alert = { ...basic, id: 1, revision: 2, priority: 'T0' };
  const two: Alert = { ...one, id: 2, priority: 'T1' };
  const three: Alert = { ...one, id: 3 };
  const four: Alert = { ...one, id: 4, priority: 'T1' };
  const unread = outstanding([four, three, two, one, basic], new Set(['1:1', '3:2']));
  assert.deepEqual(unread.map(noticeKey), ['1:2', '4:2', '2:2']);
});

test('ordinary notices respect the server revision without entering the priority queue', () => {
  const notice = { title: '通知', body: '欢迎', id: 14, revision: 2 };
  const read = new Set(['14:2']);
  assert.equal(hasRead(notice, read), true);
  assert.equal(hasRead({ ...notice, revision: 3 }, read), false);
  assert.equal(hasRead({ title: '通知', body: '离线' }, read), false);
  assert.deepEqual(outstanding([notice], new Set()), []);
});

test('reading must exceed five seconds of foreground time, even after hiding, blur and suspended frames', () => {
  const clock = new ReadingTime();
  for (let ms = 0; ms <= 2000; ms += 100) clock.sample(ms, true);
  clock.sample(2100, false);
  assert.equal(clock.sample(9000, true), 2000);
  clock.pause();
  assert.equal(clock.sample(17000, true), 2000);
  assert.equal(clock.sample(31000, true), 2250);
  for (let ms = 31250; ms <= 33750; ms += 250) clock.sample(ms, true);
  assert.equal(clock.ready, false);
  assert.equal(clock.sample(33751, true), 5001);
  assert.equal(clock.ready, true);
});

test('the daily welcome uses the local calendar day across year boundaries', () => {
  const day = localDay(new Date(2026, 11, 31, 0, 0));
  assert.equal(localDay(new Date(2026, 11, 31, 23, 59)), day);
  assert.notEqual(localDay(new Date(2027, 0, 1, 0, 0)), day);
});

test('a one-second preview is separate from read state and cannot suppress T0 or a later revision', () => {
  const clock = new ReadingTime('T1');
  assert.equal(clock.duration, 1000);
  for (let ms = 0; ms <= 500; ms += 100) clock.sample(ms, true);
  clock.sample(600, false);
  assert.equal(clock.sample(3000, true), 500);
  clock.sample(3250, true);
  assert.equal(clock.sample(3500, true), clock.duration);
  const update: Alert = { title:'新赛季', body:'新赛季已开启', id:5, revision:1, priority:'T1' };
  const urgent: Alert = { ...update, id:6, priority:'T0' };
  const shown = new Set(['5:1', '6:1']), read = new Set<string>();
  assert.deepEqual(outstanding([update, urgent], read, shown), [urgent]);
  assert.equal(hasRead(update, read), false);
  assert.deepEqual(outstanding([{ ...update, revision:2 }], read, shown).map(noticeKey), ['5:2']);
});

test('automatic popups are opt-in, independent from urgent alerts and read reminders', () => {
  const n = { title:'投票', body:'请选择', id:5, revision:3 };
  assert.equal(popupDue(n,false,'','today'), false);
  assert.equal(popupDue({...n, popup:'once'},false,'','today'), true);
  assert.equal(popupDue({...n, popup:'once'},false,'yesterday','today'), false);
  assert.equal(popupDue({...n, popup:'daily'},false,'today','today'), false);
  assert.equal(popupDue({...n, popup:'daily'},false,'yesterday','today'), true);
  assert.equal(popupDue({...n, popup:'open'},true,'today','today'), false);
  assert.equal(popupDue({...n, popup:'open', repeatRead:true},true,'today','today'), true);
  assert.equal(popupDue({...n, popup:'open', priority:'T0'},false,'','today'), false);
});
