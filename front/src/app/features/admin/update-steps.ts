import { UpdateOverview } from './update.service';

export type StepState = 'done' | 'running' | 'failed' | 'todo';

export interface UpdateStep {
  label: string;
  state: StepState;
}

// Étapes d'une mise à jour, dans l'ordre où le serveur les enchaîne. Les deux premières
// viennent de son service de mise à jour, les suivantes du script de déploiement.
const STEPS = [
  { key: 'request', label: 'Demande transmise au serveur' },
  { key: 'backup', label: 'Sauvegarde' },
  { key: 'fetch', label: 'Récupération de la version' },
  { key: 'build', label: 'Construction des images' },
  { key: 'migrate', label: 'Migrations de la base' },
  { key: 'restart', label: 'Redémarrage' },
  { key: 'health', label: 'Vérification que l’application répond' },
] as const;

type StepKey = (typeof STEPS)[number]['key'];

// Étape où se trouve la mise à jour décrite, et ce qu'elle y fait ; null quand aucune mise
// à jour n'est en cours, terminée ou interrompue en route.
function positionOf(overview: UpdateOverview): { key: StepKey; state: StepState } | null {
  if (overview.pending === 'update') {
    return { key: 'request', state: 'running' };
  }
  const status = overview.status;
  if (overview.pending !== null || !status) {
    return null;
  }
  if (status.state === 'succeeded') {
    return { key: 'health', state: 'done' };
  }
  // Une vérification, ou un refus du serveur, n'entame aucune étape.
  const started = status.step === 'backup' || status.step === 'deploy';
  if (!started || (status.state !== 'running' && status.state !== 'failed')) {
    return null;
  }
  // Un serveur qui ne détaille pas le déploiement en reste à sa première étape.
  const key = status.step === 'backup' ? 'backup' : (overview.deployStep ?? 'fetch');
  return { key, state: status.state === 'failed' ? 'failed' : 'running' };
}

// Les étapes de la mise à jour avec l'avancement de chacune ; null hors mise à jour.
export function updateSteps(overview: UpdateOverview | null): UpdateStep[] | null {
  const position = overview && positionOf(overview);
  if (!position) {
    return null;
  }
  const rank = STEPS.findIndex((step) => step.key === position.key);
  return STEPS.map((step, index) => ({
    label: step.label,
    state: index < rank ? 'done' : index > rank ? 'todo' : position.state,
  }));
}
