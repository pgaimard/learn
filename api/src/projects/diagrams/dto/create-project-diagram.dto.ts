import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DIAGRAM_MODES, type DiagramMode } from '../../../diagrams/diagram.js';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class ProjectDiagramNameDto {
  @Transform(trim)
  @IsString({ message: 'Le nom doit être un texte.' })
  @IsNotEmpty({ message: 'Le nom est requis.' })
  @MaxLength(200, { message: 'Le nom ne doit pas dépasser 200 caractères.' })
  name!: string;
}

export class CreateProjectDiagramDto extends ProjectDiagramNameDto {
  // Mode du schéma créé ; absent : un schéma libre.
  @IsOptional()
  @IsIn(DIAGRAM_MODES, { message: 'Ce type de schéma n’existe pas.' })
  mode?: DiagramMode;
}
