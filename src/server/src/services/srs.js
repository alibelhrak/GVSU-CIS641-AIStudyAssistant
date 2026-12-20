/**
 * Spaced repetition for flashcards (a simple form of the SM-2 method that Anki uses).
 *
 * After each card the student says how well they knew it:
 *   1 Again: didn't know it. It comes back in a minute, and later reviews come sooner.
 *   2 Hard:  knew it with difficulty. A little longer than last time.
 *   3 Good:  knew it. The wait grows: 1 day, 3 days, then × the card's "ease" (2.5 at first).
 *   4 Easy:  knew it at once. A longer wait, and the card becomes easier.
 */
const MIN = 60_000;
const DAY = 86_400_000;
export const MIN_EASE = 1.3;

/** The card after an answer: { interval (days), ease, reps, lapses, due } */
export function schedule(card, grade, now = new Date()) {
  const ease0 = card.ease || 2.5;
  const reps0 = card.reps || 0;
  const interval0 = card.interval || 0;
  const t = now.getTime();
  let { lapses = 0 } = card;
  let ease = ease0; let reps = reps0; let interval;
  let due;
  if (grade === 1) {
    if (reps0 > 0) lapses += 1;
    ease = Math.max(MIN_EASE, ease0 - 0.2);
    reps = 0; interval = 0;
    due = t + MIN;
  } else if (grade === 2) {
    ease = Math.max(MIN_EASE, ease0 - 0.15);
    interval = reps0 === 0 ? 0 : Math.max(1, Math.round(interval0 * 1.2));
    due = interval === 0 ? t + 10 * MIN : t + interval * DAY;
  } else if (grade === 4) {
    ease = ease0 + 0.15;
    interval = reps0 === 0 ? 4 : Math.max(interval0 + 1, Math.round(interval0 * ease0 * 1.3));
    reps = reps0 + 1;
    due = t + interval * DAY;
  } else {   // 3 Good
    interval = reps0 === 0 ? 1 : reps0 === 1 ? 3 : Math.max(interval0 + 1, Math.round(interval0 * ease0));
    reps = reps0 + 1;
    due = t + interval * DAY;
  }
  return { interval, ease: Math.round(ease * 100) / 100, reps, lapses, due: new Date(due) };
}

/** What each button would do, for the labels under them ("1m", "10m", "3d", "2mo") */
export function preview(card, now = new Date()) {
  const out = {};
  for (const g of [1, 2, 3, 4]) out[g] = wait(schedule(card, g, now).due - now);
  return out;
}

export function wait(ms) {
  if (ms < 60 * MIN) return `${Math.max(1, Math.round(ms / MIN))}m`;
  if (ms < DAY) return `${Math.round(ms / (60 * MIN))}h`;
  const d = Math.round(ms / DAY);
  if (d < 30) return `${d}d`;
  if (d < 365) return `${Math.round(d / 30)}mo`;
  return `${(d / 365).toFixed(1).replace(/\.0$/, '')}y`;
}
