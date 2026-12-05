import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { constants } from 'node:fs';
import { access, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Environment } from '../config/environment.js';
import {
  DeployStep,
  isNewer,
  parseDeployStep,
  parseUpdateStatus,
  UpdateStatus,
} from './update-status.js';

const LOG_LINES = 40;
const REQUESTS = ['check', 'update'] as const;
type UpdateRequest = (typeof REQUESTS)[number];

export interface UpdateOverview {
  // Faux là où le service de mise à jour n'est pas installé (poste de développement).
  available: boolean;
  // Demande déposée que le serveur n'a pas encore prise en charge.
  pending: UpdateRequest | null;
  status: UpdateStatus | null;
  // Où en est le déploiement, tant qu'il tourne ou s'il a échoué ; null sinon, ou si le
  // serveur ne le dit pas.
  deployStep: DeployStep | null;
  // Fin de la sortie de la dernière exécution, montrée après un échec.
  log: string[];
}

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

// Mise à jour de l'application. Rien n'est déployé d'ici : une demande est déposée dans
// le dossier d'échange, et le service du serveur (deploy/update.sh) décide et exécute.
@Injectable()
export class UpdatesService {
  private readonly directory: string | undefined;

  constructor(config: ConfigService<Environment, true>) {
    this.directory = config.get('UPDATE_DIR', { infer: true });
  }

  async overview(): Promise<UpdateOverview> {
    const requests = await this.requestsDirectory();
    if (!this.directory || !requests) {
      return {
        available: false,
        pending: null,
        status: null,
        deployStep: null,
        log: [],
      };
    }
    const [statusText, logText, progressText, waiting] = await Promise.all([
      readText(join(this.directory, 'status.json')),
      readText(join(this.directory, 'last.log')),
      readText(join(this.directory, 'progress')),
      readdir(requests),
    ]);
    const status = statusText === null ? null : parseUpdateStatus(statusText);
    return {
      available: true,
      pending: REQUESTS.find((request) => waiting.includes(request)) ?? null,
      status,
      deployStep:
        status?.step === 'deploy' && status.state !== 'succeeded'
          ? parseDeployStep(progressText ?? '')
          : null,
      log:
        status?.state === 'failed'
          ? (logText ?? '').trimEnd().split('\n').slice(-LOG_LINES)
          : [],
    };
  }

  async requestCheck(): Promise<void> {
    await this.assertIdle();
    await this.deposit('check', '');
  }

  // Seule la dernière version publiée se demande, et seulement si elle est plus récente.
  // Le serveur le revérifie de son côté.
  async requestUpdate(version: string): Promise<void> {
    const { status } = await this.assertIdle();
    if (
      !status?.current ||
      status.latest !== version ||
      !isNewer(version, status.current)
    ) {
      throw new BadRequestException(
        'Cette version n’est pas la dernière version publiée : vérifiez d’abord les mises à jour.',
      );
    }
    await this.deposit('update', `${version}\n`);
  }

  private async assertIdle(): Promise<UpdateOverview> {
    const overview = await this.overview();
    if (!overview.available) {
      throw new ServiceUnavailableException(
        'Le service de mise à jour n’est pas installé sur ce serveur.',
      );
    }
    if (overview.pending || overview.status?.state === 'running') {
      throw new ConflictException('Une demande est déjà en cours.');
    }
    return overview;
  }

  // Le fichier apparaît d'un coup sous son nom : le serveur ne lit jamais une demande à
  // moitié écrite. Un nom commençant par un point ne le réveille pas.
  private async deposit(
    request: UpdateRequest,
    content: string,
  ): Promise<void> {
    const requests = (await this.requestsDirectory()) as string;
    const draft = join(requests, `.${request}`);
    await writeFile(draft, content, { mode: 0o644 });
    await rename(draft, join(requests, request));
  }

  // Dossier des demandes, s'il existe et que l'application peut y écrire.
  private async requestsDirectory(): Promise<string | null> {
    if (!this.directory) {
      return null;
    }
    const requests = join(this.directory, 'requests');
    try {
      await access(requests, constants.W_OK);
      return requests;
    } catch {
      return null;
    }
  }
}
