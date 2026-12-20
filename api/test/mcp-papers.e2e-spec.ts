import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { PaperReading } from '../src/assessments/papers/papers.service.js';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

const TEST = `> [!qcm] Processus
>
> 1. Que garde le contexte ?
>    - [x] Ses registres
>    - [ ] Son code source
>
>    Voir le cours.

> [!exercice] Ordonnancement
>
> Déroulez le tourniquet.
>
> > [!corrige]
> > P1, P2, P1.

> [!exercice] Pagination
>
> Traduisez l’adresse.
>
> > [!corrige]
> > Cadre 4.
`;

interface ToolResult {
  isError?: boolean;
  content: { type: string; text?: string }[];
}

interface About {
  state: string;
  grade: number | null;
  comment: string | null;
  parts: { key: string; score: number | null }[];
}

function aboutOf(result: ToolResult): About {
  return JSON.parse(result.content[0].text ?? '') as About;
}

describe('Serveur MCP : correction d’une copie', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let test: number;
  let paper: number;

  async function call(name: string, args: object = {}): Promise<ToolResult> {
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

  async function stored(): Promise<PaperReading> {
    return (await client('get', `/api/assessment-papers/${paper}`))
      .body as PaperReading;
  }

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    url = new URL(`http://127.0.0.1:${port}/api/mcp`);
    const access = await client('post', '/api/ai-access').send({
      password: 'mot de passe long',
    });
    token = (access.body as GeneratedAiAccess).token;
    await client('post', '/api/ues').send({ code: 'UTC502', title: 'Système' });
  });

  // Une copie rendue : QCM juste, premier exercice rédigé, second laissé vide.
  beforeEach(async () => {
    await app.get(DataSource).query('DELETE FROM assessments');
    const created = await call('create_test', {
      ue: 'UTC502',
      title: 'Test 1',
      markdown: TEST,
      points: [4, 4, 2],
    });
    test = (JSON.parse(created.content[0].text ?? '') as { test: number }).test;
    const started = await client('post', `/api/assessments/${test}/papers`);
    paper = (started.body as PaperReading).id;
    const answers = `/api/assessment-papers/${paper}/answers`;
    await client('put', `${answers}/qcm-1`).send({ checked: [[true, false]] });
    await client('put', `${answers}/ordonnancement`).send({
      answer: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Ordre : P1, P1, P2.' }],
          },
        ],
      },
    });
  });

  async function submit(): Promise<void> {
    const path = `/api/assessment-papers/${paper}/submit`;
    expect((await client('post', path)).status).toBe(200);
  }

  it('lit une copie : énoncés, corrigés, réponses numérotées, cases cochées', async () => {
    await submit();

    const result = await call('read_test_paper', { paper });

    expect(aboutOf(result)).toMatchObject({
      state: 'submitted',
      grade: null,
      comment: null,
      parts: [
        { key: 'qcm-1', score: 4 },
        { key: 'ordonnancement', score: null },
        { key: 'pagination', score: null },
      ],
    });
    const markdown = result.content[1].text ?? '';
    expect(markdown).toContain('- [x] Ses registres (attendu)');
    expect(markdown).toContain('Déroulez le tourniquet.');
    expect(markdown).toContain('P1, P2, P1.');
    expect(markdown).toContain('<!-- bloc 1 -->\nOrdre : P1, P1, P2.');
    expect(markdown).toContain('### Réponse\n\nSans réponse.');
  });

  it('corrige une copie : annotations, points, commentaire, puis note sur 20', async () => {
    await submit();

    const result = await call('correct_test_paper', {
      paper,
      answers: [
        {
          key: 'ordonnancement',
          corrections: [{ after: 1, markdown: 'P2 passe **avant**.' }],
          mistakes: [{ quote: 'P1, P1', style: 'underline' }],
          points: 1.5,
        },
        { key: 'pagination', points: 0 },
      ],
      comment: 'La **pagination** est à revoir.',
    });

    expect(result.isError).toBeFalsy();
    expect(aboutOf(result)).toMatchObject({
      grade: 11,
      comment: 'La **pagination** est à revoir.',
    });
    expect(result.content[1].text).toContain('<u>P1, P1</u>');
    const { parts, comment } = await stored();
    expect(JSON.stringify(parts[1].answer)).not.toContain('mistake');
    expect(JSON.stringify(parts[1].correction)).toContain('"author":"ai"');
    expect(JSON.stringify(comment)).toContain('pagination');
    const listed = await call('list_tests', { ue: 'UTC502' });
    expect(listed.content[0].text).toContain('"grade": 11');
  });

  it('garde ce qu’un nouvel appel ne donne pas', async () => {
    await submit();
    await call('correct_test_paper', {
      paper,
      answers: [{ key: 'ordonnancement', points: 3 }],
      comment: 'Premier commentaire.',
    });

    const result = await call('correct_test_paper', {
      paper,
      answers: [
        {
          key: 'ordonnancement',
          corrections: [{ after: 1, markdown: 'À revoir.' }],
        },
      ],
    });

    expect(aboutOf(result)).toMatchObject({
      grade: null,
      comment: 'Premier commentaire.',
      parts: [{ score: 4 }, { score: 3 }, { score: null }],
    });
  });

  it('refuse une copie en cours', async () => {
    const result = await call('correct_test_paper', {
      paper,
      comment: 'Trop tôt.',
    });

    expect(result.isError).toBe(true);
    expect((await stored()).comment).toBeNull();
  });

  it('refuse un QCM, une clé inconnue, trop de points, une annotation sans réponse, ou rien', async () => {
    await submit();
    const one = [{ after: 1, markdown: 'Correction.' }];

    for (const args of [
      { answers: [{ key: 'qcm-1', points: 4 }] },
      { answers: [{ key: 'inconnu', points: 1 }] },
      { answers: [{ key: 'ordonnancement', points: 4.25 }] },
      { answers: [{ key: 'ordonnancement', points: 1.1 }] },
      { answers: [{ key: 'pagination', corrections: one }] },
      {
        answers: [
          {
            key: 'ordonnancement',
            mistakes: [{ quote: 'absent', style: 'highlight' }],
          },
        ],
      },
      {},
    ]) {
      const result = await call('correct_test_paper', { paper, ...args });
      expect(result.isError).toBe(true);
    }
  });

  it('n’enregistre rien quand un des exercices est refusé', async () => {
    await submit();

    const result = await call('correct_test_paper', {
      paper,
      answers: [
        { key: 'ordonnancement', points: 3 },
        { key: 'pagination', points: 9 },
      ],
      comment: 'Perdu.',
    });

    expect(result.isError).toBe(true);
    const { parts, comment } = await stored();
    expect(parts[1].score).toBeNull();
    expect(comment).toBeNull();
  });

  it('ne connaît pas une copie absente', async () => {
    expect((await call('read_test_paper', { paper: 99999 })).isError).toBe(
      true,
    );
  });
});
