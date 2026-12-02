import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { Modal } from '../../core/ui/modal';
import { ProjectForm } from './project-form';
import { Project, ProjectInput, ProjectService } from './project.service';

@Component({
  selector: 'app-project-list-page',
  imports: [Icon, Modal, ProjectForm, RouterLink],
  templateUrl: './project-list-page.html',
  styleUrl: './project-list-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectListPage implements OnInit {
  private readonly projectService = inject(ProjectService);
  private readonly dialog = inject(DialogService);

  private readonly projects = signal<Project[]>([]);
  protected readonly current = computed(() =>
    this.projects().filter((project) => project.archivedAt === null),
  );
  protected readonly archived = computed(() =>
    this.projects().filter((project) => project.archivedAt !== null),
  );
  protected readonly isLoading = signal(true);
  protected readonly pageErrors = signal<string[]>([]);
  // Projet en cours de modification, « new » pour une création, null si aucun formulaire ouvert.
  protected readonly editing = signal<Project | 'new' | null>(null);
  protected readonly formErrors = signal<string[]>([]);
  protected readonly isSaving = signal(false);

  ngOnInit(): void {
    this.load();
  }

  protected open(target: Project | 'new'): void {
    this.formErrors.set([]);
    this.editing.set(target);
  }

  protected close(): void {
    this.editing.set(null);
  }

  protected save(input: ProjectInput): void {
    const target = this.editing();
    if (target === null || this.isSaving()) {
      return;
    }
    this.isSaving.set(true);
    const request =
      target === 'new'
        ? this.projectService.create(input)
        : this.projectService.update(target.id, input);
    request.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.close();
        this.load();
      },
      error: (error: ApiError) => {
        this.isSaving.set(false);
        this.formErrors.set(error.messages);
      },
    });
  }

  protected setArchived(project: Project, archived: boolean): void {
    this.projectService.setArchived(project.id, archived).subscribe({
      next: () => this.load(),
      error: (error: ApiError) => this.pageErrors.set(error.messages),
    });
  }

  protected async remove(project: Project): Promise<void> {
    const confirmed = await this.dialog.confirmDeletion(
      'Supprimer le projet',
      `Le projet « ${project.name} » et tout ce qu’il contient seront supprimés.`,
    );
    if (!confirmed) {
      return;
    }
    this.projectService.remove(project.id).subscribe({
      next: () => this.load(),
      error: (error: ApiError) => this.pageErrors.set(error.messages),
    });
  }

  private load(): void {
    this.projectService.list().subscribe({
      next: (projects) => {
        this.projects.set(projects);
        this.pageErrors.set([]);
        this.isLoading.set(false);
      },
      error: (error: ApiError) => {
        this.pageErrors.set(error.messages);
        this.isLoading.set(false);
      },
    });
  }
}
