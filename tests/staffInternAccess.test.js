import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessStaffIntern,
  canManageStaffInternTargets,
  filterGlobalServiceEvents,
  getCurrentWeekDateRange,
  getServiceForDate,
  getWeekIdentifierForDate,
  isStaffInternSuperAdmin,
} from '../src/utils/staffIntern.js';

const ALLOWED_VIEW_ROLES = [
  { role: 'admin' },
  { role: 'Admin' },
  { role: 'leader' },
  { role: 'leader@1' },
  { role: 'leader at 1' },
  { role: 'leaderAt12' },
  { role: 'leader@12' },
  { role: 'user', is_supreme_admin: true },
  { role: 'superadmin' },
];

const DENIED_VIEW_ROLES = [
  { role: 'user' },
  { role: 'registrant' },
  { role: 'member' },
  { role: 'Bishop' },
  { role: 'leader144' },
  { role: 'Welcome Team' },
  { role: '' },
  {},
  null,
];

test('admins, super admins, leader@12 and leader@1 can access the Staff & Intern tab', () => {
  ALLOWED_VIEW_ROLES.forEach((user) => {
    assert.equal(
      canAccessStaffIntern(user),
      true,
      `expected access for ${JSON.stringify(user)}`,
    );
  });
});

test('every other role cannot access the Staff & Intern tab', () => {
  DENIED_VIEW_ROLES.forEach((user) => {
    assert.equal(
      canAccessStaffIntern(user),
      false,
      `expected no access for ${JSON.stringify(user)}`,
    );
  });
});

test('only admins and super admins may edit a saved target', () => {
  ALLOWED_VIEW_ROLES.forEach((user) => {
    const expected =
      user.role === 'admin' ||
      user.role === 'Admin' ||
      user.is_supreme_admin === true ||
      user.role === 'superadmin';
    assert.equal(
      canManageStaffInternTargets(user),
      expected,
      `unexpected manage permission for ${JSON.stringify(user)}`,
    );
  });
});

test('supreme admin detection uses the flag, the role and the known e-mail', () => {
  assert.equal(isStaffInternSuperAdmin({ role: 'leader', is_supreme_admin: true }), true);
  assert.equal(isStaffInternSuperAdmin({ role: 'superadmin' }), true);
  assert.equal(
    isStaffInternSuperAdmin({
      role: 'user',
      email: 'plaatjiessamuel98@gmail.com',
    }),
    true,
  );
  assert.equal(
    isStaffInternSuperAdmin({ role: 'leader', email: 'someone@example.test' }),
    false,
  );
});

test('the default service date range is the full Monday-Sunday week', () => {
  assert.deepEqual(
    getCurrentWeekDateRange(new Date(2026, 11, 10)),
    { start: '2026-12-07', end: '2026-12-13' },
  );
});

test('global service events are constrained to the selected range and target weekdays', () => {
  const events = [
    { session_id: 'sunday', date: '2026-12-13', isGlobal: true, eventName: 'Sunday' },
    { session_id: 'friday', date: '2026-12-11', isGlobal: true, eventName: 'Friday' },
    { session_id: 'monday', date: '2026-12-07', isGlobal: true, eventName: 'Monday' },
    { session_id: 'outside', date: '2026-12-18', isGlobal: true, eventName: 'Outside' },
    { session_id: 'local', date: '2026-12-11', isGlobal: false, eventName: 'Local' },
  ];

  assert.deepEqual(
    filterGlobalServiceEvents(events, '2026-12-07', '2026-12-13')
      .map((event) => event.session_id),
    ['friday', 'sunday'],
  );
});

test('service and ISO-week mapping use the event session date', () => {
  assert.equal(getServiceForDate('2026-12-11'), 'friday');
  assert.equal(getServiceForDate('2026-12-13'), 'sunday');
  assert.equal(getServiceForDate('2026-12-10'), null);
  assert.equal(getWeekIdentifierForDate('2027-01-01'), '2026-W53');
});
