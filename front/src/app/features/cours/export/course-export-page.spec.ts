import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { ContentNode } from '../content/content-node';
import { Course, CourseService } from '../course.service';
import { CourseExportPage } from './course-export-page';

function heading(level: number, text: string): ContentNode {
  return { type: 'heading', attrs: { level }, content: [{ type: 'text', text }] };
}

function paragraph(text: string): ContentNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

const PAGE_WIDTH = 702.984375;

const COURSE = {
  id: 7,
  title: 'La mémoire',
  ue: { code: 'UTC502', title: 'Systèmes' },
  content: {
    type: 'doc',
    content: [
      heading(2, '1. Les adresses'),
      paragraph('Une adresse désigne un mot.'),
      heading(3, '1.1 Évolutions technologiques : le cache'),
      paragraph('Le cache garde une copie.'),
      heading(5, 'Un point de détail'),
    ],
  },
  sheetContent: { type: 'doc', content: [paragraph('Fiche de révision.')] },
  exercisesContent: null,
} as Partial<Course> as Course;

describe('CourseExportPage', () => {
  let fixture: ComponentFixture<CourseExportPage>;
  const courses = { get: vi.fn<CourseService['get']>() };

  async function setup(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CourseService, useValue: courses }],
    });
    fixture = TestBed.createComponent(CourseExportPage);
    fixture.componentRef.setInput('code', 'UTC502');
    fixture.componentRef.setInput('id', '7');
    await refresh();
  }

  async function refresh(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function contents(): (string | undefined)[] {
    return Array.from(element().querySelectorAll('.contents .entry'), (entry) =>
      entry.textContent.trim(),
    );
  }

  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    vi.resetAllMocks();
    courses.get.mockReturnValue(of(COURSE));
  });

  it('met en page le cours et sa table des matières, sans les évolutions ni la fiche', async () => {
    await setup();

    expect(contents()).toEqual(['1. Les adresses']);
    const sheet = element().querySelector('.sheet')?.textContent ?? '';
    expect(sheet).toContain('Une adresse désigne un mot.');
    expect(sheet).not.toContain('Le cache garde une copie.');
    expect(sheet).not.toContain('Fiche de révision.');
  });

  it('écrit les numéros de page juste avant l’impression', async () => {
    // Sans mise en page dans les tests : le titre est en page 80. Dans Chrome, la largeur d'une
    // page n'est pas un nombre entier de pixels.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(703);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const left = this.matches('.course-content h2') ? 79 * PAGE_WIDTH : 0;
      return new DOMRect(left, 0, PAGE_WIDTH);
    });
    await setup();
    expect(element().querySelector('.contents .page')?.textContent).toBe('');

    window.dispatchEvent(new Event('beforeprint'));

    expect(element().querySelector('.contents .page')?.textContent).toBe('80');
    expect(element().querySelector('.is-paginated')).toBeNull();
  });

  it('montre l’erreur quand le cours ne se charge pas', async () => {
    courses.get.mockReturnValue(throwError(() => new ApiError(404, ['Cours introuvable.'])));
    await setup();

    expect(element().querySelector('[role="alert"]')?.textContent).toContain('Cours introuvable.');
    expect(element().querySelector<HTMLButtonElement>('.page-header button')?.disabled).toBe(true);
  });
});
