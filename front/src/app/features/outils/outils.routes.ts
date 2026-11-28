import { Routes } from '@angular/router';
import { unsavedChangesGuard } from '../cours/unsaved-changes.guard';
import { CommandEditPage } from './command-edit-page';
import { ToolEditPage } from './tool-edit-page';
import { ToolListPage } from './tool-list-page';
import { ToolReadPage } from './tool-read-page';

export const outilsRoutes: Routes = [
  { path: '', pathMatch: 'full', component: ToolListPage },
  { path: ':id', component: ToolReadPage },
  {
    path: ':id/versions',
    data: { kind: 'tool' },
    loadComponent: () =>
      import('../../core/versions/object-versions-page').then(
        (module) => module.ObjectVersionsPage,
      ),
  },
  {
    path: ':id/commandes/:commandId/versions',
    data: { kind: 'command' },
    loadComponent: () =>
      import('../../core/versions/object-versions-page').then(
        (module) => module.ObjectVersionsPage,
      ),
  },
  { path: ':id/edition', component: ToolEditPage, canDeactivate: [unsavedChangesGuard] },
  {
    path: ':id/commandes/nouvelle',
    component: CommandEditPage,
    canDeactivate: [unsavedChangesGuard],
  },
  {
    path: ':id/commandes/:commandId/edition',
    component: CommandEditPage,
    canDeactivate: [unsavedChangesGuard],
  },
];
