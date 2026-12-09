import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessStaffIntern,
  canManageStaffInternTargets,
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
