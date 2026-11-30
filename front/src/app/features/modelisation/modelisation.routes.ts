import { Routes } from '@angular/router';
import { unsavedChangesGuard } from '../cours/unsaved-changes.guard';
import { NoteEditPage } from './note-edit-page';
import { NoteReadPage } from './note-read-page';
import { ProjectListPage } from './project-list-page';
import { ProjectPage } from './project-page';

export const modelisationRoutes: Routes = [
  { path: '', pathMatch: 'full', component: ProjectListPage },
  { path: ':projectId', component: ProjectPage },
  { path: ':projectId/documents/:noteId', component: NoteReadPage },
  {
    path: ':projectId/documents/:noteId/edition',
    component: NoteEditPage,
    canDeactivate: [unsavedChangesGuard],
  },
];
