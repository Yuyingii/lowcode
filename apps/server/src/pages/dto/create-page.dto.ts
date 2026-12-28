import { IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';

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

export class PageIdDto {
  @IsString()
  @IsNotEmpty()
  id: string;
}

export class UpdatePageRpcDto extends UpdatePageDto {
  @IsString()
  @IsNotEmpty()
  id: string;
}
