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
import { ApiError } from '../../core/http/api-error';
import { CourseContent } from '../cours/content/course-content';
import { Assessment, AssessmentService } from './assessment.service';
import { pointsLabel } from './points-label';

// Test d'une UE : son barème et son sujet, sans les bonnes réponses ni les corrigés.
@Component({
  selector: 'app-assessment-page',
  imports: [CourseContent, DatePipe, RouterLink],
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

  protected readonly assessment = signal<Assessment | null>(null);
  protected readonly errors = signal<string[]>([]);
  protected readonly totalPoints = computed(() =>
    (this.assessment()?.parts ?? []).reduce((total, part) => total + part.points, 0),
  );
  protected readonly pointsLabel = pointsLabel;

  constructor() {
    effect(() => this.load(Number(this.id())));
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
