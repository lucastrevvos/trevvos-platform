import {
  IsBoolean,
  IsString,
  IsNotEmpty,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class DataSharingDto {
  @IsBoolean()
  authorized!: boolean;

  @ValidateIf(
    (dto: DataSharingDto) =>
      dto.authorized === true || dto.disclosureVersion !== undefined,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  disclosureVersion?: string;
}
