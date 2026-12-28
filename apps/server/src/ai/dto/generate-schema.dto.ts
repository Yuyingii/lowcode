import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class GenerateSchemaDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  prompt: string;
}
