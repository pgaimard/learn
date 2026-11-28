import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { VERSION_FORMAT } from './update-status.js';

export class RequestUpdateDto {
  @IsString({ message: 'Le mot de passe doit être un texte.' })
  @IsNotEmpty({ message: 'Le mot de passe est requis.' })
  @MaxLength(200, { message: 'Le mot de passe est trop long.' })
  password!: string;

  @IsString({ message: 'La version doit être un texte.' })
  @Matches(VERSION_FORMAT, {
    message: 'La version est attendue au format v1.2.3.',
  })
  version!: string;
}
