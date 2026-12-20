import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, preview } from '../src/services/srs.js';

const now = new Date('2026-12-20T12:00:00Z');
const days = (d) => Math.round((d.due - now) / 86_400_000);

test('a new card: Good → 1 day, then 3 days, then × ease', () => {
  let c = { ease: 2.5, reps: 0, interval: 0 };
  c = schedule(c, 3, now); assert.equal(c.interval, 1); assert.equal(days(c), 1);
  c = schedule(c, 3, now); assert.equal(c.interval, 3);
  c = schedule(c, 3, now); assert.equal(c.interval, 8);   // 3 × 2.5 = 7.5 → 8
});

test('Again brings the card back in a minute, lowers ease and counts a lapse', () => {
  const c = schedule({ ease: 2.5, reps: 3, interval: 8 }, 1, now);
  assert.equal(c.reps, 0); assert.equal(c.interval, 0); assert.equal(c.lapses, 1);
  assert.equal(c.ease, 2.3);
  assert.equal(c.due - now, 60_000);
});

test('ease never drops below 1.3 and Easy waits longest', () => {
  let c = { ease: 1.35, reps: 2, interval: 5 };
  c = schedule(c, 1, now); assert.equal(c.ease, 1.3);
  const p = preview({ ease: 2.5, reps: 2, interval: 5 }, now);
  assert.deepEqual(p, { 1: '1m', 2: '6d', 3: '13d', 4: '16d' });
});

test('AI card replies are read even when wrapped or slightly off', async () => {
  const { parseCards } = await import('../src/routes/flashcards.js');
  assert.deepEqual(parseCards('```json\n{"cards":[{"front":"What is MRA?","back":"Magnetic resonance angiography."},{"front":"what is mra?","back":"dup"}]}\n```'),
    [{ front: 'What is MRA?', back: 'Magnetic resonance angiography.' }]);
  assert.deepEqual(parseCards('Here you go: [{"question":"Q","answer":"A"}]'), [{ front: 'Q', back: 'A' }]);
  assert.deepEqual(parseCards('nothing'), []);
});

test('error alerts group the same problem under one key', async () => {
  const { fingerprint } = await import('../src/services/alerts.js');
  const a = fingerprint('server', 'Cast to ObjectId failed for 6b25af445ef0dea0d01907e5', 'PATCH /api/notes/6b25af445ef0dea0d01907e5');
  const b = fingerprint('server', 'Cast to ObjectId failed for 6b25afeae2b149846c96691f', 'PATCH /api/notes/6b25afeae2b149846c96691f');
  assert.equal(a, b);
  assert.notEqual(a, fingerprint('browser', 'Cast to ObjectId failed', 'PATCH /api/notes/x'));
});
