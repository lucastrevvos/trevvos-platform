import { IsString, Matches } from 'class-validator';

export class WorkCityDto {
  @IsString()
  @Matches(/^\d{7}$/)
  workCityIbgeCode!: string;
}
