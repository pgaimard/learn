import { NestExpressApplication } from '@nestjs/platform-express';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { UpdateOverview } from '../src/updates/updates.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

const PASSWORD = 'mot de passe long';

describe('Mise à jour depuis l’écran d’administration', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let directory: string;

  // Ce que le service du serveur écrirait.
  function writeStatus(status: object): void {
    writeFileSync(
      join(directory, 'status.json'),
      JSON.stringify({
        state: 'checked',
        step: 'check',
        current: 'v0.28.0',
        latest: 'v0.29.0',
        target: '',
        at: '2026-11-28T17:31:48Z',
        ...status,
      }),
    );
  }

  function requestFile(name: string): string {
    return join(directory, 'requests', name);
  }

  // Le serveur efface les demandes dès qu'il les lit.
  function clearRequests(): void {
    rmSync(join(directory, 'requests'), { recursive: true });
    mkdirSync(join(directory, 'requests'));
  }

  async function overview(): Promise<UpdateOverview> {
    return (await client('get', '/api/updates')).body as UpdateOverview;
  }

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'learn-test-update-'));
    mkdirSync(join(directory, 'requests'));
    process.env.UPDATE_DIR = directory;
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
  });

  afterAll(async () => {
    delete process.env.UPDATE_DIR;
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it('refuse un accès non authentifié', async () => {
    const server = app.getHttpServer();

    expect((await request(server).get('/api/updates')).status).toBe(401);
    expect((await request(server).post('/api/updates/check')).status).toBe(401);
    expect(
      (
        await request(server)
          .post('/api/updates')
          .send({ password: PASSWORD, version: 'v0.29.0' })
      ).status,
    ).toBe(401);
  });

  it('ne sait rien tant que le serveur n’a rien écrit', async () => {
    expect(await overview()).toEqual({
      available: true,
      pending: null,
      status: null,
      deployStep: null,
      log: [],
    });
  });

  it('dit où en est le déploiement tant qu’il tourne, et rien d’un reste plus ancien', async () => {
    const progress = join(directory, 'progress');
    writeFileSync(progress, 'migrate\n');

    writeStatus({ state: 'running', step: 'deploy', target: 'v0.29.0' });
    const running = await overview();
    writeStatus({ state: 'running', step: 'backup', target: 'v0.29.0' });
    const stale = await overview();
    writeStatus({ state: 'running', step: 'deploy', target: 'v0.29.0' });
    writeFileSync(progress, '<script>');
    const unknown = await overview();
    rmSync(progress);
    rmSync(join(directory, 'status.json'));

    expect(running.deployStep).toBe('migrate');
    expect(stale.deployStep).toBeNull();
    expect(unknown.deployStep).toBeNull();
  });

  it('dépose une demande de vérification, et en refuse une seconde tant qu’elle attend', async () => {
    const first = await client('post', '/api/updates/check');
    const second = await client('post', '/api/updates/check');

    expect(first.status).toBe(202);
    expect(existsSync(requestFile('check'))).toBe(true);
    expect((await overview()).pending).toBe('check');
    expect(second.status).toBe(409);
  });

  it('rend l’état écrit par le serveur, et ignore un état malformé', async () => {
    clearRequests();
    writeStatus({});
    const read = await overview();
    writeFileSync(join(directory, 'status.json'), '{"state":"piraté"}');
    const malformed = await overview();

    expect(read.status).toMatchObject({
      state: 'checked',
      current: 'v0.28.0',
      latest: 'v0.29.0',
      target: null,
    });
    expect(malformed.status).toBeNull();
  });

  it('refuse une mise à jour sans le bon mot de passe ou vers une autre version', async () => {
    writeStatus({});

    const wrongPassword = await client('post', '/api/updates').send({
      password: 'autre mot de passe',
      version: 'v0.29.0',
    });
    const otherVersion = await client('post', '/api/updates').send({
      password: PASSWORD,
      version: 'v0.30.0',
    });
    const malformed = await client('post', '/api/updates').send({
      password: PASSWORD,
      version: 'v0.29.0; rm -rf /',
    });

    expect(wrongPassword.status).toBe(403);
    expect(otherVersion.status).toBe(400);
    expect(malformed.status).toBe(400);
    expect(existsSync(requestFile('update'))).toBe(false);
  });

  it('refuse une mise à jour quand la version en service est déjà la dernière', async () => {
    writeStatus({ latest: 'v0.28.0' });

    const response = await client('post', '/api/updates').send({
      password: PASSWORD,
      version: 'v0.28.0',
    });

    expect(response.status).toBe(400);
  });

  it('dépose la demande de mise à jour vers la dernière version', async () => {
    writeStatus({});

    const response = await client('post', '/api/updates').send({
      password: PASSWORD,
      version: 'v0.29.0',
    });

    expect(response.status).toBe(202);
    expect(readFileSync(requestFile('update'), 'utf8')).toBe('v0.29.0\n');
    expect((await overview()).pending).toBe('update');
  });

  it('refuse toute demande pendant une mise à jour, puis montre la fin du journal d’un échec', async () => {
    clearRequests();
    writeStatus({ state: 'running', step: 'deploy', target: 'v0.29.0' });
    const during = await client('post', '/api/updates/check');
    writeStatus({ state: 'failed', step: 'deploy', target: 'v0.29.0' });
    writeFileSync(
      join(directory, 'last.log'),
      Array.from({ length: 60 }, (_, index) => `ligne ${index + 1}`).join('\n'),
    );
    const after = await overview();

    expect(during.status).toBe(409);
    expect(after.status?.state).toBe('failed');
    expect(after.log).toHaveLength(40);
    expect(after.log.at(-1)).toBe('ligne 60');
  });

  it('dit que la mise à jour n’est pas disponible sans dossier de demandes', async () => {
    rmSync(join(directory, 'requests'), { recursive: true });

    const read = await overview();
    const check = await client('post', '/api/updates/check');

    expect(read.available).toBe(false);
    expect(check.status).toBe(503);
  });
});
