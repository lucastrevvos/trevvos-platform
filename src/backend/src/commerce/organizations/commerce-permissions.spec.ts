import { describe, expect, it } from 'vitest';
import {
  hasCommercePermission,
  type CommercePermission,
  type CommerceRole,
} from './commerce-permissions.js';

describe('Commerce permissions', () => {
  const permissions: CommercePermission[] = [
    'organization:read',
    'members:read',
    'members:manage',
    'catalog:read',
    'catalog:write',
    'inventory:read',
    'inventory:write',
  ];

  it.each<[CommerceRole, boolean[]]>([
    ['owner', [true, true, true, true, true, true, true]],
    ['admin', [true, true, false, true, true, true, true]],
    ['member', [true, false, false, true, false, true, false]],
  ])('enforces permissions for %s', (role, expected) => {
    expect(permissions.map((permission) => hasCommercePermission(role, permission)))
      .toEqual(expected);
  });

  it('denies an unknown role by default', () => {
    expect(hasCommercePermission('unknown' as CommerceRole, 'organization:read'))
      .toBe(false);
  });
});
