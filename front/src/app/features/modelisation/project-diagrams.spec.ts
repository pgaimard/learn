import { DebugElement } from '@angular/core';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Diagram } from '../schemas/diagram';
import { DiagramEditor } from '../schemas/diagram-editor';
import { ProjectDiagram, ProjectDiagramService } from './project-diagram.service';
import { ProjectDiagrams } from './project-diagrams';

const EMPTY: Diagram = { version: 1, mode: 'free', nodes: [], edges: [] };
const DRAWN: Diagram = {
  ...EMPTY,
  nodes: [{ id: 'api', shape: 'rectangle', x: 0, y: 0, width: 120, height: 60, text: 'API' }],
};
const USE_CASES: ProjectDiagram = {
  id: 9,
  name: 'Boutique',
  diagram: { ...EMPTY, mode: 'use-case' },
  revision: 1,
  updatedAt: '2026-12-02T10:00:00.000Z',
};
const DEPLOYMENT: ProjectDiagram = {
  id: 7,
  name: 'Déploiement',
  diagram: EMPTY,
  revision: 1,
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('ProjectDiagrams', () => {
  let fixture: ComponentFixture<ProjectDiagrams>;
  const service = {
    list: vi.fn<ProjectDiagramService['list']>(),
    create: vi.fn<ProjectDiagramService['create']>(),
    rename: vi.fn<ProjectDiagramService['rename']>(),
    save: vi.fn<ProjectDiagramService['save']>(),
    remove: vi.fn<ProjectDiagramService['remove']>(),
  };
  const dialog = {
    prompt: vi.fn<DialogService['prompt']>(),
    confirmDeletion: vi.fn<DialogService['confirmDeletion']>(),
  };

  // La modale répond de façon asynchrone : on laisse la réponse arriver.
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  function setup(
    diagrams: ProjectDiagram[] = [DEPLOYMENT],
    kind: 'schemas' | 'uml' = 'schemas',
  ): void {
    vi.resetAllMocks();
    service.list.mockReturnValue(of(diagrams));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DialogService, useValue: dialog },
        { provide: ProjectDiagramService, useValue: service },
      ],
    });
    fixture = TestBed.createComponent(ProjectDiagrams);
    fixture.componentRef.setInput('projectId', 4);
    fixture.componentRef.setInput('kind', kind);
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

  // L'éditeur est chargé à la demande : le test rend lui-même son bloc différé.
  async function renderEditor(): Promise<DebugElement> {
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Complete);
    return fixture.debugElement.query(By.directive(DiagramEditor));
  }

  function openEditor(): Promise<DebugElement> {
    click('Ouvrir le schéma Déploiement');
    return renderEditor();
  }

  afterEach(() => vi.useRealTimers());

  it('liste les schémas du projet', () => {
    setup();

    expect(service.list).toHaveBeenCalledWith(4);
    expect(element().querySelector('.diagram h3')?.textContent).toBe('Déploiement');
    expect(element().textContent).toContain('Schéma vide');
  });

  it('crée un schéma par son nom et l’ouvre dans l’éditeur', async () => {
    setup([]);
    dialog.prompt.mockResolvedValue(' Déploiement ');
    service.create.mockReturnValue(of(DEPLOYMENT));

    click('Nouveau schéma');
    await settle();

    expect(service.create).toHaveBeenCalledWith(4, 'Déploiement', undefined);
    expect(await renderEditor()).not.toBeNull();
  });

  it('ne montre dans chaque rubrique que ses schémas', () => {
    setup([DEPLOYMENT, USE_CASES]);
    expect(element().querySelectorAll('.diagram')).toHaveLength(1);
    expect(element().querySelector('.diagram h3')?.textContent).toBe('Déploiement');

    TestBed.resetTestingModule();
    setup([DEPLOYMENT, USE_CASES], 'uml');
    expect(element().querySelectorAll('.diagram')).toHaveLength(1);
    expect(element().querySelector('.diagram h3')?.textContent).toBe('Boutique');
    expect(element().textContent).toContain('Cas d’utilisation');
  });

  it('crée un diagramme UML avec son type', async () => {
    setup([], 'uml');
    dialog.prompt.mockResolvedValue('Boutique');
    service.create.mockReturnValue(of(USE_CASES));

    click('Classes');
    await settle();

    expect(dialog.prompt).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Nouveau diagramme : classes' }),
    );
    expect(service.create).toHaveBeenCalledWith(4, 'Boutique', 'class');
    expect(element().querySelector('.diagram h3')?.textContent).toBe('Boutique');
  });

  it('crée un diagramme d’états-transitions', async () => {
    setup([], 'uml');
    dialog.prompt.mockResolvedValue('Commande');
    service.create.mockReturnValue(of(USE_CASES));

    click('États-transitions');
    await settle();

    expect(dialog.prompt).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Nouveau diagramme : états-transitions' }),
    );
    expect(service.create).toHaveBeenCalledWith(4, 'Commande', 'state');
  });

  it('enregistre le dessin une fois les modifications posées, avec la révision lue', async () => {
    setup();
    const editor = await openEditor();
    vi.useFakeTimers();
    service.save.mockReturnValue(of({ ...DEPLOYMENT, diagram: DRAWN, revision: 2 }));

    editor.triggerEventHandler('changed', EMPTY);
    editor.triggerEventHandler('changed', DRAWN);
    expect(service.save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(800);

    expect(service.save).toHaveBeenCalledExactlyOnceWith(7, DRAWN, 1);
  });

  it('enchaîne les enregistrements avec la révision rendue par le précédent', async () => {
    setup();
    const editor = await openEditor();
    vi.useFakeTimers();
    const first = new Subject<ProjectDiagram>();
    service.save.mockReturnValueOnce(first);
    service.save.mockReturnValue(of({ ...DEPLOYMENT, revision: 3 }));

    editor.triggerEventHandler('changed', DRAWN);
    vi.advanceTimersByTime(800);
    // Une modification arrive pendant l'envoi : elle attend sa fin.
    editor.triggerEventHandler('changed', EMPTY);
    vi.advanceTimersByTime(800);
    expect(service.save).toHaveBeenCalledTimes(1);

    first.next({ ...DEPLOYMENT, diagram: DRAWN, revision: 2 });

    expect(service.save).toHaveBeenLastCalledWith(7, EMPTY, 2);
  });

  it('enregistre tout de suite à la fermeture ce qui restait en attente', async () => {
    setup();
    const editor = await openEditor();
    service.save.mockReturnValue(of({ ...DEPLOYMENT, diagram: DRAWN, revision: 2 }));

    editor.triggerEventHandler('changed', DRAWN);
    editor.triggerEventHandler('closed', DRAWN);
    fixture.detectChanges();

    expect(service.save).toHaveBeenCalledExactlyOnceWith(7, DRAWN, 1);
    expect(fixture.debugElement.query(By.directive(DiagramEditor))).toBeNull();
  });

  it('n’enregistre rien quand le schéma est refermé sans modification', async () => {
    setup();
    const editor = await openEditor();

    editor.triggerEventHandler('closed', EMPTY);

    expect(service.save).not.toHaveBeenCalled();
  });

  it('affiche le refus de l’enregistrement', async () => {
    setup();
    const editor = await openEditor();
    service.save.mockReturnValue(
      throwError(() => new ApiError(409, ['Ce schéma a changé depuis son ouverture.'])),
    );

    editor.triggerEventHandler('closed', DRAWN);
    fixture.detectChanges();

    expect(element().textContent).toContain('Ce schéma a changé depuis son ouverture.');
  });

  it('renomme un schéma, et le supprime après confirmation', async () => {
    setup();
    dialog.prompt.mockResolvedValue('Architecture');
    service.rename.mockReturnValue(of({ ...DEPLOYMENT, name: 'Architecture' }));
    click('Renommer le schéma Déploiement');
    await settle();
    expect(service.rename).toHaveBeenCalledWith(7, 'Architecture');

    dialog.confirmDeletion.mockResolvedValue(true);
    service.remove.mockReturnValue(of(undefined));
    click('Supprimer le schéma Déploiement');
    await settle();
    expect(service.remove).toHaveBeenCalledWith(7);
  });
});
