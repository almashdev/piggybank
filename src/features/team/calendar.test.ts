import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarAttachment, meetingFile, organizer } from './calendar.ts';

const m = { id: '00000000-0000-4000-8000-000000000001', at: '2027-01-12T19:00:00Z', minutes: 45, title: 'Interview: Support person', where: 'https://meet.example.test/a' };
const from = 'PiggyBank <hello@piggybank.cards>', to = { name: 'Ivo Example', email: 'ivo@example.test' };
test('an invite, its new time and its end are one entry: the same id and a rising number', () => {
  const a = meetingFile('interview', m, from, to, false, new Date('2027-01-05T10:00:00Z')), b = meetingFile('interview', { ...m, at: '2027-01-13T19:00:00Z' }, from, to, false, new Date('2027-01-05T10:00:01Z')), c = meetingFile('interview', m, from, to, true, new Date('2027-01-06T10:00:00Z'));
  const uid = (s: string) => /^UID:(.*)$/m.exec(s)![1]!.trim(), seq = (s: string) => Number(/^SEQUENCE:(\d+)/m.exec(s)![1]);
  assert.equal(uid(a), `interview-${m.id}@piggybank.cards`); assert.equal(uid(b), uid(a)); assert.equal(uid(c), uid(a));
  assert.ok(seq(a) < seq(b) && seq(b) < seq(c));
  assert.match(a, /METHOD:REQUEST/); assert.match(c, /METHOD:CANCEL/); assert.match(c, /STATUS:CANCELLED/);
  assert.match(a, /DTSTART;TZID=America\/Toronto:20270112T140000/); assert.match(a, /DTEND;TZID=America\/Toronto:20270112T144500/);
});
test('the attachment says what the calendar must do, and names no other company', () => {
  const ics = meetingFile('interview', m, from, to, true), f = calendarAttachment(ics);
  assert.equal(f.content_type, 'text/calendar; method=CANCEL; charset=UTF-8');
  assert.equal(Buffer.from(f.content, 'base64').toString('utf8'), ics);
  assert.match(ics, /PRODID:-\/\/PiggyBank\/\//);
});
test('a file for one\'s own calendar has no guest', () => {
  const t = meetingFile('townhall', { ...m, where: null, about: 'One\nTwo' }, from);
  assert.match(t, /METHOD:PUBLISH/); assert.doesNotMatch(t, /ATTENDEE/); assert.match(t, /DESCRIPTION:One\\nTwo/);
  assert.deepEqual(organizer('hello@piggybank.cards'), { name: 'PiggyBank', email: 'hello@piggybank.cards' });
});
