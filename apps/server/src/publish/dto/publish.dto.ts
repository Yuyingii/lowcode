import { IsInt, IsNotEmpty, IsString, Min } from 'class-validator';

export class PublishPageDto {
  @IsString()
  @IsNotEmpty()
  id: string;
}

export class RollbackPageDto {
  @IsString()
  @IsNotEmpty()
  id: string;

  @IsInt()
  @Min(1)
  version: number;
}

export class PublishTaskIdDto {
  @IsString()
  @IsNotEmpty()
  id: string;
}
