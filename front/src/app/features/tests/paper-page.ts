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
import { firstValueFrom } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { ContentNode } from '../cours/content/content-node';
import { ChangedQuiz, CourseContent, SubjectState } from '../cours/content/course-content';
import { OpenedExercise } from '../cours/exercise/exercise';
import { isQuizAnswers } from '../cours/exercise/exercise-attempts.service';
import { AssessmentScale } from './assessment-scale';
import { AssessmentService, Paper, PaperPart } from './assessment.service';
import { ClaudeNote } from './claude-note';
import { isAnswered } from './is-answered';
import { PaperAnswerDialog } from './paper-answer-dialog';
import { gradeLabel, scoreLabel } from './points-label';

type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

// Copie d'un test. En cours, on y répond : tout s'enregistre au fil de la saisie, et « Rendre
// ma copie » la fige. Rendue, elle montre son résultat, les bonnes réponses et les corrigés.
@Component({
  selector: 'app-paper-page',
  imports: [AssessmentScale, ClaudeNote, CourseContent, DatePipe, PaperAnswerDialog, RouterLink],
  templateUrl: './paper-page.html',
  styleUrl: './paper-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaperPage {
  // Paramètres de la route /ue/:code/tests/:id/copies/:paperId.
  readonly code = input.required<string>();
  readonly id = input.required<string>();
  readonly paperId = input.required<string>();

  private readonly assessments = inject(AssessmentService);
  private readonly dialog = inject(DialogService);
  private readonly title = inject(Title);

  // Copie telle que lue : les réponses données depuis sont dans « answers ».
  protected readonly paper = signal<Paper | null>(null);
  protected readonly errors = signal<string[]>([]);
  protected readonly saveState = signal<SaveState>('idle');
  protected readonly isSubmitting = signal(false);
  // Exercice ouvert dans sa fenêtre.
  protected readonly exercise = signal<OpenedExercise | null>(null);
  private readonly answers = signal<Record<string, PaperPart['answer']>>({});

  // Cases à remettre en place à l'affichage : elles ne suivent pas la saisie, qui vit dans
  // les cases elles-mêmes.
  protected readonly quizDrafts = computed(() =>
    Object.fromEntries(
      (this.paper()?.parts ?? []).flatMap(({ key, answer }) =>
        isQuizAnswers(answer) ? [[key, answer.checked]] : [],
      ),
    ),
  );
  protected readonly answeredKeys = computed(() =>
    Object.entries(this.answers())
      .filter(([, answer]) => isAnswered(answer))
      .map(([key]) => key),
  );
  protected readonly subject = computed((): SubjectState => ({
    isSubmitted: this.paper()?.submittedAt !== null,
    answered: this.answeredKeys(),
  }));
  protected readonly gradeLabel = gradeLabel;
  protected readonly saveLabels: Record<SaveState, string> = {
    idle: '',
    saving: 'Enregistrement…',
    saved: 'Réponses enregistrées',
    failed: 'Réponses non enregistrées',
  };

  // Cases cochées qui restent à enregistrer, par clé de QCM.
  private readonly unsaved = new Map<string, boolean[][]>();
  private saving: Promise<void> | null = null;

  constructor() {
    effect(() => this.load(Number(this.paperId())));
  }

  protected answerOf(key: string): ContentNode | null {
    const answer = this.answers()[key] ?? null;
    return isQuizAnswers(answer) ? null : answer;
  }

  protected correctionOf(key: string): ContentNode | null {
    return this.partOf(key)?.correction ?? null;
  }

  // Points obtenus à un exercice ; vide tant qu'il n'est pas corrigé.
  protected scoreOf(key: string): string {
    const part = this.partOf(key);
    return part && part.score !== null ? scoreLabel(part.score, part.points) : '';
  }

  protected keepQuiz({ key, checked }: ChangedQuiz): void {
    this.setAnswer(key, { checked });
    this.unsaved.set(key, checked);
    void this.saveQuizzes();
  }

  protected setAnswer(key: string, answer: PaperPart['answer']): void {
    this.answers.update((answers) => ({ ...answers, [key]: answer }));
  }

  // Enregistre les cases en attente, un QCM après l'autre : la dernière case cochée est
  // toujours la dernière enregistrée.
  protected saveQuizzes(): Promise<void> {
    this.saving ??= this.saveUnsaved().finally(() => (this.saving = null));
    return this.saving;
  }

  // Rend la copie, après confirmation : les réponses se figent et les QCM sont notés.
  protected async submit(paper: Paper): Promise<void> {
    const missing = paper.parts.length - this.answeredKeys().length;
    const confirmed = await this.dialog.confirm({
      title: 'Rendre ma copie',
      message: [
        ...(missing > 0
          ? [`${missing} ${missing > 1 ? 'parties sont' : 'partie est'} sans réponse.`]
          : []),
        'Vos réponses seront figées, les QCM notés et les corrigés affichés.',
      ].join(' '),
      confirmLabel: 'Rendre ma copie',
      isDestructive: false,
    });
    if (!confirmed) {
      return;
    }
    this.isSubmitting.set(true);
    this.errors.set([]);
    await this.saveQuizzes();
    if (this.unsaved.size > 0) {
      this.errors.set([
        'Vos dernières réponses n’ont pas pu être enregistrées : la copie n’est pas rendue. Réessayez.',
      ]);
    } else {
      await this.send(paper.id);
    }
    this.isSubmitting.set(false);
  }

  private async send(paperId: number): Promise<void> {
    try {
      this.show(await firstValueFrom(this.assessments.submit(paperId)));
      window.scrollTo({ top: 0 });
    } catch (error) {
      this.errors.set((error as ApiError).messages);
    }
  }

  private async saveUnsaved(): Promise<void> {
    for (let [next] = this.unsaved; next; [next] = this.unsaved) {
      const [key, checked] = next;
      this.saveState.set('saving');
      try {
        await firstValueFrom(this.assessments.saveAnswer(Number(this.paperId()), key, { checked }));
      } catch {
        this.saveState.set('failed');
        return;
      }
      // Une case cochée pendant l'envoi attend son tour.
      if (this.unsaved.get(key) === checked) {
        this.unsaved.delete(key);
      }
      this.saveState.set('saved');
    }
  }

  private partOf(key: string): PaperPart | undefined {
    return this.paper()?.parts.find((part) => part.key === key);
  }

  private load(id: number): void {
    this.assessments.paper(id).subscribe({
      next: (paper) => {
        this.show(paper);
        this.title.setTitle(`${paper.assessment.title} – ${paper.assessment.ue.code}`);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  private show(paper: Paper): void {
    this.paper.set(paper);
    this.answers.set(Object.fromEntries(paper.parts.map(({ key, answer }) => [key, answer])));
  }
}
