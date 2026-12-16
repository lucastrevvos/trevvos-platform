import {
  IsIn,
  IsInt,
  IsISO8601,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

const platforms = ['UBER', '99', 'INDRIVE'] as const;
const sources = ['reported', 'estimated'] as const;
type MetricSource = (typeof sources)[number];
const utcMilliseconds = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export class OfferDto {
  @IsUUID('4')
  eventId!: string;

  @IsISO8601({ strict: true })
  @Matches(utcMilliseconds)
  authorizationAt!: string;

  @IsISO8601({ strict: true })
  @Matches(utcMilliseconds)
  observedAt!: string;

  @IsIn(platforms)
  platform!: (typeof platforms)[number];

  @IsString()
  @Matches(/^\d{7}$/)
  cityIbgeCode!: string;

  @IsIn(['detected', 'declared'])
  citySource!: 'detected' | 'declared';

  @IsInt()
  @Min(1)
  @Max(1000000)
  fareCents!: number;

  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(1000000)
  pickupDistanceM!: number | null;

  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(1000000)
  tripDistanceM!: number | null;

  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(86400)
  pickupDurationS!: number | null;

  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(86400)
  tripDurationS!: number | null;

  @ValidateIf((_, value) => value !== null)
  @IsIn(sources)
  pickupDistanceSource!: MetricSource | null;

  @ValidateIf((_, value) => value !== null)
  @IsIn(sources)
  tripDistanceSource!: MetricSource | null;

  @ValidateIf((_, value) => value !== null)
  @IsIn(sources)
  pickupDurationSource!: MetricSource | null;

  @ValidateIf((_, value) => value !== null)
  @IsIn(sources)
  tripDurationSource!: MetricSource | null;
}
