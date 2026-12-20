import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanQuestions, overlapGrade } from '../src/routes/exams.js';

test('exam questions from the AI are checked and fixed', () => {
  const qs = cleanQuestions([
    { type: 'mc', q: 'Which sequence shows veins dark?', options: ['TOF', 'SWI', 'T1', 'DWI'], answer: 1, topic: 'SWI' },
    { type: 'mc', q: 'Bad answer index', options: ['a', 'b'], answer: 7, explanation: 'b is right because…' },
    { type: 'mc', q: 'Unusable and nothing to keep', options: ['a'], answer: 3 },
    { type: 'mc', q: 'Answer given as text', options: ['ACA', 'PCA', 'MCA', 'SCA'], answer: 'pca' },
    { type: 'short', q: 'Explain TOF-MRA.', answer: 'Inflow of fresh blood makes arteries bright.' },
    { type: 'short', q: 'which sequence shows veins dark?', answer: 'dup' },
  ], 'both');
  assert.equal(qs.length, 4);
  assert.equal(qs[0].answer, 1);
  assert.equal(qs[1].type, 'short');            // unusable options → kept as a short question
  assert.equal(qs[2].answer, 1);
  assert.equal(qs[3].topic, 'General');
  assert.equal(cleanQuestions([{ type: 'mc', q: 'x', options: ['a'], answer: 0 }], 'mc').length, 0);
});

test('key-word grading when the AI is busy', () => {
  assert.equal(overlapGrade('Fresh blood flowing in makes the arteries bright', 'Inflow of fresh blood makes arteries bright').correct, true);
  assert.equal(overlapGrade('no idea', 'Inflow of fresh blood makes arteries bright').correct, false);
});

test('free video call links are hard to guess and readable', async () => {
  const { jitsiLink } = await import('../src/routes/groupExtras.js');
  const a = jitsiLink('CIS 641 team!'); const b = jitsiLink('CIS 641 team!');
  assert.match(a, /^https:\/\/meet\.jit\.si\/StudyPilot-CIS641team-[0-9a-f]{12}$/);
  assert.notEqual(a, b);
});

test('paper ids are found in DOIs, links and arXiv ids', async () => {
  const { parseId } = await import('../src/routes/papers.js');
  assert.deepEqual(parseId('https://doi.org/10.1109/CVPR.2016.90.'), { doi: '10.1109/CVPR.2016.90' });
  assert.deepEqual(parseId('doi: 10.48550/arXiv.2010.11929'), { arxiv: '2010.11929' });
  assert.deepEqual(parseId('https://arxiv.org/abs/1706.03762v7'), { arxiv: '1706.03762' });
  assert.deepEqual(parseId('2010.11929'), { arxiv: '2010.11929' });
  assert.deepEqual(parseId('vision transformers'), {});
});

test('backup Markdown keeps structure and links files', async () => {
  const { toMarkdown } = await import('../src/services/backup.js');
  const md = toMarkdown([
    { type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: 'Results', styles: {} }] },
    { type: 'numberedListItem', content: [{ type: 'text', text: 'AOPC ', styles: {} }, { type: 'text', text: '0.41', styles: { bold: true } }] },
    { type: 'checkListItem', props: { checked: true }, content: 'done' },
    { type: 'image', props: { url: '/api/note-files/abc?k=1' } },
  ]);
  assert.match(md, /^## Results/);
  assert.match(md, /1\. AOPC \*\*0\.41\*\*/);
  assert.match(md, /- \[x\] done/);
  assert.match(md, /!\[picture\]\(http.*\/api\/note-files\/abc\?k=1\)/);
});
