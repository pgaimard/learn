import {
  isNewer,
  parseDeployStep,
  parseUpdateStatus,
} from './update-status.js';

const STATUS = {
  state: 'checked',
  step: 'check',
  current: 'v0.28.0',
  latest: 'v0.29.0',
  target: '',
  at: '2026-11-28T17:31:48Z',
};

describe('parseUpdateStatus', () => {
  it('lit un état écrit par le service du serveur', () => {
    expect(parseUpdateStatus(JSON.stringify(STATUS))).toEqual({
      ...STATUS,
      target: null,
    });
  });

  it('ignore une version qui n’a pas la forme v1.2.3', () => {
    const status = parseUpdateStatus(
      JSON.stringify({ ...STATUS, latest: '<script>', current: 'main' }),
    );

    expect(status).toMatchObject({ latest: null, current: null });
  });

  it.each([
    ['un texte qui n’est pas du JSON', 'pas du json'],
    ['une valeur qui n’est pas un objet', '"texte"'],
    ['un état inconnu', JSON.stringify({ ...STATUS, state: 'autre' })],
    ['une étape inconnue', JSON.stringify({ ...STATUS, step: 'autre' })],
    ['une date illisible', JSON.stringify({ ...STATUS, at: 'hier' })],
  ])('rend null pour %s', (_case, text) => {
    expect(parseUpdateStatus(text)).toBeNull();
  });
});

describe('parseDeployStep', () => {
  it('lit l’étape écrite par le script de déploiement', () => {
    expect(parseDeployStep('build\n')).toBe('build');
  });

  it('rend null pour un texte qui ne nomme aucune étape', () => {
    expect(parseDeployStep('')).toBeNull();
    expect(parseDeployStep('build && rm')).toBeNull();
  });
});

describe('isNewer', () => {
  it.each([
    ['v0.10.0', 'v0.9.0', true],
    ['v1.0.0', 'v0.99.99', true],
    ['v0.28.1', 'v0.28.0', true],
    ['v0.28.0', 'v0.28.0', false],
    ['v0.9.0', 'v0.10.0', false],
  ])('%s plus récente que %s : %s', (version, other, expected) => {
    expect(isNewer(version, other)).toBe(expected);
  });
});
