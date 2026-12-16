export type Role = 'owner' | 'admin' | 'member';
export type Organization = { id: string; name: string; role: Role; createdAt: string };
export type Variant = { id: string; productId: string; sku: string; name: string; priceCents: number; currency: 'BRL'; createdAt: string };
export type Product = { id: string; name: string; createdAt: string };
export type ProductDetail = Product & { variants: Variant[] };
export type VariantInput = { sku: string; name: string; priceCents: number };
export type Movement = { id: string; variantId: string; eventId: string; actorUserId: string; direction: 'in' | 'out'; quantity: number; balanceAfter: number; createdAt: string };
export type MovementInput = { eventId: string; direction: 'in' | 'out'; quantity: number };
export interface CommerceApi {
  organizations(): Promise<Organization[]>;
  createOrganization(name: string): Promise<Organization>;
  products(org: string): Promise<Product[]>;
  product(org: string, id: string): Promise<ProductDetail>;
  createProduct(org: string, name: string, variant: VariantInput): Promise<ProductDetail>;
  addVariant(org: string, product: string, variant: VariantInput): Promise<Variant>;
  updatePrice(org: string, product: string, variant: string, priceCents: number): Promise<Variant>;
  balance(org: string, variant: string): Promise<{ variantId: string; quantity: number }>;
  movements(org: string, variant: string): Promise<Movement[]>;
  move(org: string, variant: string, input: MovementInput): Promise<Movement>;
}
