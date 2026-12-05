import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { VersionOrigin } from '../../features/cours/versions/course-version.service';
import { DialogService } from '../dialog/dialog.service';
import { ApiError } from '../http/api-error';
import { Icon } from '../ui/icon';
import { ObjectVersion, ObjectVersionService } from './object-version.service';
import { VersionKind, versionTarget } from './version-target';

const ORIGIN_LABELS: Record<VersionOrigin, string> = {
  ai: 'Avant une modification par l’IA',
  package: 'Avant le remplacement par un import',
  restore: 'Avant une restauration',
};

const DATE_TIME = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' });

// Versions précédentes d'un terme, d'un outil, d'une commande, d'un document de projet ou
// du modèle de données d'un projet, avec leur restauration.
@Component({
  selector: 'app-object-versions-page',
  imports: [DatePipe, Icon, RouterLink],
  templateUrl: './object-versions-page.html',
  // Même liste que les versions d'un cours.
  styleUrl: '../../features/cours/versions/course-versions-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ObjectVersionsPage {
  // Donnée de la route : l'objet dont on montre les versions.
  readonly kind = input.required<VersionKind>();
  // Paramètres de la route : /ue/:code/termes/:id/versions, /outils/:id/versions ou
  // /outils/:id/commandes/:commandId/versions, ou
  // /modelisation/:projectId/documents/:id/versions ou /modelisation/:id/modele/versions.
  readonly id = input.required<string>();
  readonly code = input<string>();
  readonly commandId = input<string>();
  readonly projectId = input<string>();

  private readonly versionService = inject(ObjectVersionService);
  private readonly dialog = inject(DialogService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);

  protected readonly target = computed(() =>
    versionTarget(this.kind(), {
      id: this.id(),
      code: this.code(),
      commandId: this.commandId(),
      projectId: this.projectId(),
    }),
  );
  // null tant que la liste n'est pas chargée.
  protected readonly versions = signal<ObjectVersion[] | null>(null);
  protected readonly errors = signal<string[]>([]);
  protected readonly isRestoring = signal(false);
  protected readonly originLabels = ORIGIN_LABELS;

  constructor() {
    effect(() => this.load(this.target().api, this.target().title));
  }

  protected async restore(version: ObjectVersion): Promise<void> {
    const target = this.target();
    if (this.isRestoring() || !(await this.confirm(version))) {
      return;
    }
    this.isRestoring.set(true);
    this.errors.set([]);
    this.versionService.restore(target.api, version.id).subscribe({
      next: () => void this.router.navigate(target.back, { queryParams: target.backParams }),
      error: (error: ApiError) => {
        this.isRestoring.set(false);
        this.errors.set(error.messages);
      },
    });
  }

  private confirm(version: ObjectVersion): Promise<boolean> {
    const date = DATE_TIME.format(new Date(version.createdAt));
    return this.dialog.confirm({
      title: 'Restaurer cette version',
      message: `${this.target().subject} reviendra à son état du ${date}. L’état actuel sera gardé comme version précédente : la restauration peut être annulée.`,
      confirmLabel: 'Restaurer',
      isDestructive: false,
    });
  }

  private load(api: string, title: string): void {
    this.title.setTitle(title);
    this.versions.set(null);
    this.versionService.list(api).subscribe({
      next: (versions) => this.versions.set(versions),
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }
}
