import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { Course } from '../src/courses/course.entity.js';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';
import { saveCourse } from './save-course.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

function paragraph(text: string): object {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

const EXERCISES = {
  type: 'doc',
  content: [
    {
      type: 'exercise',
      attrs: { title: 'Trame ARP', key: 'trame-arp' },
      content: [
        { type: 'exerciseStatement', content: [paragraph('Décodez.')] },
        { type: 'exerciseSolution', content: [paragraph('Requête ARP.')] },
      ],
    },
    {
      type: 'quiz',
      attrs: { title: 'Couches' },
      content: [
        {
          type: 'quizQuestion',
          content: [
            { type: 'quizPrompt', content: [paragraph('ARP relie quoi ?')] },
            {
              type: 'quizChoice',
              attrs: { correct: true },
              content: [{ type: 'text', text: 'IP et MAC' }],
            },
            {
              type: 'quizChoice',
              attrs: { correct: false },
              content: [{ type: 'text', text: 'IP et nom' }],
            },
            { type: 'quizExplanation', content: [paragraph('Voir le cours.')] },
          ],
        },
      ],
    },
  ],
};

interface Content {
  type: string;
  text?: string;
  data?: string;
  mimeType?: string;
}

interface ToolResult {
  isError?: boolean;
  content: Content[];
}

interface Listing {
  exercises: {
    key: string;
    kind?: string;
    removed?: boolean;
    answers: { id: number; state: string; score: number | null }[];
  }[];
}

describe('Serveur MCP : réponses aux exercices et images', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let courseId: number;
  let imageSrc: string;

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

  async function listing(): Promise<Listing> {
    const result = await call('list_exercise_answers', { course: courseId });
    return JSON.parse(result.content[0].text ?? '') as Listing;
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

    await client('post', '/api/ues').send({ code: 'RSX101', title: 'Réseaux' });
    const course = await client('post', '/api/ues/RSX101/courses').send({
      title: 'ARP',
    });
    courseId = (course.body as Course).id;
    await saveCourse(client, courseId, { exercisesContent: EXERCISES });
    const image = await client(
      'post',
      `/api/courses/${courseId}/images`,
    ).attach('file', PNG, 'trame.png');
    imageSrc = (image.body as { src: string }).src;

    const base = `/api/courses/${courseId}/exercises`;
    await client('post', `${base}/trame-arp/attempts`).send({
      kind: 'exercise',
      answer: {
        type: 'doc',
        content: [
          paragraph('C’est une requête ARP.'),
          {
            type: 'figure',
            attrs: { src: imageSrc, alt: 'Capture de la trame' },
            content: [{ type: 'text', text: 'Trame relevée' }],
          },
        ],
      },
    });
    await client('put', `${base}/trame-arp/draft`).send({
      answer: { type: 'doc', content: [paragraph('Nouvel essai.')] },
    });
    await client('post', `${base}/qcm-1/attempts`).send({
      kind: 'quiz',
      score: 0,
      maxScore: 1,
      checked: [[false, true]],
    });
    await client('put', `${base}/ancien/draft`).send({
      answer: { type: 'doc', content: [paragraph('Exercice retiré.')] },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('liste les réponses de chaque exercice et de chaque QCM, brouillons compris', async () => {
    const { exercises } = await listing();

    expect(exercises.map(({ key, kind }) => [key, kind])).toEqual([
      ['trame-arp', 'exercise'],
      ['qcm-1', 'quiz'],
      ['ancien', undefined],
    ]);
    expect(exercises[0].answers.map((answer) => answer.state).sort()).toEqual([
      'draft',
      'submitted',
    ]);
    expect(exercises[1].answers[0]).toMatchObject({
      state: 'submitted',
      score: 0,
    });
    expect(exercises[2].removed).toBe(true);
  });

  it('rend une réponse en Markdown, avec l’adresse de ses images', async () => {
    const submitted = (await listing()).exercises[0].answers.find(
      (answer) => answer.state === 'submitted',
    );

    const result = await call('read_exercise_answer', {
      answer: submitted?.id,
    });

    expect(JSON.parse(result.content[0].text ?? '')).toMatchObject({
      course: courseId,
      exercise: 'trame-arp',
      title: 'Trame ARP',
      kind: 'exercise',
      state: 'submitted',
    });
    expect(result.content[1].text).toContain('C’est une requête ARP.');
    expect(result.content[1].text).toContain(imageSrc);
  });

  it('rend un QCM avec les cases cochées et les choix attendus', async () => {
    const { id } = (await listing()).exercises[1].answers[0];

    const result = await call('read_exercise_answer', { answer: id });

    expect(result.content[1].text).toContain('ARP relie quoi ?');
    expect(result.content[1].text).toContain('- [ ] IP et MAC (attendu)');
    expect(result.content[1].text).toContain('- [x] IP et nom');
  });

  it('ne connaît pas une réponse absente', async () => {
    const result = await call('read_exercise_answer', { answer: 99999 });

    expect(result.isError).toBe(true);
  });

  it('donne à voir une image PNG, et le code d’un SVG', async () => {
    const svg = await client('post', `/api/courses/${courseId}/images`).attach(
      'file',
      Buffer.from(SVG),
      'schema.svg',
    );

    const png = await call('view_image', { address: imageSrc });
    const drawn = await call('view_image', {
      address: (svg.body as { src: string }).src,
    });

    expect(JSON.parse(png.content[0].text ?? '')).toMatchObject({
      mimeType: 'image/png',
      size: PNG.length,
    });
    expect(png.content[1]).toEqual({
      type: 'image',
      mimeType: 'image/png',
      data: PNG.toString('base64'),
    });
    expect(drawn.content[1].type).toBe('text');
    expect(drawn.content[1].text).toContain('<svg');
  });

  it('refuse une adresse qui n’est pas celle d’une image, et une image inconnue', async () => {
    const outside = await call('view_image', { address: '/api/courses/1' });
    const traversal = await call('view_image', {
      address: `/api/courses/${courseId}/images/../../../etc/passwd`,
    });
    const unknown = await call('view_image', {
      address: `/api/courses/${courseId}/images/99999`,
    });

    expect(outside.isError).toBe(true);
    expect(traversal.isError).toBe(true);
    expect(unknown.isError).toBe(true);
  });
});
