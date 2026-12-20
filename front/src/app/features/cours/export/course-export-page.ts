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
import { defaultIfEmpty, forkJoin, map, Observable, switchMap } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { Icon } from '../../../core/ui/icon';
import { buildOutline, OutlineEntry } from '../content/build-outline';
import { ContentNode } from '../content/content-node';
import { CourseContent } from '../content/course-content';
import { Course, CourseService } from '../course.service';
import { exportedContent } from './export-sections';
import { ChapterPages, chapterPages, drawn } from './page-numbers';

// Niveau de titre le plus fin de la table des matières.
const DEEPEST_LEVEL = 4;

// Cours du document : ce qui en est imprimé et ses titres, pour la table des matières.
interface Chapter {
  id: number;
  title: string;
  content: ContentNode;
  entries: OutlineEntry[];
}

function toChapter(course: Course): Chapter {
  const content = exportedContent(course.content);
  const entries = buildOutline(content).filter((entry) => entry.level <= DEEPEST_LEVEL);
  return { id: course.id, title: course.title, content, entries };
}

// Un cours, ou tous ceux d'une UE, mis en page pour l'impression, à emporter en examen : une table
// des matières, puis le texte, en petit. Le navigateur en fait le PDF.
@Component({
  selector: 'app-course-export-page',
  imports: [CourseContent, Icon, RouterLink],
  templateUrl: './course-export-page.html',
  styleUrl: './course-export-page.css',
  host: { '(window:beforeprint)': 'numberPages()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CourseExportPage {
  // Paramètres des routes /ue/:code/cours/:id/export et, pour tous les cours, /ue/:code/cours/export.
  readonly code = input.required<string>();
  readonly id = input<string>();

  private readonly courseService = inject(CourseService);
  private readonly title = inject(Title);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');

  // Cours à imprimer, dans l'ordre de l'UE ; null tant qu'ils ne sont pas chargés.
  protected readonly courses = signal<Course[] | null>(null);
  protected readonly chapters = computed(() => (this.courses() ?? []).map(toChapter));
  protected readonly isWholeUe = computed(() => this.id() === undefined);
  protected readonly heading = computed(() =>
    this.isWholeUe() ? 'Exporter tous les cours en PDF' : 'Exporter en PDF',
  );
  // Pages de chaque cours et de ses titres ; calculées à l'impression.
  protected readonly pages = signal<ChapterPages[]>([]);
  protected readonly isPreparing = signal(false);
  protected readonly errors = signal<string[]>([]);

  constructor() {
    effect(() => this.load(this.code(), this.id()));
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
      this.pages.set(chapterPages(sheet.nativeElement));
      this.changeDetector.detectChanges();
    }
  }

  private load(code: string, id: string | undefined): void {
    const courses =
      id === undefined
        ? this.allCourses(code)
        : this.courseService.get(Number(id)).pipe(map((course) => [course]));
    courses.subscribe({
      next: (loaded) => {
        this.courses.set(loaded);
        // Le titre de la page est le nom que le navigateur propose au fichier PDF.
        this.title.setTitle(`${code} – ${id === undefined ? 'Tous les cours' : loaded[0].title}`);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  private allCourses(code: string): Observable<Course[]> {
    return this.courseService
      .list(code)
      .pipe(
        switchMap((summaries) =>
          forkJoin(summaries.map((summary) => this.courseService.get(summary.id))).pipe(
            defaultIfEmpty<Course[], Course[]>([]),
          ),
        ),
      );
  }
}
