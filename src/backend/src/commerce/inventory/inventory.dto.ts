import { IsIn, IsInt, IsUUID, Max, Min } from 'class-validator';

export class CreateMovementDto {
  @IsUUID()
  eventId: string;

  @IsIn(['in', 'out'])
  direction: 'in' | 'out';

  @IsInt()
  @Min(1)
  @Max(2147483647)
  quantity: number;
}
