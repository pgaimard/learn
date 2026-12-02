import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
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
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { createOrderSaver } from '../../core/sortable/order-saver';
import { moveItem, SortChange, SortKeys } from '../../core/sortable/sortable';
import { Icon } from '../../core/ui/icon';
import { FileBrowser } from '../fichiers/file-browser';
import { ProjectDiagrams } from './project-diagrams';
import { ProjectNoteService, ProjectNoteSummary } from './project-note.service';
import { Project, ProjectService } from './project.service';

// Page d'un projet : ses rubriques, l'une sous l'autre.
@Component({
  selector: 'app-project-page',
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    DatePipe,
    FileBrowser,
    Icon,
    ProjectDiagrams,
    RouterLink,
    SortKeys,
  ],
  templateUrl: './project-page.html',
  styleUrl: './project-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectPage {
  // Paramètre de la route /modelisation/:projectId.
  readonly projectId = input.required<string>();
  // Paramètre de requête ?dossier=12 : dossier affiché dans les pièces jointes.
  readonly dossier = input<string>();

  private readonly projectService = inject(ProjectService);
  private readonly noteService = inject(ProjectNoteService);
  private readonly dialog = inject(DialogService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);

  protected readonly project = signal<Project | null>(null);
  protected readonly notes = signal<ProjectNoteSummary[]>([]);
  protected readonly errors = signal<string[]>([]);
  protected readonly folderId = computed(() => {
    const id = Number(this.dossier());
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  private readonly saveOrder = createOrderSaver<number[]>(
    (ids) => this.noteService.reorder(Number(this.projectId()), ids),
    () => this.errors.set([]),
    (error) => this.loadNotes(error.messages),
  );

  constructor() {
    effect(() => this.load(Number(this.projectId())));
  }

  // Une note se crée par son titre, puis s'ouvre aussitôt en rédaction.
  protected async addNote(): Promise<void> {
    const title = await this.dialog.prompt({
      title: 'Nouveau document',
      label: 'Titre',
      initialValue: '',
    });
    if (!title?.trim()) {
      return;
    }
    this.noteService.create(Number(this.projectId()), title.trim()).subscribe({
      next: (note) =>
        void this.router.navigate([
          '/modelisation',
          note.project.id,
          'documents',
          note.id,
          'edition',
        ]),
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  // L'ordre change tout de suite à l'écran, puis il est enregistré ; en cas de refus,
  // la liste est rechargée telle qu'elle est en base.
  protected reorder(change: SortChange): void {
    const ordered = moveItem(this.notes(), change);
    if (ordered.every((note, index) => note === this.notes()[index])) {
      return;
    }
    this.notes.set(ordered);
    this.saveOrder(ordered.map((note) => note.id));
  }

  protected async remove(note: ProjectNoteSummary): Promise<void> {
    const confirmed = await this.dialog.confirmDeletion(
      'Supprimer le document',
      `Le document « ${note.title} » sera supprimé définitivement.`,
    );
    if (!confirmed) {
      return;
    }
    this.noteService.remove(note.id).subscribe({
      next: () => this.loadNotes(),
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  private load(id: number): void {
    this.project.set(null);
    this.projectService.get(id).subscribe({
      next: (project) => {
        this.project.set(project);
        this.title.setTitle(project.name);
        this.loadNotes();
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  // messages : erreur à laisser affichée une fois la liste rechargée.
  private loadNotes(messages: string[] = []): void {
    this.noteService.list(Number(this.projectId())).subscribe({
      next: (notes) => {
        this.notes.set(notes);
        this.errors.set(messages);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }
}
