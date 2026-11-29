import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ContentNode } from '../src/courses/content/content-node.js';
import { contentToMarkdown } from '../src/courses/content/content-to-markdown.js';
import { Course } from '../src/courses/course.entity.js';
import { markdownToContent } from '../src/courses/import/markdown-to-content.js';
import { SnapshotSummary } from '../src/courses/snapshots/course-snapshots.service.js';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';
import { saveCourse } from './save-course.js';

const COURSE = `## 1. Processus

Un processus est un programe en cours d'exécution.

> [!retenir]
> À retirer.

### 1.1 États

- Prêt
- Élu

> [!retenir]
> À retirer aussi.

## 2. Ordonnancement

Texte de la seconde section.
`;

const EXERCISES = `> [!exercice] Exercice 1 : tourniquet
>
> Énoncé.
>
> > [!corrige]
> > Premier point.
> >
> > Second point.
`;

const EXERCISE = 'exercice-1-tourniquet';

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

interface Target {
  block: number;
  fingerprint: string;
}

describe('Serveur MCP : retouches par lot', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let courseId: number;
  let sections: string[];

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
        arguments: { course: courseId, ...args },
      })) as ToolResult;
    } finally {
      await mcp.close();
    }
  }

  async function read(): Promise<Course> {
    return (await client('get', `/api/courses/${courseId}`)).body as Course;
  }

  async function snapshots(): Promise<SnapshotSummary[]> {
    return (await client('get', `/api/courses/${courseId}/snapshots`))
      .body as SnapshotSummary[];
  }

  function markdownOf(document: ContentNode | null): string {
    return contentToMarkdown(document ?? { type: 'doc' }).markdown;
  }

  // Rang et empreinte des blocs, tels que read_blocks les annonce en aperçu.
  async function targetsOf(where: object): Promise<Target[]> {
    const result = await call('read_blocks', { ...where, preview: true });
    return result.content[1].text.split('\n').map((line) => {
      const heading = /^\[bloc (\d+) · empreinte ([0-9a-f]{8})/.exec(line);
      return { block: Number(heading?.[1]), fingerprint: String(heading?.[2]) };
    });
  }

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    url = new URL(`http://127.0.0.1:${port}/api/mcp`);
    await client('post', '/api/ues').send({
      code: 'UTC502',
      title: 'Systèmes',
    });
    const created = await client('post', '/api/ues/UTC502/courses').send({
      title: 'Les processus',
    });
    courseId = (created.body as Course).id;
    await saveCourse(client, courseId, {
      content: markdownToContent(COURSE).document,
      exercisesContent: markdownToContent(EXERCISES).document,
    });
    const access = await client('post', '/api/ai-access').send({
      password: 'mot de passe long',
    });
    token = (access.body as GeneratedAiAccess).token;
    sections = ((await read()).content.content ?? [])
      .filter((block) => block.type === 'heading')
      .map((block) => String(block.attrs?.['id']));
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse tout appel sans jeton', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'edit_blocks', arguments: {} },
      });

    expect(response.status).toBe(401);
  });

  it('n’écrit rien si une seule opération est refusée, et dit laquelle', async () => {
    const before = await read();
    const kept = await snapshots();
    const [first, states] = sections;
    const [, callout] = await targetsOf({ document: 'cours', section: first });

    const result = await call('edit_blocks', {
      document: 'cours',
      revision: before.revision,
      operations: [
        { op: 'delete', section: first, ...callout },
        { op: 'delete', section: states, block: 2, fingerprint: '00000000' },
      ],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(
      /^Opération 2 : L’empreinte « 00000000 » n’est pas celle du bloc 2\./,
    );
    expect(await read()).toEqual(before);
    expect(await snapshots()).toEqual(kept);
  });

  it('refuse un lot mal formé ou qui vise deux documents', async () => {
    const { revision } = await read();
    const [first] = sections;
    const attempts: [object[], string][] = [
      [[{ op: 'delete', section: first, block: 1 }], '« fingerprint »'],
      [
        [{ op: 'replace', section: first, block: 1, fingerprint: 'abcdef01' }],
        '« markdown »',
      ],
      [
        [{ op: 'insert', section: first, after: 1, markdown: 'Texte.\n' }],
        '« after » et « fingerprint » ensemble',
      ],
      [
        [
          { op: 'insert', section: first, markdown: 'Texte.\n' },
          { op: 'insert', exercise: EXERCISE, markdown: 'Texte.\n' },
        ],
        'un seul document',
      ],
      [[{ op: 'insert', markdown: 'Texte.\n' }], 'Opération 1 : Donnez'],
    ];

    for (const [operations, message] of attempts) {
      const result = await call('edit_blocks', {
        document: 'cours',
        revision,
        operations,
      });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(message);
    }
    const empty = await call('edit_blocks', {
      document: 'cours',
      revision,
      operations: [],
    });
    expect(empty.isError).toBe(true);
    expect((await read()).revision).toBe(revision);
  });

  it('applique tout le lot en une révision et une seule version gardée', async () => {
    const before = await read();
    const kept = await snapshots();
    const [first, states] = sections;
    const inFirst = await targetsOf({ document: 'cours', section: first });
    const inStates = await targetsOf({ document: 'cours', section: states });

    const result = await call('edit_blocks', {
      document: 'cours',
      revision: before.revision,
      operations: [
        {
          op: 'replace',
          section: first,
          ...inFirst[0],
          markdown: "Un processus est un programme en cours d'exécution.\n",
        },
        { op: 'delete', section: first, ...inFirst[1] },
        { op: 'delete', section: states, ...inStates[1] },
        {
          op: 'insert',
          section: states,
          after: inStates[0].block,
          fingerprint: inStates[0].fingerprint,
          markdown: 'Et bloqué.\n',
        },
      ],
    });
    const after = await read();
    const now = await snapshots();

    expect(result.isError).toBeUndefined();
    expect(markdownOf(after.content)).toBe(
      COURSE.replace('programe', 'programme')
        .replace('> [!retenir]\n> À retirer.\n\n', '')
        .replace('\n> [!retenir]\n> À retirer aussi.\n', '')
        .replace('- Élu\n', '- Élu\n\nEt bloqué.\n'),
    );
    expect(after.revision).toBe(before.revision + 1);
    expect(after.exercisesContent).toEqual(before.exercisesContent);
    expect(now).toHaveLength(kept.length + 1);
    expect(now[0]).toMatchObject({ origin: 'ai', revision: before.revision });
    expect(JSON.parse(result.content[0].text)).toEqual({
      course: courseId,
      document: 'cours',
      revision: after.revision,
      operations: 4,
    });
    const [firstPlace, statesPlace] = result.content[1].text.split('\n\n');
    expect(firstPlace.split('\n')[0]).toBe(`section ${first}`);
    expect(firstPlace.split('\n').slice(1)).toEqual(
      (
        await call('read_blocks', {
          document: 'cours',
          section: first,
          preview: true,
        })
      ).content[1].text.split('\n'),
    );
    expect(statesPlace.split('\n')).toHaveLength(3);
  });

  it('retouche le corrigé d’un exercice sans donner de document', async () => {
    const before = await read();
    const [firstPoint, second] = await targetsOf({ exercise: EXERCISE });

    const result = await call('edit_blocks', {
      revision: before.revision,
      operations: [
        { op: 'delete', exercise: EXERCISE, ...firstPoint },
        {
          op: 'replace',
          exercise: EXERCISE,
          ...second,
          markdown: 'Seul point.\n',
        },
      ],
    });
    const after = await read();

    expect(result.isError).toBeUndefined();
    expect(markdownOf(after.exercisesContent)).toBe(
      EXERCISES.replace('> > Premier point.\n> >\n', '').replace(
        'Second point.',
        'Seul point.',
      ),
    );
    expect(after.content).toEqual(before.content);
    expect(result.content[1].text.split('\n')[0]).toBe(
      `exercice ${EXERCISE} · corrige`,
    );
  });

  it('refuse un lot sur une révision dépassée', async () => {
    const { revision } = await read();
    const [target] = await targetsOf({
      document: 'cours',
      section: sections[2],
    });

    const result = await call('edit_blocks', {
      document: 'cours',
      revision: revision - 1,
      operations: [{ op: 'delete', section: sections[2], ...target }],
    });

    expect(result.isError).toBe(true);
    expect((await read()).revision).toBe(revision);
  });
});
