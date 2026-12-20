import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { ContentNode } from '../cours/content/content-node';
import { CourseContent } from '../cours/content/course-content';
import { ContentEditor } from '../cours/editor/content-editor';
import { OpenedExercise } from '../cours/exercise/exercise';
import { AssessmentService } from './assessment.service';
import { ExamCountdown } from './exam-countdown';

const EMPTY_ANSWER: ContentNode = { type: 'doc', content: [{ type: 'paragraph' }] };
// Délai sans frappe après lequel la réponse part à l'enregistrement.
const SAVE_DELAY_MS = 1200;

type SaveState = 'idle' | 'pending' | 'saved' | 'failed';

const SAVE_LABELS: Record<SaveState, string> = {
  idle: '',
  pending: 'Enregistrement…',
  saved: 'Réponse enregistrée',
  failed: 'Réponse non enregistrée',
};

// Fenêtre où l'on répond à un exercice d'un test : l'énoncé à gauche, la réponse à droite,
// enregistrée au fil de la saisie. Une fois la copie rendue, la réponse s'y relit à côté du
// corrigé.
@Component({
  selector: 'app-paper-answer-dialog',
  imports: [ContentEditor, CourseContent, ExamCountdown, Icon],
  templateUrl: './paper-answer-dialog.html',
  // La même fenêtre que pour un exercice d'un cours.
  styleUrl: '../cours/exercise/exercise-workspace.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaperAnswerDialog {
  readonly assessmentId = input.required<number>();
  readonly paperId = input.required<number>();
  readonly exercise = input.required<OpenedExercise>();
  readonly answer = input.required<ContentNode | null>();
  readonly isSubmitted = input.required<boolean>();
  // Réponse annotée par Claude et points obtenus, une fois la copie corrigée.
  readonly correction = input<ContentNode | null>(null);
  readonly score = input('');
  // Échéance d'un examen en cours, rappelée ici : la fenêtre cache celle de la page.
  readonly endsAt = input<number | null>(null);

  // Émis à chaque réponse enregistrée.
  readonly answered = output<ContentNode>();
  readonly closed = output();

  private readonly assessments = inject(AssessmentService);
  private readonly dialogService = inject(DialogService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly editor = viewChild(ContentEditor);

  // Réponse à l'ouverture : l'éditeur garde ensuite la main, il n'est pas rechargé.
  protected readonly initialAnswer = computed(() => untracked(this.answer) ?? EMPTY_ANSWER);
  protected readonly saveState = signal<SaveState>('idle');
  protected readonly saveLabel = computed(() => SAVE_LABELS[this.saveState()]);
  protected readonly message = signal('');
  // Volet de gauche d'une copie rendue : le corrigé, ou l'énoncé.
  protected readonly isSolutionShown = signal(true);
  protected readonly shown = computed(() =>
    this.isSubmitted() && this.isSolutionShown()
      ? this.exercise().solution
      : this.exercise().statement,
  );

  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
    inject(DestroyRef).onDestroy(() => this.cancelTimer());
  }

  protected markDirty(): void {
    this.message.set('');
    this.saveState.set('pending');
    this.cancelTimer();
    this.saveTimer = setTimeout(() => void this.save(), SAVE_DELAY_MS);
  }

  // Envoie une image collée, déposée ou choisie, et l'insère à l'endroit du curseur.
  protected addImage(file: File): void {
    this.message.set('');
    this.assessments.uploadImage(this.assessmentId(), file).subscribe({
      next: (image) => this.editor()?.insertFigure(image.src, image.altText),
      error: (error: ApiError) => {
        this.message.set(error.messages.join(' '));
        this.editor()?.imageFailed();
      },
    });
  }

  // Ce qui reste à enregistrer part avant la fermeture. Si l'envoi échoue, la fenêtre ne se
  // ferme qu'avec l'accord de l'utilisateur.
  protected async close(event?: Event): Promise<void> {
    event?.preventDefault();
    await this.flush();
    if (this.saveState() !== 'failed' || (await this.acceptsLoss())) {
      this.closed.emit();
    }
  }

  // Enregistre sans attendre ce qui reste à l'être.
  async flush(): Promise<void> {
    if (this.saveState() === 'pending' || this.saveState() === 'failed') {
      this.cancelTimer();
      await this.save();
    }
  }

  private acceptsLoss(): Promise<boolean> {
    return this.dialogService.confirm({
      title: 'Fermer sans enregistrer',
      message:
        'La réponse n’a pas pu être enregistrée : vos dernières modifications seront perdues.',
      confirmLabel: 'Fermer quand même',
      cancelLabel: 'Continuer la réponse',
      isDestructive: true,
    });
  }

  private async save(): Promise<void> {
    this.saveTimer = null;
    const answer = this.editor()?.getContent();
    if (!answer) {
      return;
    }
    try {
      await firstValueFrom(
        this.assessments.saveAnswer(this.paperId(), this.exercise().key, { answer }),
      );
      this.answered.emit(answer);
      // Une frappe pendant l'envoi a relancé l'attente : elle garde la main.
      if (this.saveTimer === null) {
        this.saveState.set('saved');
      }
    } catch {
      this.saveState.set('failed');
    }
  }

  private cancelTimer(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }
}
