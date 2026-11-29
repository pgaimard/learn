import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { Course } from '../src/courses/course.entity.js';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import { UploadedImage } from '../src/mcp/course-writer.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

const REDUCED = '> (diaporama de 2 étapes, non rendu ici)';

describe('Serveur MCP : diaporamas réduits à la lecture', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let courseId: number;
  let section: string;
  let slideshow: string;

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

  async function upload(alt: string): Promise<string> {
    const uploaded = await call('upload_course_image', {
      svg: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
      alt,
    });
    return (JSON.parse(uploaded.content[0].text) as UploadedImage).markdown;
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
      title: 'Le processeur',
    });
    courseId = (created.body as Course).id;
    const access = await client('post', '/api/ai-access').send({
      password: 'mot de passe long',
    });
    token = (access.body as GeneratedAiAccess).token;
    slideshow = [
      '> [!diaporama] Exécution',
      '>',
      `> ${await upload('État initial')}`,
      '>',
      '> Le compteur ordinal contient une adresse.',
      '>',
      `> ${await upload('Lecture')}`,
      '>',
      '> La mémoire répond.',
    ].join('\n');
    const written = await call('insert_section', {
      document: 'cours',
      revision: (await read()).revision,
      markdown: `## 1. Cycle\n\nTexte.\n\n${slideshow}\n`,
    });
    expect(written.isError).toBeUndefined();
    section = String((await read()).content.content?.[0].attrs?.['id']);
  });

  afterAll(async () => {
    await app.close();
  });

  it('réduit un diaporama dans la lecture d’un document, et le signale', async () => {
    const reduced = await call('read_course_document', { document: 'cours' });
    const whole = await call('read_course_document', {
      document: 'cours',
      slideshows: true,
    });

    expect(reduced.content[1].text).toBe(
      `## 1. Cycle\n\nTexte.\n\n> [!diaporama] Exécution\n>\n${REDUCED}\n`,
    );
    expect(
      (JSON.parse(reduced.content[0].text) as { losses: string[] }).losses,
    ).toEqual([expect.stringContaining('relire avec « slideshows »')]);
    expect(whole.content[1].text).toBe(
      `## 1. Cycle\n\nTexte.\n\n${slideshow}\n`,
    );
    expect(
      (JSON.parse(whole.content[0].text) as { losses: string[] }).losses,
    ).toEqual([]);
  });

  it('le réduit aussi dans la lecture par blocs, sauf demande ou aperçu', async () => {
    const where = { document: 'cours', section };

    const reduced = await call('read_blocks', where);
    const whole = await call('read_blocks', { ...where, slideshows: true });
    const preview = await call('read_blocks', { ...where, preview: true });

    expect(reduced.content[2].text).toMatch(
      /^\[bloc 2 · empreinte [0-9a-f]{8} · slideshow\]\n\[perte : contenu d’un diaporama/,
    );
    expect(reduced.content[2].text).toContain(REDUCED);
    expect(whole.content[2].text).toMatch(
      /^\[bloc 2 · empreinte [0-9a-f]{8} · slideshow\]\n\n> \[!diaporama\] Exécution\n>\n> !\[État initial\]/,
    );
    expect(preview.content[1].text.split('\n')[1]).toMatch(
      /^\[bloc 2 · empreinte [0-9a-f]{8} · slideshow\] > \[!diaporama\] Exécution$/,
    );
  });

  it('refuse de réécrire une section à partir de sa lecture réduite', async () => {
    const before = await read();
    const reduced = await call('read_course_document', {
      document: 'cours',
      section,
    });

    const rewritten = await call('replace_section', {
      document: 'cours',
      section,
      revision: before.revision,
      markdown: reduced.content[1].text,
    });

    expect(rewritten.isError).toBe(true);
    expect(rewritten.content[0].text).toMatch(/diaporama/);
    expect(await read()).toEqual(before);
  });
});
