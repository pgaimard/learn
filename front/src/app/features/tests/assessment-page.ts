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
import { AssessmentScale } from './assessment-scale';
import { Assessment, AssessmentService } from './assessment.service';
import { durationLabel } from './exam-clock';
import { gradeLabel } from './points-label';

// Test d'une UE : son barème, ses copies, et de quoi en commencer une. Le sujet ne se lit
// que dans une copie.
@Component({
  selector: 'app-assessment-page',
  imports: [AssessmentScale, DatePipe, RouterLink],
  templateUrl: './assessment-page.html',
  styleUrl: './assessment-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssessmentPage {
  // Paramètres de la route /ue/:code/tests/:id.
  readonly code = input.required<string>();
  readonly id = input.required<string>();

  private readonly assessments = inject(AssessmentService);
  private readonly dialog = inject(DialogService);
  private readonly title = inject(Title);
  private readonly router = inject(Router);

  protected readonly assessment = signal<Assessment | null>(null);
  protected readonly errors = signal<string[]>([]);
  protected readonly isStarting = signal(false);
  private readonly openPaper = computed(() =>
    this.assessment()?.papers.find((paper) => paper.submittedAt === null),
  );
  protected readonly startLabel = computed(() => {
    if (this.openPaper()) {
      return 'Reprendre ma copie';
    }
    const kind = this.assessment()?.durationMinutes ? 'l’examen' : 'le test';
    return `${this.assessment()?.papers.length ? 'Refaire' : 'Commencer'} ${kind}`;
  });
  protected readonly gradeLabel = gradeLabel;
  protected readonly durationLabel = durationLabel;

  constructor() {
    effect(() => this.load(Number(this.id())));
  }

  // Ouvre la copie en cours, ou une nouvelle. Le temps d'un examen part dès que sa copie est
  // commencée : elle l'est après confirmation seulement.
  protected async start({ id, durationMinutes }: Assessment): Promise<void> {
    const open = this.openPaper();
    if (open) {
      this.openCopy(id, open.id);
      return;
    }
    if (durationMinutes !== null && !(await this.acceptsExam(durationMinutes))) {
      return;
    }
    this.isStarting.set(true);
    this.assessments.start(id).subscribe({
      next: (paper) => this.openCopy(id, paper.id),
      error: (error: ApiError) => {
        this.errors.set(error.messages);
        this.isStarting.set(false);
      },
    });
  }

  private openCopy(id: number, paperId: number): void {
    void this.router.navigate(['/ue', this.code(), 'tests', id, 'copies', paperId]);
  }

  private acceptsExam(minutes: number): Promise<boolean> {
    return this.dialog.confirm({
      title: 'Commencer l’examen',
      message: `Vous avez ${durationLabel(minutes)}, à partir de maintenant. Le temps continue si vous fermez la page ; seul le bouton «\u00a0Pause\u00a0» l’arrête, et le sujet est alors masqué. À la fin du temps, votre copie est rendue automatiquement.`,
      confirmLabel: 'Commencer',
      isDestructive: false,
    });
  }

  private load(id: number): void {
    this.assessments.get(id).subscribe({
      next: (assessment) => {
        this.assessment.set(assessment);
        this.title.setTitle(`${assessment.title} – ${assessment.ue.code}`);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }
}
