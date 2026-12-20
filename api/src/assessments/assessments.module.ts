import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ImageStorageModule } from '../courses/images/image-storage.module.js';
import { UeModule } from '../ue/ue.module.js';
import { Assessment } from './assessment.entity.js';
import { AssessmentsController } from './assessments.controller.js';
import { AssessmentsService } from './assessments.service.js';
import { AssessmentImage } from './images/assessment-image.entity.js';
import { AssessmentImagesController } from './images/assessment-images.controller.js';
import { AssessmentImagesService } from './images/assessment-images.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Assessment, AssessmentImage]),
    ImageStorageModule,
    UeModule,
  ],
  controllers: [AssessmentsController, AssessmentImagesController],
  providers: [AssessmentsService, AssessmentImagesService],
  exports: [AssessmentsService, AssessmentImagesService],
})
export class AssessmentsModule {}
