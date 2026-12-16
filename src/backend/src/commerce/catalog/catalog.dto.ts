import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsInt,
  IsObject,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

function trim(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export function normalizeSku(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  // Reject non-ASCII input before case conversion (e.g. ß -> SS).
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(trimmed)
    ? trimmed.toUpperCase()
    : value;
}

export class VariantDto {
  @Transform(({ value }: { value: unknown }) => normalizeSku(value))
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9._-]{0,63}$/)
  sku: string;

  @Transform(({ value }: { value: unknown }) => trim(value))
  @IsString()
  @Length(1, 120)
  name: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  priceCents: number;
}

export class CreateProductDto {
  @Transform(({ value }: { value: unknown }) => trim(value))
  @IsString()
  @Length(1, 160)
  name: string;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => VariantDto)
  variant: VariantDto;
}

export class UpdatePriceDto {
  @IsInt()
  @Min(0)
  @Max(2147483647)
  priceCents: number;
}
