import type { CommerceApi, Movement, MovementInput, Organization, ProductDetail, Variant, VariantInput } from './types';

const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

export function createDemoApi(): CommerceApi {
  const organizations: Organization[] = [{ id: 'demo-store', name: 'Loja Demonstração', role: 'owner', createdAt: now() }];
  const catalog = new Map<string, ProductDetail[]>();
  const balances = new Map<string, number>();
  const history = new Map<string, Movement[]>();

  function list(org: string): ProductDetail[] {
    if (!organizations.some((item) => item.id === org)) throw new Error('Organização não encontrada.');
    if (!catalog.has(org)) catalog.set(org, []);
    return catalog.get(org)!;
  }
  function find(org: string, id: string) {
    const product = list(org).find((item) => item.id === id);
    if (!product) throw new Error('Produto não encontrado.');
    return product;
  }
  function findVariant(org: string, id: string) {
    const variant = list(org).flatMap((item) => item.variants).find((item) => item.id === id);
    if (!variant) throw new Error('Variante não encontrada.');
    return variant;
  }
  function price(value: number) {
    if (!Number.isInteger(value) || value < 0 || value > 2147483647) throw new Error('Preço inválido.');
    return value;
  }
  function name(value: string, limit: number) {
    const result = value.trim();
    if (!result || result.length > limit) throw new Error('Nome inválido.');
    return result;
  }
  function variant(org: string, productId: string, input: VariantInput): Variant {
    const raw = input.sku.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(raw)) throw new Error('SKU inválido.');
    const sku = raw.toUpperCase();
    if (list(org).some((item) => item.variants.some((v) => v.sku === sku))) throw new Error('SKU já cadastrado nesta empresa.');
    return { id: uuid(), productId, sku, name: name(input.name, 120), priceCents: price(input.priceCents), currency: 'BRL', createdAt: now() };
  }

  const initial: ProductDetail = {
    id: 'demo-shirt', name: 'Camiseta básica', createdAt: now(),
    variants: [
      { id: 'demo-shirt-m', productId: 'demo-shirt', sku: 'CAM-PT-M', name: 'Preta · M', priceCents: 4990, currency: 'BRL', createdAt: now() },
      { id: 'demo-shirt-g', productId: 'demo-shirt', sku: 'CAM-PT-G', name: 'Preta · G', priceCents: 4990, currency: 'BRL', createdAt: now() },
    ],
  };
  const second: ProductDetail = { id: 'demo-mug', name: 'Caneca cerâmica', createdAt: now(), variants: [
    { id: 'demo-mug-one', productId: 'demo-mug', sku: 'CAN-BR-01', name: 'Branca · 350 ml', priceCents: 3490, currency: 'BRL', createdAt: now() },
  ] };
  catalog.set('demo-store', [initial, second]);
  for (const [id, quantity] of [['demo-shirt-m', 24], ['demo-shirt-g', 8], ['demo-mug-one', 16]] as const) {
    balances.set(id, quantity);
    history.set(id, [{ id: uuid(), variantId: id, eventId: uuid(), actorUserId: 'demo-user', direction: 'in', quantity, balanceAfter: quantity, createdAt: now() }]);
  }
  const copy = <T,>(data: T): T => structuredClone(data);

  return {
    async organizations() { return copy(organizations); },
    async createOrganization(value) {
      const result: Organization = { id: uuid(), name: name(value, 120), role: 'owner', createdAt: now() };
      organizations.unshift(result); return copy(result);
    },
    async products(org) { return copy(list(org).slice(0, 100).map(({ variants: _variants, ...product }) => product)); },
    async product(org, id) { return copy(find(org, id)); },
    async createProduct(org, value, input) {
      const id = uuid();
      const product = { id, name: name(value, 160), createdAt: now(), variants: [variant(org, id, input)] };
      list(org).unshift(product); return copy(product);
    },
    async addVariant(org, productId, input) {
      const product = find(org, productId);
      const result = variant(org, productId, input);
      product.variants.push(result); return copy(result);
    },
    async updatePrice(org, productId, variantId, value) {
      const item = find(org, productId).variants.find((v) => v.id === variantId);
      if (!item) throw new Error('Variante não encontrada.');
      item.priceCents = price(value); return copy(item);
    },
    async balance(org, variantId) {
      findVariant(org, variantId);
      return { variantId, quantity: balances.get(variantId) ?? 0 };
    },
    async movements(org, variantId) { findVariant(org, variantId); return copy((history.get(variantId) ?? []).slice(0, 100)); },
    async move(org, variantId, input: MovementInput) {
      findVariant(org, variantId);
      if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 2147483647 || !['in', 'out'].includes(input.direction)) throw new Error('Movimentação inválida.');
      const items = history.get(variantId) ?? [];
      const previous = items.find((item) => item.eventId === input.eventId);
      if (previous) {
        if (previous.quantity !== input.quantity || previous.direction !== input.direction) throw new Error('Evento já utilizado.');
        return copy(previous);
      }
      const next = (balances.get(variantId) ?? 0) + (input.direction === 'in' ? input.quantity : -input.quantity);
      if (next < 0) throw new Error('Estoque insuficiente.');
      if (next > 2147483647) throw new Error('Capacidade de estoque excedida.');
      const result: Movement = { id: uuid(), variantId, ...input, actorUserId: 'demo-user', balanceAfter: next, createdAt: now() };
      balances.set(variantId, next); history.set(variantId, [result, ...items]); return copy(result);
    },
  };
}
