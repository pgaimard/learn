import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  AssessmentReading,
  AssessmentSummary,
} from '../src/assessments/assessments.service.js';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

const MARKDOWN = `## Première partie

> [!qcm] Processus
>
> 1. Que garde le contexte d'un processus ?
>    - [x] Ses registres
>    - [ ] Son code source
>
>    Voir le chapitre 1.

> [!exercice] Ordonnancement
>
> Déroulez le tourniquet.
>
> > [!corrige]
> > P1, P2, P1.
`;

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

describe('Tests d’une UE', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;

  async function call(name: string, args: object): Promise<ToolResult> {
    const mcp = new Client({ name: 'essai', version: '1.0.0' });
    await mcp.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { 'X-API-Key': token } },
      }),
    );
    try {
      return (await mcp.callTool({
        name,
        arguments: { ...args },
      })) as ToolResult;
    } finally {
      await mcp.close();
    }
  }

  async function createTest(args: object = {}): Promise<number> {
    const result = await call('create_test', {
      ue: 'UTC502',
      title: 'Test 1',
      markdown: MARKDOWN,
      points: [4, 6],
      ...args,
    });
    expect(result.isError).toBeFalsy();
    return (JSON.parse(result.content[0].text) as { test: number }).test;
  }

  async function list(): Promise<AssessmentSummary[]> {
    const response = await client('get', '/api/ues/UTC502/assessments');
    expect(response.status).toBe(200);
    return response.body as AssessmentSummary[];
  }

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    url = new URL(`http://127.0.0.1:${port}/api/mcp`);
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    const access = await client('post', '/api/ai-access').send({
      password: 'mot de passe long',
    });
    token = (access.body as GeneratedAiAccess).token;
    await client('post', '/api/ues').send({ code: 'UTC502', title: 'Système' });
  });

  // Une seule connexion pour toute la suite : leur nombre est limité.
  beforeEach(async () => {
    await app.get(DataSource).query('DELETE FROM assessments');
  });

  afterAll(async () => {
    await app.close();
  });

  it('exige une session', async () => {
    const server = app.getHttpServer();

    for (const response of [
      await request(server).get('/api/ues/UTC502/assessments'),
      await request(server).get('/api/assessments/1'),
      await request(server).delete('/api/assessments/1'),
    ]) {
      expect(response.status).toBe(401);
    }
  });

  it('crée un test par le connecteur, listé et lu dans l’application', async () => {
    const id = await createTest();

    expect(await list()).toEqual([
      expect.objectContaining({
        id,
        title: 'Test 1',
        quizCount: 1,
        exerciseCount: 1,
        totalPoints: 10,
      }),
    ]);
    const response = await client('get', `/api/assessments/${id}`);
    const test = response.body as AssessmentReading;
    expect(test.ue).toEqual({ code: 'UTC502', title: 'Système' });
    expect(test.parts).toEqual([
      { key: 'qcm-1', kind: 'quiz', title: 'Processus', points: 4 },
      {
        key: 'ordonnancement',
        kind: 'exercise',
        title: 'Ordonnancement',
        points: 6,
      },
    ]);
  });

  it('rend un test au connecteur, avec ses corrigés et ses points', async () => {
    const id = await createTest();

    const listed = await call('list_tests', { ue: 'UTC502' });
    const read = await call('read_test', { test: id });

    expect(JSON.parse(listed.content[0].text)).toEqual([
      expect.objectContaining({ test: id, title: 'Test 1' }),
    ]);
    expect(JSON.parse(read.content[0].text)).toMatchObject({
      test: id,
      ue: 'UTC502',
      totalPoints: 10,
      losses: [],
    });
    expect(read.content[1].text).toContain('- [x] Ses registres');
    expect(read.content[1].text).toContain('P1, P2, P1.');
  });

  it('crée un test vide, puis pose son contenu', async () => {
    const id = await createTest({ markdown: undefined, points: undefined });
    expect((await list())[0]).toMatchObject({ quizCount: 0, totalPoints: 0 });
    expect((await call('read_test', { test: id })).isError).toBe(true);

    const result = await call('set_test_content', {
      test: id,
      title: 'Test complet',
      markdown: MARKDOWN,
      points: [5, 15],
    });

    expect(result.isError).toBeFalsy();
    expect((await list())[0]).toMatchObject({
      title: 'Test complet',
      totalPoints: 20,
    });
  });

  it('refuse un contenu invalide sans créer de test', async () => {
    for (const args of [
      { points: [4] },
      { points: undefined },
      { markdown: 'Rien à faire.', points: [1] },
      {
        markdown: `${MARKDOWN}\n![Trame](/api/courses/1/images/1)\n`,
        points: [4, 6],
      },
      { ue: 'ABSENTE' },
    ]) {
      const result = await call('create_test', {
        ue: 'UTC502',
        title: 'Test',
        markdown: MARKDOWN,
        points: [4, 6],
        ...args,
      });
      expect(result.isError).toBe(true);
    }
    expect(await list()).toEqual([]);
  });

  it('ne connaît ni un test ni une UE absents', async () => {
    for (const path of [
      '/api/assessments/999',
      '/api/assessments/abc',
      '/api/ues/ABSENTE/assessments',
    ]) {
      expect((await client('get', path)).status).toBe(404);
    }
  });

  it('supprime un test, et garde l’UE qui en a un', async () => {
    const id = await createTest();
    expect((await client('delete', '/api/ues/UTC502')).status).toBe(409);

    expect((await client('delete', `/api/assessments/${id}`)).status).toBe(204);

    expect(await list()).toEqual([]);
    expect((await client('get', `/api/assessments/${id}`)).status).toBe(404);
    expect((await client('delete', '/api/ues/UTC502')).status).toBe(204);
  });
});
