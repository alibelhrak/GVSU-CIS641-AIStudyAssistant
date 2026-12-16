// Connect Blackboard: reading a school calendar feed (.ics) into courses and deadlines
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIcs, localTime, courseOf, typeOf, checkLink, seal, unseal, serviceOf } from '../src/services/lms.js';

const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Blackboard Inc.//Learn//EN',
  'BEGIN:VEVENT', 'UID:bb-1@blackboard', 'DTSTART:20261218T045900Z', 'DTEND:20261218T045900Z',
  'SUMMARY:Homework 5', 'CATEGORIES:CIS641.01.202710 - Intro to Systems Engineering', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:bb-2@blackboard', 'DTSTART;TZID=America/Detroit:20270120T100000', 'DTEND;TZID=America/Detroit:20270120T100000',
  'SUMMARY:Midterm Exam [MATH 201 - Calculus I (Winter 2027)]', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:bb-3@blackboard', 'DTSTART:20270105T140000Z', 'DTEND:20270105T153000Z', 'RRULE:FREQ=WEEKLY',
  'SUMMARY:Class meeting', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:bb-4@blackboard', 'DTSTART:20261222T120000Z',
  'SUMMARY:Lab report on the long', ' er experiment\\, part 2', 'LOCATION:GVSU_SE413_01', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

test('reads events, folded lines and escapes', () => {
  const ev = parseIcs(ICS);
  assert.equal(ev.length, 4);
  assert.equal(ev[3].summary, 'Lab report on the longer experiment, part 2');
  assert.equal(ev[1].tzid, 'America/Detroit');
  assert.ok(ev[2].rrule);
});

test('a due time just before midnight UTC is the right local day', () => {
  // 04:59 UTC on Dec 18 is 11:59 pm on Dec 17 in Michigan
  assert.deepEqual(localTime('20261218T045900Z', '', 'America/Detroit'), { date: '2026-12-17', time: '23:59' });
  assert.deepEqual(localTime('20270120T100000', 'America/Detroit', 'America/Detroit'), { date: '2027-01-20', time: '10:00' });
  assert.deepEqual(localTime('20270120', '', 'America/Detroit'), { date: '2027-01-20', time: '' });
});

test('finds the course code and name in Blackboard and Canvas styles', () => {
  const [hw, mid, , lab] = parseIcs(ICS);
  assert.deepEqual(courseOf(hw), { code: 'CIS 641', name: 'Intro to Systems Engineering' });
  assert.deepEqual(courseOf(mid), { code: 'MATH 201', name: 'Calculus I' });
  assert.equal(courseOf(lab).code, 'SE 413');
});

test('guesses the kind of deadline', () => {
  assert.equal(typeOf('Midterm Exam'), 'Exam');
  assert.equal(typeOf('Quiz 4: regression'), 'Quiz');
  assert.equal(typeOf('Final project report'), 'Project');
  assert.equal(typeOf('Read chapter 7'), 'Reading');
  assert.equal(typeOf('Homework 5'), 'Assignment');
});

test('only safe public https links are accepted', () => {
  assert.equal(checkLink('webcal://mybb.gvsu.edu/x.ics').protocol, 'https:');
  for (const bad of ['http://mybb.gvsu.edu/x.ics', 'https://127.0.0.1/x.ics', 'https://localhost/x', 'https://user:pw@site.edu/x', 'https://site.edu:8443/x', 'nonsense'])
    assert.throws(() => checkLink(bad), bad);
});

test('the stored link is encrypted and can be read back', () => {
  const box = seal('https://mybb.gvsu.edu/webapps/calendar/calendarFeed/abc/learn.ics');
  assert.ok(!box.includes('gvsu'));
  assert.equal(unseal(box), 'https://mybb.gvsu.edu/webapps/calendar/calendarFeed/abc/learn.ics');
  assert.equal(serviceOf('https://gvsu.instructure.com/feeds/calendars/user_x.ics'), 'Canvas');
});
