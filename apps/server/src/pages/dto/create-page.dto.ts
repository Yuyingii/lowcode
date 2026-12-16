import { IsObject, IsOptional, IsString } from 'class-validator';

export class CreatePageDto {
  @IsString()
  name: string;

  @IsObject()
  schema: Record<string, unknown>;
}

export class UpdatePageDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsObject()
  schema?: Record<string, unknown>;
}
