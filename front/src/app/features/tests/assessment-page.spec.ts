import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { AssessmentPage } from './assessment-page';
import { Assessment, AssessmentService, Paper, PaperSummary } from './assessment.service';

const TEST: Assessment = {
  id: 3,
  title: 'Test 1',
  createdAt: '2026-12-20T10:00:00.000Z',
  durationMinutes: null,
  ue: { code: 'UTC502', title: 'Systèmes' },
  parts: [{ key: 'tourniquet', kind: 'exercise', title: 'Tourniquet', points: 2.5 }],
  papers: [],
};

const OPEN: PaperSummary = {
  id: 8,
  startedAt: '2026-12-20T12:00:00.000Z',
  submittedAt: null,
  grade: null,
};
const SUBMITTED: PaperSummary = { ...OPEN, id: 7, submittedAt: '2026-12-20T11:00:00.000Z' };

describe('AssessmentPage', () => {
  let fixture: ComponentFixture<AssessmentPage>;
  const service = {
    get: vi.fn<AssessmentService['get']>(),
    start: vi.fn<AssessmentService['start']>(),
  };
  const dialog = { confirm: vi.fn<DialogService['confirm']>() };

  function setup(): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AssessmentService, useValue: service },
        { provide: DialogService, useValue: dialog },
      ],
    });
    fixture = TestBed.createComponent(AssessmentPage);
    fixture.componentRef.setInput('code', 'UTC502');
    fixture.componentRef.setInput('id', '3');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function startButton(element: HTMLElement): HTMLButtonElement | null {
    return element.querySelector<HTMLButtonElement>('.actions button');
  }

  beforeEach(() => vi.resetAllMocks());

  it('montre le barème et ouvre une copie', () => {
    service.get.mockReturnValue(of(TEST));
    service.start.mockReturnValue(of({ id: 8 } as Paper));
    const element = setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(element.querySelector('.scale li')?.textContent).toContain('2,5 points');
    expect(startButton(element)?.textContent.trim()).toBe('Commencer le test');
    startButton(element)?.click();

    expect(service.start).toHaveBeenCalledWith(3);
    expect(navigate).toHaveBeenCalledWith(['/ue', 'UTC502', 'tests', 3, 'copies', 8]);
  });

  it('liste les copies avec leur note, et reprend celle en cours', () => {
    service.get.mockReturnValue(
      of({ ...TEST, papers: [OPEN, SUBMITTED, { ...SUBMITTED, id: 6, grade: 14.5 }] }),
    );

    const element = setup();

    expect(startButton(element)?.textContent.trim()).toBe('Reprendre ma copie');
    expect(
      Array.from(element.querySelectorAll('.papers .pill')).map((pill) => pill.textContent.trim()),
    ).toEqual(['En cours', 'À corriger', '14,5 / 20']);
    expect(element.querySelector('.papers a')?.getAttribute('href')).toBe(
      '/ue/UTC502/tests/3/copies/8',
    );
  });

  it('reprend la copie en cours sans en commencer une', () => {
    service.get.mockReturnValue(of({ ...TEST, durationMinutes: 120, papers: [OPEN] }));
    const element = setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    startButton(element)?.click();

    expect(navigate).toHaveBeenCalledWith(['/ue', 'UTC502', 'tests', 3, 'copies', 8]);
    expect(service.start).not.toHaveBeenCalled();
  });

  it('ne commence un examen qu’après avoir prévenu que le temps part', async () => {
    service.get.mockReturnValue(of({ ...TEST, durationMinutes: 120 }));
    service.start.mockReturnValue(of({ id: 8 } as Paper));
    const element = setup();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(startButton(element)?.textContent.trim()).toBe('Commencer l’examen');
    const start = async (): Promise<void> => {
      startButton(element)?.click();
      await new Promise((resolve) => setTimeout(resolve));
    };

    dialog.confirm.mockResolvedValue(false);
    await start();
    expect(dialog.confirm.mock.calls[0][0].message).toContain('Vous avez 2 h');
    expect(service.start).not.toHaveBeenCalled();

    dialog.confirm.mockResolvedValue(true);
    await start();
    expect(service.start).toHaveBeenCalledWith(3);
  });

  it('propose de refaire un test déjà rendu', () => {
    service.get.mockReturnValue(of({ ...TEST, papers: [SUBMITTED] }));

    expect(startButton(setup())?.textContent.trim()).toBe('Refaire le test');
  });

  it('dit qu’un test sans contenu est en préparation', () => {
    service.get.mockReturnValue(of({ ...TEST, parts: [] }));

    const element = setup();

    expect(element.textContent).toContain('en préparation');
    expect(startButton(element)).toBeNull();
  });

  it('affiche l’erreur d’un test absent', () => {
    service.get.mockReturnValue(throwError(() => new ApiError(404, ['Ce test n’existe pas.'])));

    expect(setup().querySelector('[role="alert"]')?.textContent).toContain('Ce test n’existe pas.');
  });
});
