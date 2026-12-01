import { Module } from '@nestjs/common';
import { ImageStorageService } from './image-storage.service.js';

// Stockage des images sur disque, partagé par les cours, les termes et les documents de projet.
@Module({
  providers: [ImageStorageService],
  exports: [ImageStorageService],
})
export class ImageStorageModule {}
