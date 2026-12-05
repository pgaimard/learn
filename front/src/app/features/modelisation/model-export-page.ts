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
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { DataModel, describeType, isQualified, ownersOf } from './data-model';
import { viewDictionary } from './dictionary-view';
import { LogicalModel, relationsOf } from './logical-model';
import { ProjectModelService } from './project-model.service';
import { Project, ProjectService } from './project.service';
import { RelationList } from './relation-list';

const EMPTY_MODEL: DataModel = {
  version: 1,
  data: [],
  entities: [],
  associations: [],
  links: [],
  views: [],
};

// Dictionnaire de données et MLD d'un projet, mis en page pour l'impression : le navigateur
// en fait le PDF. Les diagrammes s'exportent, eux, depuis l'éditeur de schémas.
@Component({
  selector: 'app-model-export-page',
  imports: [DatePipe, Icon, RelationList, RouterLink],
  templateUrl: './model-export-page.html',
  styleUrl: './model-export-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelExportPage {
  // Paramètre de la route /modelisation/:projectId/export.
  readonly projectId = input.required<string>();

  private readonly projectService = inject(ProjectService);
  private readonly modelService = inject(ProjectModelService);
  private readonly title = inject(Title);

  protected readonly project = signal<Project | null>(null);
  private readonly model = signal<DataModel>(EMPTY_MODEL);
  private readonly logical = signal<LogicalModel>({ tables: [] });
  protected readonly isLoading = signal(true);
  protected readonly errors = signal<string[]>([]);
  protected readonly today = new Date();

  // Le dictionnaire, dans l'ordre des noms.
  protected readonly data = computed(() =>
    viewDictionary(this.model().data.filter(isQualified), {
      search: '',
      type: null,
      sort: 'name',
      descending: false,
    }),
  );
  protected readonly pending = computed(() =>
    this.model()
      .data.filter((item) => !isQualified(item))
      .map((item) => item.name)
      .sort((a, b) => a.localeCompare(b, 'fr')),
  );
  protected readonly owners = computed(() => ownersOf(this.model()));
  protected readonly relations = computed(() => relationsOf(this.logical()));
  protected readonly isEmpty = computed(
    () => this.model().data.length === 0 && this.relations().length === 0,
  );

  protected readonly describeType = describeType;

  constructor() {
    effect(() => this.load(Number(this.projectId())));
  }

  // Ouvre l'impression du navigateur, où l'on choisit « Enregistrer au format PDF ».
  protected print(): void {
    window.print();
  }

  private load(projectId: number): void {
    forkJoin({
      project: this.projectService.get(projectId),
      state: this.modelService.get(projectId),
      logical: this.modelService.getLogical(projectId),
    }).subscribe({
      next: ({ project, state, logical }) => {
        this.project.set(project);
        this.model.set(state.model);
        this.logical.set(logical);
        // Le titre de la page est le nom que le navigateur propose au fichier PDF.
        this.title.setTitle(`Dictionnaire et MLD – ${project.name}`);
        this.isLoading.set(false);
      },
      error: (error: ApiError) => {
        this.errors.set(error.messages);
        this.isLoading.set(false);
      },
    });
  }
}
