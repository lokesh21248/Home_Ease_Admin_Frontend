import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Admin Live Map skips live transit polylines for SCHEDULED bookings while preserving INSTANT polylines', () => {
  const dispatch = read('src/views/Module06Dispatch.jsx');
  assert.match(dispatch, /const bType = \(b\.bookingType \|\| b\.type \|\| ''\)\.toUpperCase\(\);/);
  assert.match(dispatch, /if \(b\.assignedWorkerId && bType !== 'SCHEDULED'\)/);
});

test('Admin Bookings drawer shows scheduled-specific lifecycle copy instead of Redis GEO live transit copy', () => {
  const bookings = read('src/views/Module02Bookings.jsx');
  assert.match(bookings, /Scheduled Slot & PIN-Code Validation/);
  assert.match(bookings, /no live GPS tracking/);
  assert.match(bookings, /Partner Assigned for Appointment/);
});
