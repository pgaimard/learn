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
import { ApiError } from '../../core/http/api-error';
import { LogicalModel, relationsOf } from './logical-model';
import { ProjectModelService } from './project-model.service';
import { Project, ProjectService } from './project.service';

// MLD d'un projet, en notation textuelle. Il découle du MCD : pour le changer, on change
// le MCD.
@Component({
  selector: 'app-mld-page',
  imports: [RouterLink],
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
  private readonly model = signal<LogicalModel>({ tables: [] });
  protected readonly relations = computed(() => relationsOf(this.model()));
  protected readonly isLoading = signal(true);
  protected readonly errors = signal<string[]>([]);

  constructor() {
    effect(() => this.load(Number(this.projectId())));
  }

  private load(projectId: number): void {
    this.projectService.get(projectId).subscribe({
      next: (project) => {
        this.project.set(project);
        this.title.setTitle(`MLD – ${project.name}`);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
    this.modelService.getLogical(projectId).subscribe({
      next: (model) => {
        this.model.set(model);
        this.isLoading.set(false);
      },
      error: (error: ApiError) => {
        this.errors.set(error.messages);
        this.isLoading.set(false);
      },
    });
  }
}
