// Connect Blackboard: reading a school calendar feed (.ics) into courses and deadlines
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIcs, localTime, courseOf, typeOf, checkLink, seal, unseal, serviceOf, isDeadline, occurrences, expandEvents } from '../src/services/lms.js';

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

test('recognizes Google, Outlook, Apple and school calendars', () => {
  assert.equal(serviceOf('https://calendar.google.com/calendar/ical/x%40gmail.com/private-abc/basic.ics'), 'Google Calendar');
  assert.equal(serviceOf('https://outlook.office365.com/owa/calendar/abc/def/calendar.ics'), 'Outlook');
  assert.equal(serviceOf('https://p42-caldav.icloud.com/published/2/abc'), 'Apple Calendar');
  assert.equal(serviceOf('https://mybb.gvsu.edu/webapps/calendar/calendarFeed/abc/learn.ics'), 'Blackboard');
  assert.equal(serviceOf('https://example.org/cal.ics'), 'Calendar');
});

test('a personal calendar only gives deadlines that say so and name a course', () => {
  const ev = (summary, extra = {}) => ({ summary, start: '20261218', allDay: true, ...extra });
  assert.equal(isDeadline(ev("Mom's birthday"), false), false);
  assert.equal(isDeadline(ev('CIS 641 homework 5 due'), false), true);
  assert.equal(isDeadline(ev('Quiz'), false), false);
  assert.equal(isDeadline(ev("Mom's birthday"), true), true);   // from Blackboard, every one-off item is a deadline
});

test('repeating classes: weekly on Monday and Wednesday, with a skipped day', () => {
  const days = occurrences('2027-01-11', 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270131T235959Z', '2027-01-01', '2027-02-28', new Set(['2027-01-18']));
  assert.deepEqual(days, ['2027-01-11', '2027-01-13', '2027-01-20', '2027-01-25', '2027-01-27']);
  assert.deepEqual(occurrences('2027-01-11', 'FREQ=DAILY;COUNT=3', '2027-01-12', '2027-01-31'), ['2027-01-12', '2027-01-13']);
});

test('expands a Google-style class into local times, also with an Outlook time zone name', () => {
  const ics = ['BEGIN:VCALENDAR',
    'BEGIN:VEVENT', 'UID:class-1', 'DTSTART;TZID=America/Detroit:20270111T100000', 'DTEND;TZID=America/Detroit:20270111T111500',
    'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'EXDATE;TZID=America/Detroit:20270113T100000', 'SUMMARY:CIS 641 lecture', 'LOCATION:MAK B-1-120', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:work', 'DTSTART;TZID=Eastern Standard Time:20270112T170000', 'DTEND;TZID=Eastern Standard Time:20270112T210000', 'SUMMARY:Work shift', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  const out = expandEvents(parseIcs(ics), '2027-01-11', '2027-01-17', 'America/Detroit');
  assert.deepEqual(out.map((e) => [e.date, e.start, e.end, e.title]), [
    ['2027-01-11', '10:00', '11:15', 'CIS 641 lecture'],
    ['2027-01-12', '17:00', '21:00', 'Work shift'],
  ]);
});

test('titles lose the course code however it is written', async () => {
  const { cleanTitleForTest } = await import('../src/services/lms.js');
  const c = { code: 'MATH 201' };
  assert.equal(cleanTitleForTest('MATH 201 homework 8 due', c), 'Homework 8');
  assert.equal(cleanTitleForTest('MATH201.01 - Quiz 2', c), 'Quiz 2');
  assert.equal(cleanTitleForTest('Midterm Exam [MATH 201 - Calculus I (Winter 2027)]', c), 'Midterm Exam');
});
