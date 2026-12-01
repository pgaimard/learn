import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { shortcut } from '../../core/ui/platform';
import { ContentEditor } from '../cours/editor/content-editor';
import { ProjectNote, ProjectNoteService } from './project-note.service';

@Component({
  selector: 'app-note-edit-page',
  imports: [ContentEditor, Icon, ReactiveFormsModule, RouterLink],
  templateUrl: './note-edit-page.html',
  styleUrl: './note-edit-page.css',
  host: {
    '(document:keydown.control.s)': 'saveFromKeyboard($event)',
    '(document:keydown.meta.s)': 'saveFromKeyboard($event)',
    '(window:beforeunload)': 'warnBeforeUnload($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteEditPage {
  // Paramètre de la route /modelisation/:projectId/documents/:noteId/edition.
  readonly noteId = input.required<string>();

  private readonly noteService = inject(ProjectNoteService);
  private readonly dialog = inject(DialogService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly editor = viewChild(ContentEditor);

  protected readonly note = signal<ProjectNote | null>(null);
  protected readonly errors = signal<string[]>([]);
  protected readonly saveKey = shortcut('S');
  protected readonly isSaving = signal(false);
  protected readonly isDirty = signal(false);

  protected readonly noteTitle = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)],
  });

  constructor() {
    effect(() => this.load(Number(this.noteId())));
  }

  // Appelé par la garde de sortie de la route.
  canLeave(): boolean | Promise<boolean> {
    return (
      !this.isDirty() ||
      this.dialog.confirm({
        title: 'Modifications non enregistrées',
        message: 'Quitter cette page fera perdre les modifications en cours.',
        confirmLabel: 'Quitter sans enregistrer',
        isDestructive: true,
      })
    );
  }

  protected markDirty(): void {
    this.isDirty.set(true);
  }

  protected isTitleInvalid(): boolean {
    return this.noteTitle.touched && this.noteTitle.invalid;
  }

  protected save(): void {
    // Rien à enregistrer : le bouton est grisé, le raccourci clavier ne fait rien non plus.
    if (!this.isDirty()) {
      return;
    }
    const note = this.note();
    const content = this.editor()?.getContent();
    if (!note || !content || this.isSaving() || this.noteTitle.invalid) {
      this.noteTitle.markAsTouched();
      return;
    }
    this.isSaving.set(true);
    this.errors.set([]);
    this.noteService.update(note.id, { title: this.noteTitle.value.trim(), content }).subscribe({
      next: (saved) => {
        this.isSaving.set(false);
        this.isDirty.set(false);
        this.title.setTitle(`Édition – ${saved.title}`);
      },
      error: (error: ApiError) => {
        this.isSaving.set(false);
        this.errors.set(error.messages);
      },
    });
  }

  // Envoie une image collée, déposée ou choisie, puis l'insère à l'endroit du curseur.
  protected addImage(file: File): void {
    this.errors.set([]);
    this.noteService.uploadImage(Number(this.noteId()), file).subscribe({
      next: (image) => this.editor()?.insertFigure(image.src, image.altText),
      error: (error: ApiError) => {
        this.errors.set(error.messages);
        this.editor()?.imageFailed();
      },
    });
  }

  protected async remove(): Promise<void> {
    const note = this.note();
    if (
      !note ||
      !(await this.dialog.confirmDeletion(
        'Supprimer le document',
        `Le document « ${note.title} » sera supprimé définitivement.`,
      ))
    ) {
      return;
    }
    this.noteService.remove(note.id).subscribe({
      next: () => {
        this.isDirty.set(false);
        void this.router.navigate(['/modelisation', note.project.id]);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  protected saveFromKeyboard(event: Event): void {
    event.preventDefault();
    this.save();
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.isDirty()) {
      event.preventDefault();
    }
  }

  private load(id: number): void {
    this.noteService.get(id).subscribe({
      next: (note) => {
        this.note.set(note);
        this.noteTitle.setValue(note.title);
        this.isDirty.set(false);
        this.title.setTitle(`Édition – ${note.title}`);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }
}
