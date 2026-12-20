import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssessmentsModule } from '../assessments/assessments.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CoursesModule } from '../courses/courses.module.js';
import { ExercisesModule } from '../exercises/exercises.module.js';
import { FilesModule } from '../files/files.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SearchModule } from '../search/search.module.js';
import { TermsModule } from '../terms/terms.module.js';
import { ToolsModule } from '../tools/tools.module.js';
import { UeModule } from '../ue/ue.module.js';
import { AiAccessToken } from './ai-access-token.entity.js';
import { AiAccessController } from './ai-access.controller.js';
import { AiAccessGuard } from './ai-access.guard.js';
import { AiAccessService } from './ai-access.service.js';
import { AnswerReaderService } from './answer-reader.service.js';
import { AnswerWriterService } from './answer-writer.service.js';
import { AssessmentReaderService } from './assessment-reader.service.js';
import { AssessmentWriterService } from './assessment-writer.service.js';
import { PaperReaderService } from './paper-reader.service.js';
import { PaperWriterService } from './paper-writer.service.js';
import { ReviewService } from './review.service.js';
import { CommandWriterService } from './command-writer.service.js';
import { CourseReaderService } from './course-reader.service.js';
import { CourseWriterService } from './course-writer.service.js';
import { ImageReaderService } from './image-reader.service.js';
import { McpToolsService } from './mcp-tools.service.js';
import { McpController } from './mcp.controller.js';
import { ProjectReaderService } from './project-reader.service.js';
import { ProjectWriterService } from './project-writer.service.js';
import { ReferenceReaderService } from './reference-reader.service.js';
import { TermWriterService } from './term-writer.service.js';
import { ToolWriterService } from './tool-writer.service.js';
import { UploadTicket } from './ticketed-upload/upload-ticket.entity.js';
import { UploadTicketGuard } from './ticketed-upload/upload-ticket.guard.js';
import { UploadTicketsService } from './ticketed-upload/upload-tickets.service.js';
import { UploadsController } from './ticketed-upload/uploads.controller.js';
import { UploadsService } from './ticketed-upload/uploads.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([AiAccessToken, UploadTicket]),
    AuthModule,
    UeModule,
    CoursesModule,
    ExercisesModule,
    AssessmentsModule,
    FilesModule,
    ProjectsModule,
    TermsModule,
    ToolsModule,
    SearchModule,
  ],
  controllers: [AiAccessController, McpController, UploadsController],
  providers: [
    AiAccessService,
    AiAccessGuard,
    AnswerReaderService,
    AnswerWriterService,
    AssessmentReaderService,
    AssessmentWriterService,
    PaperReaderService,
    PaperWriterService,
    ReviewService,
    CommandWriterService,
    CourseReaderService,
    CourseWriterService,
    ImageReaderService,
    McpToolsService,
    ProjectReaderService,
    ProjectWriterService,
    ReferenceReaderService,
    TermWriterService,
    ToolWriterService,
    UploadTicketGuard,
    UploadTicketsService,
    UploadsService,
  ],
})
export class McpModule {}
