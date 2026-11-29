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
import { BlockWriteResult } from '../src/mcp/course-writer.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';
import { saveCourse } from './save-course.js';

const COURSE = `## 1. Processus

Un processus est un programe en cours d'exécution.

Il a un état.

### 1.1 États

- Prêt
- Élu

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

interface ReadBlock {
  rank: number;
  fingerprint: string;
}

describe('Serveur MCP : retouches par bloc', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let courseId: number;
  let section: string;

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

  function markdownOf(document: ContentNode | null): string {
    return contentToMarkdown(document ?? { type: 'doc' }).markdown;
  }

  // Rang et empreinte des blocs, tels que read_blocks les annonce.
  async function blocksOf(where: object): Promise<ReadBlock[]> {
    const result = await call('read_blocks', where);
    return result.content.slice(1).map(({ text }) => {
      const heading = /^\[bloc (\d+) · empreinte ([0-9a-f]{8})/.exec(text);
      return { rank: Number(heading?.[1]), fingerprint: String(heading?.[2]) };
    });
  }

  // Retouche à la révision courante.
  async function write(name: string, args: object): Promise<ToolResult> {
    const { revision } = await read();
    return call(name, { revision, ...args });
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
    const heading = (await read()).content.content?.[0];
    section = String(heading?.attrs?.['id']);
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
        params: { name: 'delete_block', arguments: {} },
      });

    expect(response.status).toBe(401);
  });

  it('corrige un bloc sans toucher aux autres, et garde l’état d’avant', async () => {
    const before = await read();
    const where = { document: 'cours', section };
    const [first] = await blocksOf(where);

    const result = await write('replace_block', {
      ...where,
      block: first.rank,
      fingerprint: first.fingerprint,
      markdown: "Un processus est un programme en cours d'exécution.\n",
    });
    const after = await read();
    const written = JSON.parse(result.content[0].text) as BlockWriteResult;
    const snapshots = (
      await client('get', `/api/courses/${courseId}/snapshots`)
    ).body as SnapshotSummary[];

    expect(result.isError).toBeUndefined();
    expect(markdownOf(after.content)).toBe(
      COURSE.replace('programe', 'programme'),
    );
    expect(after.content.content?.slice(2)).toEqual(
      before.content.content?.slice(2),
    );
    expect(after.exercisesContent).toEqual(before.exercisesContent);
    expect(written.revision).toBe(before.revision + 1);
    expect(written.blocks).toEqual(await blocksOf(where).then(withTypes));
    expect(written.blocks[0].fingerprint).not.toBe(first.fingerprint);
    expect(snapshots[0]).toMatchObject({
      origin: 'ai',
      revision: before.revision,
    });
  });

  // Les blocs rendus par une écriture portent aussi leur type.
  function withTypes(blocks: ReadBlock[]): object[] {
    return blocks.map((block) => expect.objectContaining(block) as object);
  }

  it('insère puis supprime un bloc, en enchaînant sur les blocs rendus', async () => {
    const where = { document: 'cours', section };
    const before = await read();
    const [, second] = await blocksOf(where);

    const inserted = await write('insert_block', {
      ...where,
      after: second.rank,
      fingerprint: second.fingerprint,
      markdown: 'Bloc de passage.\n',
    });
    const { blocks, revision } = JSON.parse(
      inserted.content[0].text,
    ) as BlockWriteResult;
    const during = await read();
    const removed = await call('delete_block', {
      ...where,
      revision,
      block: blocks[2].rank,
      fingerprint: blocks[2].fingerprint,
    });

    expect(markdownOf(during.content)).toContain(
      'Il a un état.\n\nBloc de passage.\n\n### 1.1 États',
    );
    expect(removed.isError).toBeUndefined();
    expect((await read()).content).toEqual(before.content);
  });

  it('retouche le corrigé d’un exercice sans toucher à son énoncé', async () => {
    const where = { exercise: EXERCISE };
    const [, second] = await blocksOf(where);

    const result = await write('replace_block', {
      ...where,
      block: second.rank,
      fingerprint: second.fingerprint,
      markdown: 'Second point, précisé.\n',
    });

    expect(result.isError).toBeUndefined();
    expect(markdownOf((await read()).exercisesContent)).toBe(
      EXERCISES.replace('Second point.', 'Second point, précisé.'),
    );
    expect(JSON.parse(result.content[0].text)).toMatchObject({
      document: 'exercices',
      exercises: [{ key: EXERCISE, title: 'Exercice 1 : tourniquet' }],
    });
  });

  it('refuse une empreinte qui n’est pas celle du bloc', async () => {
    const where = { document: 'cours', section };
    const before = await read();
    const [first, second] = await blocksOf(where);

    const result = await write('delete_block', {
      ...where,
      block: first.rank,
      fingerprint: second.fingerprint,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      `L’empreinte « ${second.fingerprint} » n’est pas celle du bloc 1.`,
    );
    expect(await read()).toEqual(before);
  });

  it('refuse de retoucher un titre, de poser un titre, ou une insertion mal désignée', async () => {
    const where = { document: 'cours', section };
    const before = await read();
    const [first, , heading] = await blocksOf(where);

    const onHeading = await write('delete_block', {
      ...where,
      block: heading.rank,
      fingerprint: heading.fingerprint,
    });
    const newHeading = await write('replace_block', {
      ...where,
      block: first.rank,
      fingerprint: first.fingerprint,
      markdown: '## Autre section\n',
    });
    const halfTarget = await write('insert_block', {
      ...where,
      after: first.rank,
      markdown: 'Texte.\n',
    });

    expect(onHeading.content[0].text).toContain(
      'ne se retouche pas comme un bloc',
    );
    expect(newHeading.content[0].text).toContain(
      'ni titre, ni QCM, ni exercice',
    );
    expect(halfTarget.content[0].text).toContain('se donnent ensemble');
    expect(
      [onHeading, newHeading, halfTarget].every((result) => result.isError),
    ).toBe(true);
    expect(await read()).toEqual(before);
  });

  it('refuse une révision dépassée ou un cours ouvert dans l’éditeur', async () => {
    const where = { document: 'cours', section };
    const before = await read();
    const [first] = await blocksOf(where);
    const retouch = {
      ...where,
      block: first.rank,
      fingerprint: first.fingerprint,
    };

    const stale = await call('delete_block', {
      ...retouch,
      revision: before.revision - 1,
    });
    await client('put', `/api/courses/${courseId}/editing`);
    const editing = await call('delete_block', {
      ...retouch,
      revision: before.revision,
    });
    await client('delete', `/api/courses/${courseId}/editing`);

    expect(stale.content[0].text).toContain('modifié depuis son ouverture');
    expect(editing.content[0].text).toContain('ouvert dans l’éditeur');
    expect(stale.isError && editing.isError).toBe(true);
    expect((await read()).content).toEqual(before.content);
  });
});
