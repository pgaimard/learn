import { updateSteps } from './update-steps';
import { UpdateOverview, UpdateStatus } from './update.service';

const RUNNING: UpdateStatus = {
  state: 'running',
  step: 'deploy',
  current: 'v0.28.0',
  latest: 'v0.29.0',
  target: 'v0.29.0',
  at: '2026-11-28T17:31:48Z',
};

function overviewOf(changes: Partial<UpdateOverview> = {}): UpdateOverview {
  return { available: true, pending: null, status: RUNNING, deployStep: null, log: [], ...changes };
}

function states(overview: UpdateOverview): string {
  return (updateSteps(overview) ?? []).map((step) => step.state).join(' ');
}

describe('updateSteps', () => {
  it('avance d’une étape à l’autre au fil du déploiement', () => {
    expect(states(overviewOf({ deployStep: 'migrate' }))).toBe(
      'done done done done running todo todo',
    );
  });

  it('reste à la première étape du déploiement quand le serveur ne le détaille pas', () => {
    expect(states(overviewOf())).toBe('done done running todo todo todo todo');
  });

  it('marque l’étape où le déploiement a échoué', () => {
    const failed = overviewOf({ status: { ...RUNNING, state: 'failed' }, deployStep: 'health' });

    expect(states(failed)).toBe('done done done done done done failed');
  });

  it('ne montre aucune étape pour une vérification ou un refus du serveur', () => {
    const checked: UpdateStatus = { ...RUNNING, state: 'checked', step: 'check', target: null };

    expect(updateSteps(null)).toBeNull();
    expect(updateSteps(overviewOf({ status: checked }))).toBeNull();
    expect(updateSteps(overviewOf({ pending: 'check' }))).toBeNull();
    expect(
      updateSteps(overviewOf({ status: { ...RUNNING, state: 'failed', step: 'refused' } })),
    ).toBeNull();
  });
});
