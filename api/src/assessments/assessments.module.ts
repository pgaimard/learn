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
import { PaperAnswer } from './papers/paper-answer.entity.js';
import { Paper } from './papers/paper.entity.js';
import { PapersController } from './papers/papers.controller.js';
import { PapersService } from './papers/papers.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Assessment, AssessmentImage, Paper, PaperAnswer]),
    ImageStorageModule,
    UeModule,
  ],
  controllers: [
    AssessmentsController,
    AssessmentImagesController,
    PapersController,
  ],
  providers: [AssessmentsService, AssessmentImagesService, PapersService],
  exports: [AssessmentsService, AssessmentImagesService, PapersService],
})
export class AssessmentsModule {}
