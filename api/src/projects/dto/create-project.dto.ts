import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateProjectDto {
  @Transform(trim)
  @IsString({ message: 'Le nom doit être un texte.' })
  @IsNotEmpty({ message: 'Le nom est requis.' })
  @MaxLength(200, { message: 'Le nom ne doit pas dépasser 200 caractères.' })
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'La description doit être un texte.' })
  @MaxLength(2000, {
    message: 'La description ne doit pas dépasser 2000 caractères.',
  })
  description?: string;
}
