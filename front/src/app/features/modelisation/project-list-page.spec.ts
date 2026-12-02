import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { ProjectListPage } from './project-list-page';
import { Project, ProjectService } from './project.service';

const STOCK: Project = { id: 1, name: 'Gestion de stock', description: '', archivedAt: null };
const LIBRARY: Project = {
  id: 2,
  name: 'Bibliothèque',
  description: 'Prêts et retours',
  archivedAt: '2026-11-01T10:00:00.000Z',
};

describe('ProjectListPage', () => {
  let fixture: ComponentFixture<ProjectListPage>;
  const service = {
    list: vi.fn<ProjectService['list']>(),
    create: vi.fn<ProjectService['create']>(),
    update: vi.fn<ProjectService['update']>(),
    setArchived: vi.fn<ProjectService['setArchived']>(),
    remove: vi.fn<ProjectService['remove']>(),
  };
  const dialog = { confirmDeletion: vi.fn<DialogService['confirmDeletion']>() };

  // La modale répond de façon asynchrone : on laisse la réponse arriver.
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  function setup(projects: Project[]): void {
    vi.resetAllMocks();
    service.list.mockReturnValue(of(projects));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DialogService, useValue: dialog },
        { provide: ProjectService, useValue: service },
      ],
    });
    fixture = TestBed.createComponent(ProjectListPage);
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

  function names(selector: string): string[] {
    return Array.from(element().querySelectorAll(selector)).map((name) =>
      (name.textContent ?? '').trim(),
    );
  }

  function fillAndSubmit(name: string): void {
    const field = element().querySelector<HTMLInputElement>('#project-name');
    if (field) {
      field.value = name;
      field.dispatchEvent(new Event('input'));
    }
    element().querySelector('form')?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('sépare les projets en cours des projets archivés', () => {
    setup([LIBRARY, STOCK]);

    expect(names('.project h2')).toEqual(['Gestion de stock']);
    expect(names('.archived .list-row-title')).toEqual(['Bibliothèque']);
  });

  it('n’affiche pas la rubrique des archives quand elle est vide', () => {
    setup([STOCK]);

    expect(element().querySelector('.archived')).toBeNull();
  });

  it('crée un projet puis recharge la liste', () => {
    setup([]);
    service.create.mockReturnValue(of(STOCK));

    click('Nouveau projet');
    fillAndSubmit(' Gestion de stock ');

    expect(service.create).toHaveBeenCalledWith({ name: 'Gestion de stock', description: '' });
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(element().querySelector('form')).toBeNull();
  });

  it('modifie un projet', () => {
    setup([STOCK]);
    service.update.mockReturnValue(of(STOCK));

    click('Modifier le projet Gestion de stock');
    fillAndSubmit('Stocks');

    expect(service.update).toHaveBeenCalledWith(1, { name: 'Stocks', description: '' });
  });

  it('garde le formulaire ouvert et affiche le refus de l’API', () => {
    setup([]);
    service.create.mockReturnValue(throwError(() => new ApiError(400, ['Le nom est requis.'])));

    click('Nouveau projet');
    fillAndSubmit('Stocks');

    expect(element().querySelector('form')).not.toBeNull();
    expect(element().textContent).toContain('Le nom est requis.');
  });

  it('archive et rétablit un projet', () => {
    setup([LIBRARY, STOCK]);
    service.setArchived.mockReturnValue(of(STOCK));

    click('Archiver le projet Gestion de stock');
    click('Rétablir le projet Bibliothèque');

    expect(service.setArchived.mock.calls).toEqual([
      [1, true],
      [2, false],
    ]);
  });

  it('ne supprime un projet qu’après confirmation', async () => {
    setup([STOCK]);
    dialog.confirmDeletion.mockResolvedValue(false);
    click('Supprimer le projet Gestion de stock');
    await settle();
    expect(service.remove).not.toHaveBeenCalled();

    dialog.confirmDeletion.mockResolvedValue(true);
    service.remove.mockReturnValue(of(undefined));
    click('Supprimer le projet Gestion de stock');
    await settle();

    expect(service.remove).toHaveBeenCalledWith(1);
  });
});
