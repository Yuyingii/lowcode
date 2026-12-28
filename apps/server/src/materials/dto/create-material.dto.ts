import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class MaterialPropDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  title?: string;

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

  /** 是否可作为容器接收子节点（编辑器拖拽/属性面板用） */
  @IsOptional()
  @IsBoolean()
  container?: boolean;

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

export class MaterialCodeDto {
  @IsString()
  @IsNotEmpty()
  code: string;
}
