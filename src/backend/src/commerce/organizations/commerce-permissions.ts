export type CommerceRole = 'owner' | 'admin' | 'member';

export type CommercePermission =
  | 'organization:read'
  | 'members:read'
  | 'members:manage';

const permissions: Record<CommerceRole, readonly CommercePermission[]> = {
  owner: ['organization:read', 'members:read', 'members:manage'],
  admin: ['organization:read', 'members:read'],
  member: ['organization:read'],
};

export function hasCommercePermission(
  role: CommerceRole,
  permission: CommercePermission,
): boolean {
  return Object.hasOwn(permissions, role) && permissions[role].includes(permission);
}
