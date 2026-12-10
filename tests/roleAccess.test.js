import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessRoute, isSupremeAdminUser } from '../src/utils/roleAccess.js';

test('leaderAt12 cannot access the admin screen', () => {
  const user = { role: 'LeaderAt12', email: 'leader@example.test' };
  assert.equal(canAccessRoute({ user, allowedRoles: ['admin'] }), false);
  assert.equal(canAccessRoute({ user, allowedRoles: ['admin'], strictRoleCheck: true }), false);
});

test('normal admin can access the admin screen', () => {
  assert.equal(canAccessRoute({ user: { role: 'admin' }, allowedRoles: ['admin'], strictRoleCheck: true }), true);
});

test('super admin flag works on strict admin routes', () => {
  const user = { role: 'leaderAt12', is_supreme_admin: true };
  assert.equal(canAccessRoute({ user, allowedRoles: ['admin'], strictRoleCheck: true }), true);
  assert.equal(isSupremeAdminUser(user), true);
});

test('email alone does not grant supreme admin access', () => {
  const user = { role: 'leaderAt12', email: 'tkgenia1234@gmail.com' };
  assert.equal(isSupremeAdminUser(user), false);
  assert.equal(canAccessRoute({ user, allowedRoles: ['admin'], strictRoleCheck: true }), false);
});

test('custom roles are denied admin pages even with hierarchy fallback', () => {
  const user = { role: 'Welcome Team' };
  assert.equal(canAccessRoute({ user, allowedRoles: ['admin'] }), false);
});

test('higher system roles keep access to lower system pages', () => {
  assert.equal(canAccessRoute({ user: { role: 'admin' }, allowedRoles: ['leader'] }), true);
});

test('superadmin role variants are recognised as supreme', () => {
  assert.equal(isSupremeAdminUser({ role: 'super_admin' }), true);
  assert.equal(isSupremeAdminUser({ role: 'supreme-admin' }), true);
});
