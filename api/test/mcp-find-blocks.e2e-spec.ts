import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Course } from '../src/courses/course.entity.js';
import { markdownToContent } from '../src/courses/import/markdown-to-content.js';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';
import { saveCourse } from './save-course.js';

const COURSE = `## 1. Processus

Un processus est un programme en cours d'exécution.

> [!retenir]
> Un processus a un état.

### 1.1 États

> [!attention]
> Ne pas confondre prêt et élu.

> [!retenir]
> Trois états suffisent.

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
> > > [!retenir]
> > > Le quantum borne l'attente.
`;

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

describe('Serveur MCP : recherche et lecture ciblée de blocs', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let courseId: number;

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
        params: { name: 'find_blocks', arguments: {} },
      });

    expect(response.status).toBe(401);
  });

  it('trouve les encadrés d’une nature dans tout le cours, sans rien écrire', async () => {
    const before = await read();
    const [first, states] = (before.content.content ?? [])
      .filter((block) => block.type === 'heading')
      .map((block) => String(block.attrs?.['id']));

    const found = await call('find_blocks', {
      type: 'callout',
      kind: 'retenir',
    });

    expect(found.isError).toBeFalsy();
    expect(JSON.parse(found.content[0].text)).toEqual({
      course: courseId,
      revision: before.revision,
      type: 'callout',
      kind: 'retenir',
      count: 3,
      outsideSections: 0,
    });
    expect(found.content[1].text.split('\n')).toEqual([
      `cours · section ${first} · 1. Processus`,
      expect.stringMatching(
        /^\[bloc 2 · empreinte [0-9a-f]{8} · callout retenir\] > Un processus a un état\.$/,
      ),
      '',
      `cours · section ${states} · 1.1 États`,
      expect.stringMatching(
        /^\[bloc 2 · empreinte [0-9a-f]{8} · callout retenir\] > Trois états suffisent\.$/,
      ),
      '',
      'exercices · exercice exercice-1-tourniquet · corrige · Exercice 1 : tourniquet',
      expect.stringMatching(
        /^\[bloc 2 · empreinte [0-9a-f]{8} · callout retenir\] /,
      ),
    ]);
    expect((await read()).revision).toBe(before.revision);
  });

  it('donne un rang et une empreinte que delete_block accepte tels quels', async () => {
    const before = await read();
    const found = await call('find_blocks', {
      type: 'callout',
      kind: 'attention',
      document: 'cours',
    });
    const [place, line] = found.content[1].text.split('\n');
    const section = / section (\S+) /.exec(place)?.[1];
    const target = /^\[bloc (\d+) · empreinte ([0-9a-f]{8})/.exec(line);

    const deleted = await call('delete_block', {
      document: 'cours',
      section,
      revision: before.revision,
      block: Number(target?.[1]),
      fingerprint: target?.[2],
    });

    expect(deleted.isError).toBeFalsy();
    const after = await call('find_blocks', { type: 'callout' });
    expect(JSON.parse(after.content[0].text)).toMatchObject({ count: 3 });
  });

  it('ne lit que les blocs d’une plage de rangs, sans changer leur rang', async () => {
    const where = {
      document: 'cours',
      section: String(
        (await read()).content.content?.find(
          (block) => block.type === 'heading',
        )?.attrs?.['id'],
      ),
    };
    const all = await call('read_blocks', where);
    const preview = await call('read_blocks', { ...where, preview: true });

    const one = await call('read_blocks', { ...where, from: 2, to: 2 });
    const tail = await call('read_blocks', {
      ...where,
      from: 3,
      preview: true,
    });
    const head = await call('read_blocks', { ...where, to: 2 });

    expect(JSON.parse(one.content[0].text)).toEqual({
      ...(JSON.parse(all.content[0].text) as object),
      total: all.content.length - 1,
    });
    expect(one.content.slice(1)).toEqual([all.content[2]]);
    expect(one.content[1].text).toMatch(/^\[bloc 2 · /);
    expect(tail.content[1].text.split('\n')).toEqual(
      preview.content[1].text.split('\n').slice(2),
    );
    expect(head.content.slice(1)).toEqual(all.content.slice(1, 3));
  });

  it('refuse une plage de rangs inversée ou hors du conteneur', async () => {
    const where = {
      document: 'cours',
      section: String(
        (await read()).content.content?.find(
          (block) => block.type === 'heading',
        )?.attrs?.['id'],
      ),
    };
    const { length } = (await call('read_blocks', where)).content;

    const reversed = await call('read_blocks', { ...where, from: 2, to: 1 });
    const beyond = await call('read_blocks', { ...where, from: 99 });
    const zero = await call('read_blocks', { ...where, from: 0 });

    expect(reversed.isError).toBe(true);
    expect(reversed.content[0].text).toContain(
      '« from » ne dépasse pas « to »',
    );
    expect(beyond.isError).toBe(true);
    expect(beyond.content[0].text).toBe(
      `Il n’y a pas de bloc 99 ici : ${length - 1} bloc(s).`,
    );
    expect(zero.isError).toBe(true);
  });

  it('répond sans liste quand rien ne correspond, et refuse une entrée invalide', async () => {
    const none = await call('find_blocks', { type: 'table' });
    const unknownType = await call('find_blocks', { type: 'heading' });
    const noSheet = await call('find_blocks', {
      type: 'callout',
      document: 'fiche',
    });

    expect(none.content).toHaveLength(1);
    expect(JSON.parse(none.content[0].text)).toMatchObject({ count: 0 });
    expect(unknownType.isError).toBe(true);
    expect(noSheet.isError).toBe(true);
    expect(noSheet.content[0].text).toContain('fiche de révision');
  });
});
