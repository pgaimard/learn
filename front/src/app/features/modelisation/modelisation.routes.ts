import { Routes } from '@angular/router';
import { ProjectListPage } from './project-list-page';

export const modelisationRoutes: Routes = [
  { path: '', pathMatch: 'full', component: ProjectListPage },
];
