import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from "class-validator";
const optional = (_: unknown, value: unknown) => value !== undefined;
export class CreateListDto {
  @IsString() @MinLength(1) @MaxLength(500) title!: string;
}
export class CreateItemDto {
  @IsString() @MinLength(1) @MaxLength(2000) text!: string;
  @ValidateIf(optional) @IsInt() @Min(0) @Max(2147483646) position?: number;
}
export class UpdateItemDto {
  @ValidateIf(optional)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text?: string;
  @ValidateIf(optional) @IsBoolean() isDone?: boolean;
  @ValidateIf(optional) @IsInt() @Min(0) @Max(2147483646) position?: number;
  @ValidateIf(optional) @IsInt() @Min(1) version?: number;
}
export class CreateInviteDto {
  @ValidateIf(optional) @IsIn(["EDITOR", "VIEWER"]) role?: "EDITOR" | "VIEWER";
  @ValidateIf(optional) @IsInt() @Min(1) @Max(365) expiresInDays?: number;
  @ValidateIf(optional) @IsInt() @Min(1) @Max(1000) maxUses?: number;
}
export class SuggestItemsDto {
  @IsString() @MinLength(1) @MaxLength(120) title!: string;
  @IsIn(["task", "shopping", "routine"]) type!: string;
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  existingItems!: string[];
  @IsString() @MaxLength(20) locale!: string;
}

export class DeleteFlowAccountDto {
  @IsIn(["DELETE_FLOW_ACCOUNT"]) confirmation!: "DELETE_FLOW_ACCOUNT";
}
