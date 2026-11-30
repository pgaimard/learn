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

  // Ce qu'une écriture rend : la révision, et une ligne par bloc du conteneur.
  function writtenOf(result: ToolResult): {
    about: Record<string, unknown>;
    revision: number;
    blocks: ReadBlock[];
    lines: string[];
  } {
    const about = JSON.parse(result.content[0].text) as Record<string, unknown>;
    const lines = result.content[1].text.split('\n');
    return {
      about,
      revision: Number(about['revision']),
      lines,
      blocks: lines.map((line) => {
        const heading = /^\[bloc (\d+) · empreinte ([0-9a-f]{8})/.exec(line);
        return {
          rank: Number(heading?.[1]),
          fingerprint: String(heading?.[2]),
        };
      }),
    };
  }

  function asTarget(block: ReadBlock): { block: number; fingerprint: string } {
    return { block: block.rank, fingerprint: block.fingerprint };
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
    const written = writtenOf(result);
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
    expect(written.about).toEqual({
      course: courseId,
      document: 'cours',
      section,
      revision: before.revision + 1,
    });
    expect(written.blocks).toEqual(await blocksOf(where));
    expect(written.blocks[0].fingerprint).not.toBe(first.fingerprint);
    expect(written.lines[0]).toMatch(
      /^\[bloc 1 · empreinte [0-9a-f]{8} · paragraph\] Un processus est un programme en cours d'exécution\.$/,
    );
    expect(written.lines[2]).toMatch(
      /· heading · non retouchable\] ### 1\.1 États$/,
    );
    expect(snapshots[0]).toMatchObject({
      origin: 'ai',
      revision: before.revision,
    });
  });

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
    const { blocks, revision } = writtenOf(inserted);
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

  it('crée un schéma sans positions, le rend placé, puis le retouche par opérations', async () => {
    const where = { document: 'cours', section };
    const draft = {
      version: 1,
      mode: 'free',
      nodes: [
        { id: 'client', shape: 'rounded', text: 'Client' },
        { id: 'serveur', shape: 'rectangle', text: 'Serveur' },
      ],
      edges: [{ id: 'appel', source: 'client', target: 'serveur' }],
    };

    const inserted = await write('insert_block', {
      ...where,
      markdown: `\`\`\`schema Figure 1 : appel\n${JSON.stringify(draft)}\n\`\`\`\n`,
    });
    const created = writtenOf(inserted);
    const edited = await call('edit_diagram', {
      ...where,
      revision: created.revision,
      ...asTarget(created.blocks[0]),
      operations: [
        { op: 'add_node', id: 'base', shape: 'cylinder', text: 'Base' },
        { op: 'add_edge', source: 'serveur', target: 'base', label: 'lit' },
        { op: 'update_node', id: 'client', color: 'blue' },
      ],
    });
    const blocks = (await read()).content.content ?? [];
    const diagram = blocks.find((block) => block.type === 'diagram');
    const stored = diagram?.attrs?.['diagram'] as {
      nodes: Record<string, unknown>[];
      edges: Record<string, unknown>[];
    };

    expect(inserted.isError).toBeUndefined();
    expect(created.lines[0]).toMatch(/diagram\] ```schema Figure 1 : appel$/);
    expect(edited.isError).toBeUndefined();
    expect(diagram?.content).toEqual([
      { type: 'text', text: 'Figure 1 : appel' },
    ]);
    expect(stored.nodes.map((node) => node['id'])).toEqual([
      'client',
      'serveur',
      'base',
    ]);
    expect(stored.nodes.every((node) => typeof node['x'] === 'number')).toBe(
      true,
    );
    expect(stored.nodes[0]).toMatchObject({ color: 'blue' });
    expect(stored.edges.at(-1)).toMatchObject({
      id: 'edge-1',
      source: 'serveur',
      target: 'base',
      label: 'lit',
    });

    const after = writtenOf(edited);
    const refused = await call('edit_diagram', {
      ...where,
      revision: after.revision,
      ...asTarget(after.blocks[1]),
      operations: [{ op: 'remove_node', id: 'client' }],
    });
    const invalid = await call('edit_diagram', {
      ...where,
      revision: after.revision,
      ...asTarget(after.blocks[0]),
      operations: [{ op: 'add_edge', source: 'client', target: 'absent' }],
    });
    await call('delete_block', {
      ...where,
      revision: after.revision,
      ...asTarget(after.blocks[0]),
    });

    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain('n’est pas un schéma');
    expect(invalid.isError).toBe(true);
    expect(invalid.content[0].text).toContain('forme absente du schéma');
  });

  it('ne rend d’un long bloc que le début de sa première ligne', async () => {
    const where = { document: 'cours', section };
    const long = 'mot '.repeat(60).trim();

    const inserted = await write('insert_block', {
      ...where,
      markdown: `${long}\n\nSecond paragraphe.\n`,
    });
    const { blocks, lines, revision } = writtenOf(inserted);
    await call('delete_block', { ...where, revision, ...asTarget(blocks[1]) });
    const { revision: next } = await read();
    await call('delete_block', {
      ...where,
      revision: next,
      ...asTarget(blocks[0]),
    });

    expect(lines[0]).toMatch(
      new RegExp(`paragraph\\] ${long.slice(0, 100)}…$`),
    );
    expect(lines[1]).toMatch(/paragraph\] Second paragraphe\.$/);
    expect(inserted.content[1].text).not.toContain(long);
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
    expect(JSON.parse(result.content[0].text)).toEqual({
      course: courseId,
      document: 'exercices',
      exercise: EXERCISE,
      part: 'corrige',
      revision: expect.any(Number) as number,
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
