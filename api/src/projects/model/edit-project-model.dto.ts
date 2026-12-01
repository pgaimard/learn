import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsObject,
} from 'class-validator';

export class EditProjectModelDto {
  // Révision lue avant la modification : l'écriture est refusée si elle a changé.
  @IsInt({ message: 'La révision doit être un nombre entier.' })
  revision!: number;

  // La forme et les valeurs de chaque opération sont vérifiées par le service.
  @IsArray({ message: 'Les opérations doivent former une liste.' })
  @ArrayMinSize(1, { message: 'Donnez au moins une opération.' })
  @ArrayMaxSize(200, {
    message: 'Trop d’opérations en une fois (200 au plus).',
  })
  @IsObject({ each: true, message: 'Chaque opération doit être un objet.' })
  operations!: Record<string, unknown>[];
}
