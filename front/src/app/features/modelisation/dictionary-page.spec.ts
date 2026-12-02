import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { pickOption } from '../../core/ui/dropdown.testing';
import { DataItem } from './data-model';
import { DictionaryPage } from './dictionary-page';
import { ProjectModelService, ProjectModelState } from './project-model.service';
import { ProjectService } from './project.service';

const REFERENCE: DataItem = { id: 'data-1', name: 'référence', type: 'text', length: 20 };
const QUANTITY: DataItem = {
  id: 'data-2',
  name: 'quantité',
  type: 'integer',
  required: true,
  description: 'Nombre d’articles',
};

function state(data: DataItem[], revision = 3): ProjectModelState {
  return {
    model: {
      version: 1,
      data,
      // « quantité » est portée par une entité, quand elle est au dictionnaire.
      entities: data.some((item) => item.id === 'data-2')
        ? [{ id: 'article', name: 'Article', attributes: [{ data: 'data-2' }] }]
        : [],
      associations: [],
      links: [],
      views: [],
    },
    revision,
    alerts: [],
  };
}

describe('DictionaryPage', () => {
  let fixture: ComponentFixture<DictionaryPage>;
  const service = {
    get: vi.fn<ProjectModelService['get']>(),
    edit: vi.fn<ProjectModelService['edit']>(),
  };
  const dialog = { confirmDeletion: vi.fn<DialogService['confirmDeletion']>() };

  // La modale répond de façon asynchrone : on laisse la réponse arriver.
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  function setup(data: DataItem[] = [REFERENCE, QUANTITY]): void {
    vi.resetAllMocks();
    service.get.mockReturnValue(of(state(data)));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DialogService, useValue: dialog },
        { provide: ProjectModelService, useValue: service },
        {
          provide: ProjectService,
          useValue: { get: () => of({ id: 4, name: 'Stock', description: '', archivedAt: null }) },
        },
      ],
    });
    fixture = TestBed.createComponent(DictionaryPage);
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

  function names(): string[] {
    return Array.from(element().querySelectorAll('tbody th:not(.pending-name)')).map((cell) =>
      (cell.textContent ?? '').trim(),
    );
  }

  function fill(id: string, value: string): void {
    const field = element().querySelector<HTMLInputElement>(`#${id}`);
    if (field) {
      field.value = value;
      field.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
  }

  function submit(): void {
    element().querySelector('form')?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('liste les données par nom, avec leur type', () => {
    setup();

    expect(names()).toEqual(['quantité', 'référence']);
    expect(element().textContent).toContain('Texte (20)');
    expect(element().textContent).toContain('2 sur 2');
  });

  it('dit quelle entité porte une donnée, et le rappelle avant de la supprimer', async () => {
    setup();
    dialog.confirmDeletion.mockResolvedValue(false);

    expect(
      [...element().querySelectorAll('tbody .owner')].map((cell) => cell.textContent.trim()),
    ).toEqual(['Article (entité)', '']);

    click('Supprimer la donnée quantité');
    await settle();

    expect(dialog.confirmDeletion).toHaveBeenCalledWith(
      'Supprimer la donnée',
      'La donnée « quantité » sera retirée du dictionnaire, et de « Article (entité) » qui la porte.',
    );
  });

  it('inverse le tri au second clic sur l’en-tête, et trie par type', () => {
    setup();

    click('Nom');
    expect(names()).toEqual(['référence', 'quantité']);

    click('Type');
    expect(names()).toEqual(['quantité', 'référence']);
    expect(element().querySelectorAll('th[aria-sort="ascending"]')).toHaveLength(1);
  });

  it('filtre par la recherche et par le type', () => {
    setup();

    fill('dictionary-search', 'articles');
    expect(names()).toEqual(['quantité']);

    fill('dictionary-search', '');
    pickOption(fixture, '#dictionary-type', 'text');
    expect(names()).toEqual(['référence']);
    expect(element().textContent).toContain('1 sur 2');
  });

  it('ajoute une donnée par une opération, à la révision lue', () => {
    setup();
    const price: DataItem = { id: 'data-3', name: 'prix', type: 'text' };
    service.edit.mockReturnValue(of(state([REFERENCE, QUANTITY, price], 4)));

    click('Nouvelle donnée');
    fill('data-name', ' prix ');
    submit();

    expect(service.edit).toHaveBeenCalledWith(4, 3, [
      {
        op: 'add_data',
        data: expect.objectContaining({ name: 'prix', type: 'text' }) as object,
      },
    ]);
    expect(names()).toEqual(['prix', 'quantité', 'référence']);
    expect(element().querySelector('form')).toBeNull();
  });

  it('n’envoie que ce qui a changé, et retire ce qui est vidé', () => {
    setup();
    service.edit.mockReturnValue(of(state([REFERENCE, QUANTITY], 4)));

    click('Modifier la donnée quantité');
    fill('data-name', 'quantité en stock');
    fill('data-description', '');
    submit();

    expect(service.edit).toHaveBeenCalledWith(4, 3, [
      {
        op: 'update_data',
        id: 'data-2',
        changes: { name: 'quantité en stock', description: null },
      },
    ]);
  });

  it('enchaîne les écritures avec la révision rendue par la précédente', () => {
    setup();
    service.edit.mockReturnValue(of(state([REFERENCE, QUANTITY], 4)));
    click('Modifier la donnée quantité');
    fill('data-name', 'quantités');
    submit();

    click('Modifier la donnée quantité');
    fill('data-name', 'stock');
    submit();

    expect(service.edit.mock.calls.map((call) => call[1])).toEqual([3, 4]);
  });

  it('garde le formulaire ouvert et affiche le refus de l’API', () => {
    setup();
    service.edit.mockReturnValue(
      throwError(() => new ApiError(400, ['Deux données du dictionnaire portent le nom « x ».'])),
    );

    click('Nouvelle donnée');
    fill('data-name', 'x');
    submit();

    expect(element().querySelector('form')).not.toBeNull();
    expect(element().textContent).toContain('Deux données du dictionnaire portent le nom « x ».');
  });

  it('supprime une donnée après confirmation', async () => {
    setup();
    dialog.confirmDeletion.mockResolvedValue(true);
    service.edit.mockReturnValue(of(state([QUANTITY], 4)));

    click('Supprimer la donnée référence');
    await settle();

    expect(service.edit).toHaveBeenCalledWith(4, 3, [{ op: 'remove_data', id: 'data-1' }]);
    expect(names()).toEqual(['quantité']);
  });

  describe('données à qualifier', () => {
    const ADDRESS: DataItem = { id: 'data-9', name: 'adresse' };

    it('les liste à part, hors du tableau et de son compte', () => {
      setup([REFERENCE, ADDRESS]);

      expect(names()).toEqual(['référence']);
      expect(element().querySelector('.pending-name')?.textContent).toBe('adresse');
      expect(element().textContent).toContain('1 sur 1');
    });

    it('fait entrer une donnée au dictionnaire en lui donnant un type', () => {
      setup([REFERENCE, ADDRESS]);
      service.edit.mockReturnValue(of(state([REFERENCE, { ...ADDRESS, type: 'text' }], 4)));

      click('Qualifier la donnée adresse');
      submit();

      expect(service.edit).toHaveBeenCalledWith(4, 3, [
        { op: 'update_data', id: 'data-9', changes: { type: 'text' } },
      ]);
      expect(names()).toEqual(['adresse', 'référence']);
      expect(element().querySelector('.pending')).toBeNull();
    });

    it('n’affiche pas de tableau vide quand aucune donnée n’est qualifiée', () => {
      setup([ADDRESS]);

      // Le seul tableau est celui des données à qualifier.
      expect(element().querySelectorAll('table')).toHaveLength(1);
      expect(element().textContent).toContain('Aucune donnée qualifiée');
    });
  });

  it('invite à ajouter une donnée quand le dictionnaire est vide', () => {
    setup([]);

    expect(element().textContent).toContain('Le dictionnaire est vide');
    expect(element().querySelector('table')).toBeNull();
  });
});
