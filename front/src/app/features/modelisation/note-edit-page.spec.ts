import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { NoteEditPage } from './note-edit-page';
import { ProjectNote, ProjectNoteService } from './project-note.service';

const CONTENT = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      // L'éditeur précise pour chaque bloc s'il est épinglé à la fiche de révision.
      attrs: { pinned: false, textAlign: null },
      content: [{ type: 'text', text: 'Le client gère trois entrepôts.' }],
    },
  ],
};
const NOTE: ProjectNote = {
  id: 7,
  title: 'Entretien du 12',
  content: CONTENT,
  revision: 1,
  project: { id: 4, name: 'Gestion de stock' },
};

describe('NoteEditPage', () => {
  let fixture: ComponentFixture<NoteEditPage>;
  let navigate: ReturnType<typeof vi.spyOn>;
  const service = {
    get: vi.fn<ProjectNoteService['get']>(),
    update: vi.fn<ProjectNoteService['update']>(),
    remove: vi.fn<ProjectNoteService['remove']>(),
    uploadImage: vi.fn<ProjectNoteService['uploadImage']>(),
  };
  const dialog = {
    confirm: vi.fn<DialogService['confirm']>(),
    confirmDeletion: vi.fn<DialogService['confirmDeletion']>(),
  };

  // La modale répond de façon asynchrone : on laisse la réponse arriver.
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  async function setup(): Promise<void> {
    vi.resetAllMocks();
    service.get.mockReturnValue(of(NOTE));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DialogService, useValue: dialog },
        { provide: ProjectNoteService, useValue: service },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(NoteEditPage);
    fixture.componentRef.setInput('noteId', '7');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function saveButton(): HTMLButtonElement | null {
    return element().querySelector<HTMLButtonElement>('.actions .button-primary');
  }

  function retitle(value: string): void {
    const field = element().querySelector<HTMLInputElement>('#note-title');
    if (field) {
      field.value = value;
      field.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
  }

  it('affiche le titre et le contenu de la note', async () => {
    await setup();

    expect(element().querySelector<HTMLInputElement>('#note-title')?.value).toBe('Entretien du 12');
    expect(element().textContent).toContain('Le client gère trois entrepôts.');
    expect(saveButton()?.disabled).toBe(true);
  });

  it('enregistre le titre et le contenu', async () => {
    await setup();
    service.update.mockReturnValue(of({ ...NOTE, title: 'Entretien du 14' }));

    retitle(' Entretien du 14 ');
    saveButton()?.click();
    fixture.detectChanges();

    expect(service.update).toHaveBeenCalledWith(7, { title: 'Entretien du 14', content: CONTENT });
    expect(saveButton()?.disabled).toBe(true);
  });

  it('n’enregistre pas une note sans titre', async () => {
    await setup();

    retitle('  ');
    saveButton()?.click();
    fixture.detectChanges();

    expect(service.update).not.toHaveBeenCalled();
    expect(element().textContent).toContain('Le titre est requis');
  });

  it('affiche le refus de l’API et garde les modifications', async () => {
    await setup();
    service.update.mockReturnValue(
      throwError(() => new ApiError(400, ['Le contenu est invalide.'])),
    );

    retitle('Autre');
    saveButton()?.click();
    fixture.detectChanges();

    expect(element().textContent).toContain('Le contenu est invalide.');
    expect(saveButton()?.disabled).toBe(false);
  });

  function chooseImage(file: File): void {
    const field = element().querySelector<HTMLInputElement>('input[type="file"]');
    Object.defineProperty(field, 'files', { value: [file] });
    field?.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('envoie une image puis l’insère dans le document', async () => {
    await setup();
    service.uploadImage.mockReturnValue(
      of({ id: 5, src: '/api/project-notes/7/images/5', altText: '' }),
    );
    const file = new File(['x'], 'plan.png', { type: 'image/png' });

    chooseImage(file);

    expect(service.uploadImage).toHaveBeenCalledWith(7, file);
    expect(element().querySelector('figure img')?.getAttribute('src')).toBe(
      '/api/project-notes/7/images/5',
    );
  });

  it('affiche le refus d’une image', async () => {
    await setup();
    service.uploadImage.mockReturnValue(
      throwError(() => new ApiError(400, ['Ce fichier n’est pas une image.'])),
    );

    chooseImage(new File(['x'], 'notes.txt', { type: 'text/plain' }));

    expect(element().textContent).toContain('Ce fichier n’est pas une image.');
    expect(element().querySelector('figure img')).toBeNull();
  });

  it('demande confirmation avant de quitter avec des modifications', async () => {
    await setup();
    expect(fixture.componentInstance.canLeave()).toBe(true);

    dialog.confirm.mockResolvedValue(false);
    retitle('Autre');

    expect(await fixture.componentInstance.canLeave()).toBe(false);
  });

  it('supprime la note après confirmation et revient au projet', async () => {
    await setup();
    dialog.confirmDeletion.mockResolvedValue(true);
    service.remove.mockReturnValue(of(undefined));

    element().querySelector<HTMLButtonElement>('[aria-label="Supprimer le document"]')?.click();
    await settle();

    expect(service.remove).toHaveBeenCalledWith(7);
    expect(navigate).toHaveBeenCalledWith(['/modelisation', 4]);
  });
});
