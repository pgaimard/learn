import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { FileService } from '../fichiers/file.service';
import { ProjectDiagramService } from './project-diagram.service';
import { ProjectNote, ProjectNoteService, ProjectNoteSummary } from './project-note.service';
import { ProjectPage } from './project-page';
import { Project, ProjectService } from './project.service';

const STOCK: Project = { id: 4, name: 'Gestion de stock', description: '', archivedAt: null };
const INTERVIEW: ProjectNoteSummary = {
  id: 1,
  title: 'Entretien',
  position: 1,
  updatedAt: '2026-11-30T10:00:00.000Z',
  excerpt: 'Trois entrepôts.',
};
const RULES: ProjectNoteSummary = { ...INTERVIEW, id: 2, title: 'Règles', position: 2 };

describe('ProjectPage', () => {
  let fixture: ComponentFixture<ProjectPage>;
  let navigate: ReturnType<typeof vi.spyOn>;
  const notes = {
    list: vi.fn<ProjectNoteService['list']>(),
    create: vi.fn<ProjectNoteService['create']>(),
    reorder: vi.fn<ProjectNoteService['reorder']>(),
    remove: vi.fn<ProjectNoteService['remove']>(),
  };
  // Les schémas et les pièces jointes ont leurs propres tests : ici, ils ne reçoivent rien.
  const files = { listFolders: () => of([]), listFiles: () => of([]) };
  const dialog = {
    prompt: vi.fn<DialogService['prompt']>(),
    confirmDeletion: vi.fn<DialogService['confirmDeletion']>(),
  };

  // La modale répond de façon asynchrone : on laisse la réponse arriver.
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  function setup(list: ProjectNoteSummary[]): void {
    vi.resetAllMocks();
    notes.list.mockReturnValue(of(list));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DialogService, useValue: dialog },
        { provide: ProjectService, useValue: { get: () => of(STOCK) } },
        { provide: ProjectNoteService, useValue: notes },
        { provide: FileService, useValue: files },
        { provide: ProjectDiagramService, useValue: { list: () => of([]) } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(ProjectPage);
    fixture.componentRef.setInput('projectId', '4');
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function click(label: string): void {
    const button = Array.from(element().querySelectorAll('button')).find(
      (candidate) =>
        (candidate.getAttribute('aria-label') ?? candidate.textContent.trim()) === label,
    );
    button?.click();
    fixture.detectChanges();
  }

  function titles(): string[] {
    return Array.from(element().querySelectorAll('.note h3')).map((title) =>
      (title.textContent ?? '').trim(),
    );
  }

  function pressOnHandle(index: number, key: string): void {
    const handle = element().querySelectorAll('.sort-handle').item(index);
    handle.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    fixture.detectChanges();
  }

  it('affiche le projet et ses notes', () => {
    setup([INTERVIEW, RULES]);

    expect(element().querySelector('h1')?.textContent).toBe('Gestion de stock');
    expect(titles()).toEqual(['Entretien', 'Règles']);
    expect(notes.list).toHaveBeenCalledWith(4);
  });

  it('crée une note par son titre et l’ouvre en rédaction', async () => {
    setup([]);
    dialog.prompt.mockResolvedValue(' Entretien ');
    notes.create.mockReturnValue(of({ id: 9, project: { id: 4 } } as ProjectNote));

    click('Nouveau document');
    await settle();

    expect(notes.create).toHaveBeenCalledWith(4, 'Entretien');
    expect(navigate).toHaveBeenCalledWith(['/modelisation', 4, 'documents', 9, 'edition']);
  });

  it('ne crée rien quand le titre est vide ou la saisie annulée', async () => {
    setup([]);
    dialog.prompt.mockResolvedValue('  ');
    click('Nouveau document');
    await settle();
    dialog.prompt.mockResolvedValue(null);
    click('Nouveau document');
    await settle();

    expect(notes.create).not.toHaveBeenCalled();
  });

  it('réordonne les notes depuis la poignée et enregistre le nouvel ordre', () => {
    setup([INTERVIEW, RULES]);
    notes.reorder.mockReturnValue(of([RULES, INTERVIEW]));

    pressOnHandle(0, 'ArrowDown');

    expect(titles()).toEqual(['Règles', 'Entretien']);
    expect(notes.reorder).toHaveBeenCalledWith(4, [2, 1]);
  });

  it('revient à l’ordre enregistré quand l’API refuse', () => {
    setup([INTERVIEW, RULES]);
    notes.reorder.mockReturnValue(throwError(() => new ApiError(400, ['Ordre refusé.'])));

    pressOnHandle(1, 'ArrowUp');

    expect(element().textContent).toContain('Ordre refusé.');
    expect(titles()).toEqual(['Entretien', 'Règles']);
  });

  it('supprime une note après confirmation', async () => {
    setup([INTERVIEW]);
    dialog.confirmDeletion.mockResolvedValue(true);
    notes.remove.mockReturnValue(of(undefined));

    click('Supprimer le document Entretien');
    await settle();

    expect(notes.remove).toHaveBeenCalledWith(1);
    expect(notes.list).toHaveBeenCalledTimes(2);
  });
});
