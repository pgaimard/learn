import { IsInt, IsObject, IsOptional } from 'class-validator';
import { CreateProjectDiagramDto } from './create-project-diagram.dto.js';

export class UpdateProjectDiagramDto extends CreateProjectDiagramDto {
  @IsOptional()
  declare name: string;

  // Le format du schéma est vérifié par la liste blanche du service.
  @IsOptional()
  @IsObject({ message: 'Le schéma doit être un objet.' })
  diagram?: Record<string, unknown>;

  // Révision lue avant la modification : l'enregistrement est refusé si elle a changé.
  @IsOptional()
  @IsInt({ message: 'La révision doit être un nombre entier.' })
  revision?: number;
}
