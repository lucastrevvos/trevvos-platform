export interface Product {
  id: string;
  name: string;
  createdAt: Date;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  name: string;
  priceCents: number;
  currency: 'BRL';
  createdAt: Date;
}

export interface ProductDetail extends Product {
  variants: ProductVariant[];
}

export interface VariantInput {
  sku: string;
  name: string;
  priceCents: number;
}
