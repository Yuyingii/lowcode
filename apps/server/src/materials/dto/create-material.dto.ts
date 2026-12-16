import { Type } from 'class-transformer';
import {
  IsArray,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class MaterialPropDto {
  @IsString()
  name: string;

  @IsString()
  type: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  default?: unknown;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];
}

export class MaterialMetaDto {
  @IsOptional()
  @IsString()
  description?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MaterialPropDto)
  props: MaterialPropDto[];
}

export class CreateMaterialDto {
  @IsString()
  code: string;

  @IsString()
  name: string;

  @IsString()
  version: string;

  @ValidateNested()
  @Type(() => MaterialMetaDto)
  meta: MaterialMetaDto;
}
