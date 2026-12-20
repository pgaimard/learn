import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { ContentNode } from '../cours/content/content-node';
import { AssessmentPage } from './assessment-page';
import { Assessment, AssessmentService } from './assessment.service';

function paragraph(text: string): ContentNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

const TEST: Assessment = {
  id: 3,
  title: 'Test 1',
  createdAt: '2026-12-20T10:00:00.000Z',
  ue: { code: 'UTC502', title: 'Systèmes' },
  content: {
    type: 'doc',
    content: [
      {
        type: 'exercise',
        attrs: { title: 'Tourniquet', key: 'tourniquet' },
        content: [
          { type: 'exerciseStatement', content: [paragraph('Déroulez.')] },
          { type: 'exerciseSolution', content: [paragraph('P1, P2.')] },
        ],
      },
    ],
  },
  parts: [{ key: 'tourniquet', kind: 'exercise', title: 'Tourniquet', points: 2.5 }],
};

describe('AssessmentPage', () => {
  let fixture: ComponentFixture<AssessmentPage>;
  const service = { get: vi.fn<AssessmentService['get']>() };

  function setup(): HTMLElement {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AssessmentService, useValue: service }],
    });
    fixture = TestBed.createComponent(AssessmentPage);
    fixture.componentRef.setInput('code', 'UTC502');
    fixture.componentRef.setInput('id', '3');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('montre le barème et le sujet', () => {
    service.get.mockReturnValue(of(TEST));

    const element = setup();

    expect(service.get).toHaveBeenCalledWith(3);
    expect(element.querySelector('.scale li')?.textContent).toContain('2,5 points');
    expect(element.querySelector('app-course-content')?.classList).toContain('is-subject');
    expect(element.textContent).toContain('Déroulez.');
  });

  it('dit qu’un test sans contenu est en préparation', () => {
    service.get.mockReturnValue(of({ ...TEST, content: null, parts: [] }));

    expect(setup().textContent).toContain('en préparation');
  });

  it('affiche l’erreur d’un test absent', () => {
    service.get.mockReturnValue(throwError(() => new ApiError(404, ['Ce test n’existe pas.'])));

    expect(setup().querySelector('[role="alert"]')?.textContent).toContain('Ce test n’existe pas.');
  });
});
