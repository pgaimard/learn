// État écrit par le service de mise à jour du serveur (deploy/update.sh), lu ici sans
// lui faire confiance : ce qui ne ressemble pas à ce qu'il écrit est ignoré.
export const UPDATE_STATES = [
  'checked',
  'running',
  'succeeded',
  'failed',
] as const;
export const UPDATE_STEPS = ['check', 'refused', 'backup', 'deploy'] as const;

// Étapes du déploiement lui-même, écrites une à une par deploy/deploy.sh.
export const DEPLOY_STEPS = [
  'fetch',
  'build',
  'migrate',
  'restart',
  'health',
] as const;
export type DeployStep = (typeof DEPLOY_STEPS)[number];

export interface UpdateStatus {
  state: (typeof UPDATE_STATES)[number];
  step: (typeof UPDATE_STEPS)[number];
  // Version en service, dernière version publiée et version visée ; null si inconnue.
  current: string | null;
  latest: string | null;
  target: string | null;
  at: string;
}

export const VERSION_FORMAT = /^v\d+\.\d+\.\d+$/;

function versionOf(value: unknown): string | null {
  return typeof value === 'string' && VERSION_FORMAT.test(value) ? value : null;
}

function oneOf<Choice extends string>(
  choices: readonly Choice[],
  value: unknown,
): Choice | null {
  return choices.find((choice) => choice === value) ?? null;
}

// L'étape de déploiement que nomme ce texte, ou null s'il ne nomme aucune étape connue.
export function parseDeployStep(text: string): DeployStep | null {
  return oneOf(DEPLOY_STEPS, text.trim());
}

// L'état décrit par ce texte JSON, ou null s'il n'a pas la forme attendue.
export function parseUpdateStatus(text: string): UpdateStatus | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const fields = raw as Record<string, unknown>;
  const state = oneOf(UPDATE_STATES, fields['state']);
  const step = oneOf(UPDATE_STEPS, fields['step']);
  const at = fields['at'];
  if (
    !state ||
    !step ||
    typeof at !== 'string' ||
    Number.isNaN(Date.parse(at))
  ) {
    return null;
  }
  return {
    state,
    step,
    current: versionOf(fields['current']),
    latest: versionOf(fields['latest']),
    target: versionOf(fields['target']),
    at,
  };
}

// Vrai si la première version est strictement plus récente que la seconde.
export function isNewer(version: string, other: string): boolean {
  const [a, b] = [version, other].map((value) =>
    value.slice(1).split('.').map(Number),
  );
  const rank = a.findIndex((part, index) => part !== b[index]);
  return rank >= 0 && a[rank] > b[rank];
}
