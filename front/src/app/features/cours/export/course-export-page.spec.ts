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
  const courses = {
    get: vi.fn<CourseService['get']>(),
    list: vi.fn<CourseService['list']>(),
  };

  async function setup(id?: string): Promise<void> {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CourseService, useValue: courses }],
    });
    fixture = TestBed.createComponent(CourseExportPage);
    fixture.componentRef.setInput('code', 'UTC502');
    fixture.componentRef.setInput('id', id);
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
    await setup('7');

    expect(contents()).toEqual(['1. Les adresses']);
    const sheet = element().querySelector('.sheet')?.textContent ?? '';
    expect(sheet).toContain('Une adresse désigne un mot.');
    expect(sheet).not.toContain('Le cache garde une copie.');
    expect(sheet).not.toContain('Fiche de révision.');
  });

  it('écrit les numéros de page juste avant l’impression', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 703),
    );
    await setup('7');
    expect(element().querySelector('.contents .page')?.textContent).toBe('');

    window.dispatchEvent(new Event('beforeprint'));

    expect(element().querySelector('.contents .page')?.textContent).toBe('1');
    expect(element().querySelector('.is-paginated')).toBeNull();
  });

  it('réunit les cours d’une UE, dans leur ordre, sous une seule table des matières', async () => {
    const second = { ...COURSE, id: 4, title: 'Le bus' };
    courses.list.mockReturnValue(of([COURSE, second]));
    courses.get.mockImplementation((id) => of(id === 4 ? second : COURSE));
    await setup();

    expect(contents()).toEqual(['La mémoire', '1. Les adresses', 'Le bus', '1. Les adresses']);
    const titles = Array.from(element().querySelectorAll('.chapter-title'), (title) =>
      title.textContent.trim(),
    );
    expect(titles).toEqual(['La mémoire', 'Le bus']);
  });

  it('donne à chaque cours d’une UE ses propres pages', async () => {
    const second = { ...COURSE, id: 4, title: 'Le bus' };
    courses.list.mockReturnValue(of([COURSE, second]));
    courses.get.mockImplementation((id) => of(id === 4 ? second : COURSE));
    // Sans mise en page dans les tests : le premier cours est en page 80, le second en page 160.
    // Dans Chrome, la largeur d'une page n'est pas un nombre entier de pixels.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(703);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const chapters = Array.from(document.querySelectorAll('.chapter'));
      const rank = chapters.findIndex((chapter) => chapter.contains(this));
      const left = rank < 0 ? 0 : ((rank + 1) * 80 - 1) * PAGE_WIDTH;
      return new DOMRect(left, 0, PAGE_WIDTH);
    });
    await setup();

    window.dispatchEvent(new Event('beforeprint'));

    const pages = Array.from(element().querySelectorAll('.contents .page'), (page) =>
      page.textContent.trim(),
    );
    expect(pages).toEqual(['80', '80', '160', '160']);
  });

  it('le dit quand l’UE n’a aucun cours', async () => {
    courses.list.mockReturnValue(of([]));
    await setup();

    expect(element().textContent).toContain('Aucun cours dans cette UE');
  });

  it('montre l’erreur quand le cours ne se charge pas', async () => {
    courses.get.mockReturnValue(throwError(() => new ApiError(404, ['Cours introuvable.'])));
    await setup('7');

    expect(element().querySelector('[role="alert"]')?.textContent).toContain('Cours introuvable.');
    expect(element().querySelector<HTMLButtonElement>('.page-header button')?.disabled).toBe(true);
  });
});
