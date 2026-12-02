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
import { forkJoin } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { Icon } from '../../../core/ui/icon';
import { CourseContent } from '../content/course-content';
import { Course, CourseService } from '../course.service';
import { ExerciseAttemptsService } from './exercise-attempts.service';
import { exportItems, ExportItem } from './exercise-export';

// Mes réponses aux exercices et aux QCM d'un cours, mises en page pour l'impression : le
// navigateur en fait le PDF à remettre. Ni les énoncés des exercices ni les corrigés n'y
// figurent.
@Component({
  selector: 'app-exercise-export-page',
  imports: [CourseContent, DatePipe, Icon, RouterLink],
  templateUrl: './exercise-export-page.html',
  styleUrl: './exercise-export-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExerciseExportPage {
  // Paramètres de la route /ue/:code/cours/:id/exercices/export.
  readonly code = input.required<string>();
  readonly id = input.required<string>();

  private readonly courseService = inject(CourseService);
  private readonly attemptsService = inject(ExerciseAttemptsService);
  private readonly title = inject(Title);

  protected readonly course = signal<Course | null>(null);
  protected readonly items = signal<ExportItem[]>([]);
  // Réponses écartées de l'export, par clé.
  protected readonly excluded = signal<ReadonlySet<string>>(new Set());
  protected readonly printed = computed(() =>
    this.items().filter((item) => !this.excluded().has(item.key)),
  );
  protected readonly isLoading = signal(true);
  protected readonly errors = signal<string[]>([]);
  protected readonly today = new Date();

  constructor() {
    effect(() => this.load(Number(this.id())));
  }

  protected toggle(key: string): void {
    this.excluded.update((excluded) => {
      const next = new Set(excluded);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  }

  // Ouvre l'impression du navigateur, où l'on choisit « Enregistrer au format PDF ».
  protected print(): void {
    window.print();
  }

  private load(courseId: number): void {
    forkJoin({
      course: this.courseService.get(courseId),
      answers: this.attemptsService.answers(courseId),
    }).subscribe({
      next: ({ course, answers }) => {
        this.course.set(course);
        this.items.set(exportItems(course.exercisesContent, answers));
        // Le titre de la page est le nom que le navigateur propose au fichier PDF.
        this.title.setTitle(`Réponses – ${course.title}`);
        this.isLoading.set(false);
      },
      error: (error: ApiError) => {
        this.errors.set(error.messages);
        this.isLoading.set(false);
      },
    });
  }
}
