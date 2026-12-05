import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { POLL_DELAY_MS, UpdatePanel } from './update-panel';
import { UpdateOverview, UpdateService, UpdateStatus } from './update.service';

const CHECKED: UpdateStatus = {
  state: 'checked',
  step: 'check',
  current: 'v0.28.0',
  latest: 'v0.29.0',
  target: null,
  at: '2026-11-28T17:31:48Z',
};

function overviewOf(changes: Partial<UpdateOverview> = {}): UpdateOverview {
  return { available: true, pending: null, status: CHECKED, deployStep: null, log: [], ...changes };
}

describe('UpdatePanel', () => {
  let fixture: ComponentFixture<UpdatePanel>;
  const service = {
    overview: vi.fn<UpdateService['overview']>(),
    check: vi.fn<UpdateService['check']>(),
    update: vi.fn<UpdateService['update']>(),
  };

  function setup(...overviews: UpdateOverview[]): void {
    service.overview.mockReset();
    overviews.forEach((overview) => service.overview.mockReturnValueOnce(of(overview)));
    service.check.mockReset().mockReturnValue(of(undefined));
    service.update.mockReset().mockReturnValue(of(undefined));
    TestBed.configureTestingModule({
      providers: [{ provide: UpdateService, useValue: service }],
    });
    fixture = TestBed.createComponent(UpdatePanel);
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function button(label: string): HTMLButtonElement | undefined {
    return Array.from(element().querySelectorAll('button')).find((candidate) =>
      candidate.textContent.includes(label),
    );
  }

  // Les étapes affichées : leur avancement, puis leur libellé tel qu'il est lu.
  function steps(): string[] {
    return Array.from(element().querySelectorAll('.step')).map(
      (step) =>
        `${/is-(\w+)/.exec(step.className)?.[1]} ${step.textContent.replace(/\s+/g, ' ').trim()}`,
    );
  }

  function submit(password: string): void {
    const field = element().querySelector('#update-password') as HTMLInputElement;
    field.value = password;
    field.dispatchEvent(new Event('input'));
    element().querySelector('form')?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('dit que la mise à jour n’est pas disponible sans service sur le serveur', () => {
    setup(overviewOf({ available: false, status: null }));

    expect(element().textContent).toContain('Non disponible sur cette installation');
    expect(element().querySelector('button')).toBeNull();
  });

  it('propose de vérifier tant qu’aucune vérification n’a été faite', () => {
    setup(overviewOf({ status: null }), overviewOf({ pending: 'check', status: null }));

    button('Vérifier les mises à jour')?.click();
    fixture.detectChanges();

    expect(service.check).toHaveBeenCalled();
    expect(element().textContent).toContain('Vérification en cours…');
    expect(element().querySelector('.progress .spinner')).not.toBeNull();
    expect(steps()).toEqual([]);
    expect(element().querySelector('button')).toBeNull();
  });

  it('dit que l’application est à jour quand aucune version plus récente n’existe', () => {
    setup(overviewOf({ status: { ...CHECKED, latest: 'v0.28.0' } }));

    expect(element().textContent).toContain('L’application est à jour.');
    expect(element().querySelector('#update-password')).toBeNull();
  });

  it('propose la nouvelle version et la demande avec le mot de passe', () => {
    setup(overviewOf(), overviewOf({ pending: 'update' }));

    submit('secret');

    expect(service.update).toHaveBeenCalledWith('secret', 'v0.29.0');
    expect(steps()[0]).toBe('running Demande transmise au serveur (en cours)');
    expect(
      steps()
        .slice(1)
        .every((step) => step.startsWith('todo ')),
    ).toBe(true);
  });

  it('ne demande rien sans mot de passe', () => {
    setup(overviewOf());

    submit('');

    expect(service.update).not.toHaveBeenCalled();
    expect(element().textContent).toContain('Le mot de passe est requis.');
  });

  it('relit l’état tant que la mise à jour tourne, même si l’application ne répond plus', () => {
    const running: UpdateStatus = {
      ...CHECKED,
      state: 'running',
      step: 'deploy',
      target: 'v0.29.0',
    };
    setup(overviewOf({ status: running, deployStep: 'restart' }));
    service.overview
      .mockReturnValueOnce(throwError(() => new ApiError(0, ['Serveur injoignable.'])))
      .mockReturnValueOnce(
        of(overviewOf({ status: { ...running, state: 'succeeded', current: 'v0.29.0' } })),
      );

    expect(steps()).toContain('done Construction des images (terminée)');
    expect(steps()).toContain('running Redémarrage (en cours)');
    expect(element().querySelector('.is-running .spinner')).not.toBeNull();
    vi.advanceTimersByTime(POLL_DELAY_MS);
    fixture.detectChanges();
    expect(element().textContent).toContain('L’application redémarre');
    expect(steps()).toContain('running Redémarrage (en cours)');
    vi.advanceTimersByTime(POLL_DELAY_MS);
    fixture.detectChanges();

    expect(element().textContent).toContain('Version v0.29.0 installée.');
    expect(steps().every((step) => step.startsWith('done '))).toBe(true);
    vi.advanceTimersByTime(POLL_DELAY_MS * 3);
    expect(service.overview).toHaveBeenCalledTimes(3);
  });

  it('montre la raison et la fin du journal après un échec', () => {
    setup(
      overviewOf({
        status: { ...CHECKED, state: 'failed', step: 'backup', target: 'v0.29.0' },
        log: ['rclone : stockage injoignable', 'La sauvegarde a échoué'],
      }),
    );

    expect(element().textContent).toContain('La sauvegarde a échoué : la mise à jour n’a pas été');
    expect(element().querySelector('.log')?.textContent).toContain('rclone : stockage injoignable');
    expect(steps()).toContain('failed Sauvegarde (échec)');
    expect(steps()).toContain('todo Récupération de la version (à venir)');
    expect(button('Mettre à jour vers v0.29.0')).toBeDefined();
  });

  it('affiche le refus de l’API', () => {
    setup(overviewOf());
    service.update.mockReturnValue(
      throwError(() => new ApiError(403, ['Mot de passe incorrect.'])),
    );

    submit('faux');

    expect(element().textContent).toContain('Mot de passe incorrect.');
  });
});
