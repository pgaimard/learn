import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DialogService } from '../dialog/dialog.service';
import { ApiError } from '../http/api-error';
import { ObjectVersion, ObjectVersionService } from './object-version.service';
import { ObjectVersionsPage } from './object-versions-page';
import { VersionKind } from './version-target';

const VERSIONS: ObjectVersion[] = [
  { id: 3, origin: 'package', label: 'ps', createdAt: '2026-11-20T09:30:00Z', restorable: true },
  { id: 1, origin: 'ai', label: 'ps', createdAt: '2026-11-18T14:00:00Z', restorable: false },
];

describe('ObjectVersionsPage', () => {
  let fixture: ComponentFixture<ObjectVersionsPage>;
  let navigate: ReturnType<typeof vi.spyOn>;
  const versionService = {
    list: vi.fn<ObjectVersionService['list']>(),
    restore: vi.fn<ObjectVersionService['restore']>(),
  };
  const confirm = vi.fn<DialogService['confirm']>();

  function setup(kind: VersionKind, inputs: Record<string, string>, versions = VERSIONS): void {
    versionService.list.mockReset().mockReturnValue(of(versions));
    versionService.restore.mockReset().mockReturnValue(of({}));
    confirm.mockReset().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ObjectVersionService, useValue: versionService },
        { provide: DialogService, useValue: { confirm } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(ObjectVersionsPage);
    fixture.componentRef.setInput('kind', kind);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function restoreFirst(): Promise<void> {
    element().querySelector<HTMLButtonElement>('.versions button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('liste les versions d’une commande, la création par l’IA sans restauration', () => {
    setup('command', { id: '2', commandId: '9' });

    const rows = Array.from(element().querySelectorAll('.versions li'));
    expect(versionService.list).toHaveBeenCalledWith('/api/tools/2/commands/9/snapshots');
    expect(rows[0].textContent).toContain('Avant le remplacement par un import');
    expect(rows[0].querySelector('button')).not.toBeNull();
    expect(rows[1].textContent).toContain('Création par l’IA');
    expect(rows[1].querySelector('button')).toBeNull();
  });

  it('le dit quand il n’y a aucune version précédente', () => {
    setup('tool', { id: '2' }, []);

    expect(versionService.list).toHaveBeenCalledWith('/api/tools/2/snapshots');
    expect(element().textContent).toContain('Aucune version précédente.');
  });

  it('restaure un terme après confirmation, puis y revient', async () => {
    setup('term', { id: '4', code: 'UTC502' });

    await restoreFirst();

    expect(versionService.restore).toHaveBeenCalledWith('/api/terms/4/snapshots', 3);
    expect(navigate).toHaveBeenCalledWith(['/ue', 'UTC502', 'termes', '4'], {
      queryParams: undefined,
    });
  });

  it('restaure un document de projet, puis y revient', async () => {
    setup('project-note', { id: '7', projectId: '2' });

    await restoreFirst();

    expect(versionService.restore).toHaveBeenCalledWith('/api/project-notes/7/snapshots', 3);
    expect(navigate).toHaveBeenCalledWith(['/modelisation', '2', 'documents', '7'], {
      queryParams: undefined,
    });
  });

  it('restaure le modèle de données d’un projet, puis revient au projet', async () => {
    setup('project-model', { id: '2' });

    await restoreFirst();

    expect(versionService.restore).toHaveBeenCalledWith('/api/projects/2/model/snapshots', 3);
    expect(navigate).toHaveBeenCalledWith(['/modelisation', '2'], { queryParams: undefined });
  });

  it('restaure un schéma de projet, puis revient au projet', async () => {
    setup('project-diagram', { id: '5', projectId: '2' });

    await restoreFirst();

    expect(versionService.restore).toHaveBeenCalledWith('/api/project-diagrams/5/snapshots', 3);
    expect(navigate).toHaveBeenCalledWith(['/modelisation', '2'], { queryParams: undefined });
  });

  it('revient à la commande ouverte dans son outil après une restauration', async () => {
    setup('command', { id: '2', commandId: '9' });

    await restoreFirst();

    expect(navigate).toHaveBeenCalledWith(['/outils', '2'], {
      queryParams: { volet: 'commandes', commande: '9' },
    });
  });

  it('ne restaure rien si la confirmation est refusée', async () => {
    setup('term', { id: '4', code: 'UTC502' });
    confirm.mockResolvedValue(false);

    await restoreFirst();

    expect(versionService.restore).not.toHaveBeenCalled();
  });

  it('affiche le refus de l’API et reste sur la liste', async () => {
    setup('term', { id: '4', code: 'UTC502' });
    versionService.restore.mockReturnValue(
      throwError(() => new ApiError(404, ['Cette version n’existe pas.'])),
    );

    await restoreFirst();

    expect(element().textContent).toContain('Cette version n’existe pas.');
    expect(navigate).not.toHaveBeenCalled();
  });
});
