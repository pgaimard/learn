import { ArrayMaxSize, IsArray, IsInt } from 'class-validator';

export class ReorderProjectNotesDto {
  @IsArray({ message: 'L’ordre doit être une liste de numéros de documents.' })
  @ArrayMaxSize(1000, { message: 'L’ordre contient trop de documents.' })
  @IsInt({
    each: true,
    message: 'L’ordre doit être une liste de numéros de documents.',
  })
  ids!: number[];
}
