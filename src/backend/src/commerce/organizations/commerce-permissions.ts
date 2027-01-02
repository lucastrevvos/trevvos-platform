export type CommerceRole = 'owner' | 'admin' | 'member';

export type CommercePermission =
  | 'organization:read'
  | 'members:read'
  | 'members:manage'
  | 'catalog:read'
  | 'catalog:write'
  | 'inventory:read'
  | 'channels:connect'
  | 'inventory:write';

const permissions: Record<CommerceRole, readonly CommercePermission[]> = {
  owner: ['channels:connect', 'organization:read', 'members:read', 'members:manage', 'catalog:read', 'catalog:write', 'inventory:read', 'inventory:write'],
  admin: ['organization:read', 'members:read', 'catalog:read', 'catalog:write', 'inventory:read', 'inventory:write'],
  member: ['organization:read', 'catalog:read', 'inventory:read'],
};

export function hasCommercePermission(
  role: CommerceRole,
  permission: CommercePermission,
): boolean {
  return Object.hasOwn(permissions, role) && permissions[role].includes(permission);
}
