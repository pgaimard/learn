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
import { ApiError } from '../../core/http/api-error';
import { AssessmentScale } from './assessment-scale';
import { Assessment, AssessmentService } from './assessment.service';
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
  private readonly title = inject(Title);
  private readonly router = inject(Router);

  protected readonly assessment = signal<Assessment | null>(null);
  protected readonly errors = signal<string[]>([]);
  protected readonly isStarting = signal(false);
  protected readonly startLabel = computed(() => {
    const papers = this.assessment()?.papers ?? [];
    if (papers.some((paper) => paper.submittedAt === null)) {
      return 'Reprendre ma copie';
    }
    return papers.length > 0 ? 'Refaire le test' : 'Commencer le test';
  });
  protected readonly gradeLabel = gradeLabel;

  constructor() {
    effect(() => this.load(Number(this.id())));
  }

  // Ouvre la copie en cours, ou une nouvelle.
  protected start(id: number): void {
    this.isStarting.set(true);
    this.assessments.start(id).subscribe({
      next: (paper) =>
        void this.router.navigate(['/ue', this.code(), 'tests', id, 'copies', paper.id]),
      error: (error: ApiError) => {
        this.errors.set(error.messages);
        this.isStarting.set(false);
      },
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
