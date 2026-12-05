import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { Diagram } from '../schemas/diagram';
import { DiagramEditor } from '../schemas/diagram-editor';
import { DiagramPreview } from '../schemas/diagram-preview';
import { DataModel, LogicalLayout } from './data-model';
import { logicalDiagram, logicalLayout } from './logical-diagram';
import { LogicalModel, relationsOf } from './logical-model';
import { ProjectModelService } from './project-model.service';
import { Project, ProjectService } from './project.service';
import { RelationList } from './relation-list';

// Délai sans modification avant l'enregistrement de la disposition.
const SAVE_DELAY = 800;

type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'failed';

const STATUS: Record<SaveState, string> = {
  idle: '',
  pending: 'Modifications en attente…',
  saving: 'Enregistrement…',
  saved: 'Enregistré',
  failed: 'Enregistrement impossible',
};

// MLD d'un projet : son diagramme relationnel et sa notation textuelle. Il découle du MCD :
// pour le changer, on change le MCD. Seule la disposition du diagramme s'arrange ici.
@Component({
  selector: 'app-mld-page',
  imports: [DiagramEditor, DiagramPreview, Icon, RelationList, RouterLink],
  templateUrl: './mld-page.html',
  styleUrl: './mld-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MldPage {
  // Paramètre de la route /modelisation/:projectId/mld.
  readonly projectId = input.required<string>();

  private readonly projectService = inject(ProjectService);
  private readonly modelService = inject(ProjectModelService);
  private readonly title = inject(Title);

  protected readonly project = signal<Project | null>(null);
  private readonly logical = signal<LogicalModel>({ tables: [] });
  // Modèle du projet : il porte les types des données et la disposition du diagramme.
  private readonly model = signal<DataModel | null>(null);
  private revision = 0;
  protected readonly relations = computed(() => relationsOf(this.logical()));
  protected readonly diagram = computed(() =>
    logicalDiagram(this.logical(), this.model()?.logical, this.model()?.data ?? []),
  );
  protected readonly isLoading = signal(true);
  protected readonly errors = signal<string[]>([]);

  // Diagramme ouvert dans l'éditeur, tel qu'il était à l'ouverture.
  protected readonly edited = signal<Diagram | null>(null);
  private readonly saveState = signal<SaveState>('idle');
  // Un refus se lit dans l'en-tête de l'éditeur : la page est cachée derrière lui.
  protected readonly status = computed(() =>
    this.saveState() === 'failed' && this.errors().length > 0
      ? `${STATUS.failed} : ${this.errors().join(' ')}`
      : STATUS[this.saveState()],
  );
  // Dernière disposition qui reste à enregistrer.
  private unsaved: LogicalLayout | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => this.load(Number(this.projectId())));
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected open(): void {
    this.errors.set([]);
    this.saveState.set('idle');
    this.edited.set(this.diagram());
  }

  // Chaque déplacement repousse l'enregistrement : il part quand le dessin se pose.
  protected onChanged(diagram: Diagram): void {
    this.unsaved = logicalLayout(diagram);
    if (this.saveState() !== 'saving') {
      this.saveState.set('pending');
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY);
  }

  // À la fermeture, ce qui reste à enregistrer part tout de suite.
  protected onClosed(diagram: Diagram): void {
    this.unsaved = logicalLayout(diagram);
    clearTimeout(this.timer);
    this.edited.set(null);
    this.flush();
  }

  private flush(): void {
    const layout = this.unsaved;
    if (!layout || this.saveState() === 'saving') {
      return;
    }
    this.unsaved = null;
    // Ouvrir puis fermer sans rien déplacer n'enregistre rien.
    if (JSON.stringify(layout) === JSON.stringify(logicalLayout(this.diagram()))) {
      this.saveState.set('saved');
      return;
    }
    this.saveState.set('saving');
    this.errors.set([]);
    this.modelService
      .edit(Number(this.projectId()), this.revision, [{ op: 'set_logical_layout', layout }])
      .subscribe({
        next: ({ model, revision }) => {
          this.model.set(model);
          this.revision = revision;
          this.saveState.set('saved');
          this.flush();
        },
        error: (error: ApiError) => {
          this.errors.set(error.messages);
          // La disposition refusée reste à enregistrer : un déplacement suivant la renverra.
          this.unsaved ??= layout;
          this.saveState.set('failed');
        },
      });
  }

  private load(projectId: number): void {
    this.projectService.get(projectId).subscribe({
      next: (project) => {
        this.project.set(project);
        this.title.setTitle(`MLD – ${project.name}`);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
    // Le diagramme a besoin des deux : les tables, puis leurs types et leur disposition.
    forkJoin({
      state: this.modelService.get(projectId),
      logical: this.modelService.getLogical(projectId),
    }).subscribe({
      next: ({ state, logical }) => {
        this.model.set(state.model);
        this.revision = state.revision;
        this.logical.set(logical);
        this.isLoading.set(false);
      },
      error: (error: ApiError) => {
        this.errors.set(error.messages);
        this.isLoading.set(false);
      },
    });
  }
}
