import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { ContentNode } from '../cours/content/content-node';
import { ContentEditor } from '../cours/editor/content-editor';
import { AssessmentService } from './assessment.service';
import { PaperAnswerDialog } from './paper-answer-dialog';

function documentOf(text: string): ContentNode {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

describe('PaperAnswerDialog', () => {
  let fixture: ComponentFixture<PaperAnswerDialog>;
  let element: HTMLElement;
  let closed: number;
  let answered: ContentNode[];
  const service = { saveAnswer: vi.fn<AssessmentService['saveAnswer']>() };
  const dialog = { confirm: vi.fn<DialogService['confirm']>() };

  function setup(isSubmitted: boolean, answer: ContentNode | null): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: AssessmentService, useValue: service },
        { provide: DialogService, useValue: dialog },
      ],
    });
    fixture = TestBed.createComponent(PaperAnswerDialog);
    fixture.componentRef.setInput('assessmentId', 3);
    fixture.componentRef.setInput('paperId', 8);
    fixture.componentRef.setInput('exercise', {
      key: 'tourniquet',
      title: 'Tourniquet',
      statement: documentOf('Déroulez.'),
      solution: documentOf('P1, P2, P1.'),
    });
    fixture.componentRef.setInput('answer', answer);
    fixture.componentRef.setInput('isSubmitted', isSubmitted);
    closed = 0;
    answered = [];
    fixture.componentInstance.closed.subscribe(() => closed++);
    fixture.componentInstance.answered.subscribe((given) => answered.push(given));
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    fixture.detectChanges();
  }

  async function edit(text: string): Promise<void> {
    const editor = fixture.debugElement.query(By.directive(ContentEditor))
      .componentInstance as ContentEditor;
    vi.spyOn(editor, 'getContent').mockReturnValue(documentOf(text));
    editor.edited.emit();
    await Promise.resolve();
  }

  async function close(): Promise<void> {
    element.querySelector<HTMLButtonElement>('[aria-label="Fermer l’exercice"]')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    // jsdom n'ouvre pas les fenêtres modales.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.open = true;
    };
  });

  it('enregistre ce qui reste avant de se fermer', async () => {
    service.saveAnswer.mockReturnValue(of(undefined));
    setup(false, null);
    expect(element.textContent).not.toContain('P1, P2, P1.');

    await edit('Ma réponse');
    await close();

    expect(service.saveAnswer).toHaveBeenCalledWith(8, 'tourniquet', {
      answer: documentOf('Ma réponse'),
    });
    expect(answered).toEqual([documentOf('Ma réponse')]);
    expect(closed).toBe(1);
  });

  it('reste ouverte quand la réponse ne s’enregistre pas, sauf accord', async () => {
    service.saveAnswer.mockReturnValue(throwError(() => new ApiError(0, ['Hors ligne.'])));
    dialog.confirm.mockResolvedValue(false);
    setup(false, null);

    await edit('Ma réponse');
    await close();
    expect(closed).toBe(0);
    expect(element.textContent).toContain('Réponse non enregistrée');

    dialog.confirm.mockResolvedValue(true);
    await close();
    expect(closed).toBe(1);
  });

  it('enregistre aussitôt à la demande, et rappelle le temps d’un examen', async () => {
    service.saveAnswer.mockReturnValue(of(undefined));
    setup(false, null);
    fixture.componentRef.setInput('endsAt', Date.now() + 3_600_000);
    fixture.detectChanges();
    expect(element.querySelector('.countdown')?.textContent.trim()).toBe('1:00:00');

    await edit('Ma réponse');
    await fixture.componentInstance.flush();

    expect(service.saveAnswer).toHaveBeenCalledTimes(1);
    expect(closed).toBe(0);
  });

  it('montre la réponse à côté du corrigé une fois la copie rendue', () => {
    setup(true, documentOf('Ma réponse'));

    expect(element.querySelector('app-content-editor')).toBeNull();
    expect(element.textContent).toContain('P1, P2, P1.');
    expect(element.textContent).toContain('Ma réponse');
  });

  it('montre la réponse annotée et les points une fois l’exercice corrigé', () => {
    setup(true, documentOf('Ma réponse'));
    fixture.componentRef.setInput('correction', {
      type: 'doc',
      content: [
        ...(documentOf('Ma réponse').content ?? []),
        {
          type: 'correction',
          attrs: { author: 'ai' },
          content: documentOf('P2 passe avant.').content,
        },
      ],
    });
    fixture.componentRef.setInput('score', '1,5 / 4 points');
    fixture.detectChanges();

    expect(element.querySelector('.correction')?.textContent).toContain('P2 passe avant.');
    expect(element.textContent).toContain('1,5 / 4 points');
  });

  it('dit qu’un exercice est resté sans réponse', () => {
    setup(true, null);

    expect(element.textContent).toContain('Vous n’avez pas répondu à cet exercice.');
  });
});
