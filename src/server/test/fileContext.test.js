// Long files in Ask AI: the AI gets the whole file when it fits, or else the parts that matter
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFileContext, chunkFile } from '../src/services/fileContext.js';

// A 120-page "textbook": each page talks about one topic
const topics = ['loops', 'recursion', 'sorting', 'graphs', 'hashing', 'trees'];
const book = Array.from({ length: 120 }, (_, i) => `[Page ${i + 1}]\nChapter on ${topics[i % 6]}. ${'Filler sentence about computing. '.repeat(30)}`
  + (i === 87 ? ' Dijkstra shortest path uses a priority queue with relaxation of edges.' : '')).join('\n');
const file = { name: 'Algorithms.pdf', info: 'PDF · 120 pages', text: book };

test('a short file is sent whole', () => {
  const out = buildFileContext([{ name: 'a.txt', text: 'Mutation testing changes code on purpose.' }], 'what is mutation testing', 60000);
  assert.match(out, /complete/);
  assert.match(out, /Mutation testing changes code/);
});

test('pieces keep their page numbers', () => {
  const chunks = chunkFile(file, 0);
  assert.ok(chunks.length > 50);
  assert.ok(chunks.some((c) => c.label === 'Page 88'));
});

test('a question finds the right page in a long file and stays within the budget', () => {
  const out = buildFileContext([file], 'How does Dijkstra shortest path use the priority queue?', 12000);
  assert.ok(out.length < 14000);
  assert.match(out, /Dijkstra shortest path uses a priority queue/);
  assert.match(out, /showing \d+ of \d+ parts/);
});

test('"summarize" spreads over the whole file', () => {
  const out = buildFileContext([file], 'Summarize this PDF', 20000);
  const pages = [...out.matchAll(/\[Page (\d+)\]/g)].map((m) => Number(m[1]));
  assert.ok(Math.min(...pages) <= 5 && Math.max(...pages) >= 100, `pages ${Math.min(...pages)}-${Math.max(...pages)}`);
});

test('a named page or slide is always included', () => {
  const out = buildFileContext([file], 'explain page 73', 12000);
  assert.match(out, /\[Page 73\]/);
});
