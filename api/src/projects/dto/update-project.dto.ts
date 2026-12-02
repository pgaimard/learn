import { IsBoolean, IsOptional } from 'class-validator';
import { CreateProjectDto } from './create-project.dto.js';

// Mêmes règles qu'à la création, tous les champs devenant facultatifs.
export class UpdateProjectDto extends CreateProjectDto {
  @IsOptional()
  declare name: string;

  @IsOptional()
  @IsBoolean({ message: 'L’archivage doit valoir vrai ou faux.' })
  archived?: boolean;
}
