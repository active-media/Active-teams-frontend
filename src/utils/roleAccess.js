import { normalizeRole, ROLE_HIERARCHY } from './roleNormalizer.js';

const SUPREME_ROLES = ['superadmin', 'supremeadmin'];

export const isSupremeAdminUser = (user) =>
  user?.is_supreme_admin === true || SUPREME_ROLES.includes(normalizeRole(user?.role));

export const canAccessRoute = ({ user, allowedRoles = [], strictRoleCheck = false }) => {
  if (!user) return false;
  if (allowedRoles.length === 0) return true;

  const userRole = normalizeRole(user.role);
  const normalizedAllowedRoles = allowedRoles.map(normalizeRole);
  const hasExactRole = normalizedAllowedRoles.includes(userRole);

  if (strictRoleCheck) {
    return isSupremeAdminUser(user) || hasExactRole;
  }

  if (isSupremeAdminUser(user)) return true;

  const userLevel = ROLE_HIERARCHY[userRole] || 0;
  return normalizedAllowedRoles.some((role) => userLevel >= (ROLE_HIERARCHY[role] || 0));
};
