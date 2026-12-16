export interface InventoryBalance {
  variantId: string;
  quantity: number;
}

export interface InventoryMovement {
  id: string;
  variantId: string;
  eventId: string;
  direction: 'in' | 'out';
  quantity: number;
  balanceAfter: number;
  actorUserId: string;
  createdAt: Date;
}

export interface MovementInput {
  eventId: string;
  direction: 'in' | 'out';
  quantity: number;
}
