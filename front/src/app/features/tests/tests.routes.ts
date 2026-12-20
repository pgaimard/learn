import { Routes } from '@angular/router';
import { AssessmentPage } from './assessment-page';
import { PaperPage } from './paper-page';

export const testsRoutes: Routes = [
  { path: ':id', component: AssessmentPage },
  { path: ':id/copies/:paperId', component: PaperPage },
];
