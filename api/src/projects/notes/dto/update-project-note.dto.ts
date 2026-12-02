import { IsObject, IsOptional } from 'class-validator';
import { CreateProjectNoteDto } from './create-project-note.dto.js';

export class UpdateProjectNoteDto extends CreateProjectNoteDto {
  @IsOptional()
  declare title: string;

  // La structure fine du document est vérifiée par la liste blanche du service.
  @IsOptional()
  @IsObject({ message: 'Le contenu doit être un document de l’éditeur.' })
  content?: Record<string, unknown>;
}
