import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { CourseContent } from '../cours/content/course-content';
import { ProjectNote, ProjectNoteService } from './project-note.service';

@Component({
  selector: 'app-note-read-page',
  imports: [CourseContent, Icon, RouterLink],
  templateUrl: './note-read-page.html',
  styleUrl: './note-read-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteReadPage {
  // Paramètre de la route /modelisation/:projectId/documents/:noteId.
  readonly noteId = input.required<string>();

  private readonly noteService = inject(ProjectNoteService);
  private readonly dialog = inject(DialogService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);

  protected readonly note = signal<ProjectNote | null>(null);
  protected readonly errors = signal<string[]>([]);

  constructor() {
    effect(() => this.load(Number(this.noteId())));
  }

  protected async remove(note: ProjectNote): Promise<void> {
    const confirmed = await this.dialog.confirmDeletion(
      'Supprimer le document',
      `Le document « ${note.title} » sera supprimé définitivement.`,
    );
    if (!confirmed) {
      return;
    }
    this.noteService.remove(note.id).subscribe({
      next: () => void this.router.navigate(['/modelisation', note.project.id]),
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  private load(id: number): void {
    this.note.set(null);
    this.noteService.get(id).subscribe({
      next: (note) => {
        this.note.set(note);
        this.title.setTitle(note.title);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }
}
