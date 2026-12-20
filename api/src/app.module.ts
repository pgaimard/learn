import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AssessmentsModule } from './assessments/assessments.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HttpErrorFilter } from './common/http-error.filter.js';
import { CoursesModule } from './courses/courses.module.js';
import { validateEnvironment } from './config/environment.js';
import { DatabaseModule } from './database/database.module.js';
import { EventsModule } from './events/events.module.js';
import { FilesModule } from './files/files.module.js';
import { HealthModule } from './health/health.module.js';
import { McpModule } from './mcp/mcp.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { SearchModule } from './search/search.module.js';
import { ExercisesModule } from './exercises/exercises.module.js';
import { ExportsModule } from './exports/exports.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { TermsModule } from './terms/terms.module.js';
import { ToolsModule } from './tools/tools.module.js';
import { UeModule } from './ue/ue.module.js';
import { UpdatesModule } from './updates/updates.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../.env',
      validate: validateEnvironment,
    }),
    DatabaseModule,
    AuthModule,
    HealthModule,
    UsersModule,
    UeModule,
    CoursesModule,
    TermsModule,
    ToolsModule,
    ProjectsModule,
    SearchModule,
    FilesModule,
    TasksModule,
    ExercisesModule,
    AssessmentsModule,
    EventsModule,
    ExportsModule,
    UpdatesModule,
    McpModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
    { provide: APP_FILTER, useClass: HttpErrorFilter },
  ],
})
export class AppModule {}
