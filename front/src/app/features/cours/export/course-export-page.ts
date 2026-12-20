import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../../core/http/api-error';
import { Icon } from '../../../core/ui/icon';
import { buildOutline } from '../content/build-outline';
import { CourseContent } from '../content/course-content';
import { Course, CourseService } from '../course.service';
import { exportedContent } from './export-sections';
import { drawn, headingPages } from './page-numbers';

// Niveau de titre le plus fin de la table des matières.
const DEEPEST_LEVEL = 4;

// Un cours mis en page pour l'impression, à emporter en examen : sa table des matières, puis son
// texte, en petit. Le navigateur en fait le PDF.
@Component({
  selector: 'app-course-export-page',
  imports: [CourseContent, Icon, RouterLink],
  templateUrl: './course-export-page.html',
  styleUrl: './course-export-page.css',
  host: { '(window:beforeprint)': 'numberPages()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CourseExportPage {
  // Paramètres de la route /ue/:code/cours/:id/export.
  readonly code = input.required<string>();
  readonly id = input.required<string>();

  private readonly courseService = inject(CourseService);
  private readonly title = inject(Title);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');

  protected readonly course = signal<Course | null>(null);
  protected readonly content = computed(() => {
    const course = this.course();
    return course ? exportedContent(course.content) : null;
  });
  protected readonly contents = computed(() => {
    const content = this.content();
    return content ? buildOutline(content).filter((entry) => entry.level <= DEEPEST_LEVEL) : [];
  });
  // Page de chaque titre du document ; calculées à l'impression.
  protected readonly pages = signal<number[]>([]);
  protected readonly isPreparing = signal(false);
  protected readonly errors = signal<string[]>([]);

  constructor() {
    effect(() => this.load(Number(this.id())));
  }

  // Ouvre l'impression du navigateur, où l'on choisit « Enregistrer au format PDF ».
  protected async print(): Promise<void> {
    const sheet = this.sheet();
    if (sheet) {
      this.isPreparing.set(true);
      await drawn(sheet.nativeElement);
      this.isPreparing.set(false);
      window.print();
    }
  }

  // Le navigateur va mettre le document en page : les numéros doivent être écrits avant.
  protected numberPages(): void {
    const sheet = this.sheet();
    if (sheet) {
      this.pages.set(headingPages(sheet.nativeElement));
      this.changeDetector.detectChanges();
    }
  }

  private load(id: number): void {
    this.courseService.get(id).subscribe({
      next: (course) => {
        this.course.set(course);
        // Le titre de la page est le nom que le navigateur propose au fichier PDF.
        this.title.setTitle(`${course.ue.code} – ${course.title}`);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }
}
