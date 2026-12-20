import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { readFileSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { markdownToContent } from '../src/courses/import/markdown-to-content.js';
import { ErrorResponse } from '../src/common/http-error.filter.js';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
import { CourseOutline } from '../src/mcp/course-reader.service.js';
import { AiAccessStatus } from '../src/mcp/ai-access.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';
import { saveCourse } from './save-course.js';

const INITIALIZE = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'essai', version: '1.0.0' },
  },
};

const COURSE = `## 1. Processus

Un **processus** est un programme en cours d'exécution.

### 1.1 États

- Prêt
- Élu

## 2. Ordonnancement

Texte de la seconde section.
`;

const EXERCISES = `## 1. Exercices

> [!exercice] Exercice 1 : tourniquet
>
> Énoncé.
>
> > [!corrige]
> > Corrigé.
`;

const COMMANDS = readFileSync(
  new URL('../../contracts/commandes.example.json', import.meta.url),
  'utf8',
);

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

describe('Serveur MCP', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let url: URL;
  let token: string;
  let courseId: number;

  async function generate(password = 'mot de passe long'): Promise<string> {
    const response = await client('post', '/api/ai-access').send({ password });
    expect(response.status).toBe(201);
    return (response.body as GeneratedAiAccess).token;
  }

  async function status(): Promise<AiAccessStatus | null> {
    const response = await client('get', '/api/ai-access');
    return (response.body as { access: AiAccessStatus | null }).access;
  }

  // Requête brute au point d'entrée, comme en envoie le connecteur.
  function post(sentToken?: string): request.Test {
    const sent = request(app.getHttpServer())
      .post('/api/mcp')
      .set('Accept', 'application/json, text/event-stream');
    if (sentToken !== undefined) {
      void sent.set('X-API-Key', sentToken);
    }
    return sent.send(INITIALIZE);
  }

  // Vrai client MCP, celui du SDK, branché sur l'API en écoute.
  async function withMcp<T>(work: (mcp: Client) => Promise<T>): Promise<T> {
    const mcp = new Client({ name: 'essai', version: '1.0.0' });
    await mcp.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { 'X-API-Key': token } },
      }),
    );
    try {
      return await work(mcp);
    } finally {
      await mcp.close();
    }
  }

  async function call(name: string, args: object = {}): Promise<ToolResult> {
    return withMcp(
      (mcp) =>
        mcp.callTool({ name, arguments: { ...args } }) as Promise<ToolResult>,
    );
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
    courseId = (created.body as { id: number }).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse la gestion du jeton sans session', async () => {
    const server = app.getHttpServer();

    const read = await request(server).get('/api/ai-access');
    const created = await request(server)
      .post('/api/ai-access')
      .send({ password: 'mot de passe long' });
    const removed = await request(server).delete('/api/ai-access');

    expect([read.status, created.status, removed.status]).toEqual([
      401, 401, 401,
    ]);
  });

  it('n’a aucun jeton au départ et refuse alors tout appel', async () => {
    expect(await status()).toBeNull();
    expect((await post('learn_inconnu')).status).toBe(401);
  });

  it('ne crée un jeton que sur confirmation du mot de passe', async () => {
    const wrong = await client('post', '/api/ai-access').send({
      password: 'mauvais',
    });
    const missing = await client('post', '/api/ai-access').send({});

    expect(wrong.status).toBe(403);
    expect((wrong.body as ErrorResponse).messages).toEqual([
      'Mot de passe incorrect.',
    ]);
    expect(missing.status).toBe(400);
    expect(await status()).toBeNull();
  });

  it('crée un jeton montré une seule fois, dont seule l’empreinte est enregistrée', async () => {
    token = await generate();

    expect(token).toMatch(/^learn_[\w-]{43}$/);
    expect(await status()).toEqual({
      createdAt: expect.any(String) as string,
      lastUsedAt: null,
    });
    const stored = await app
      .get(DataSource)
      .query<object[]>('SELECT * FROM ai_access_tokens');
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it('refuse un appel sans jeton, avec un mauvais jeton ou avec la seule session', async () => {
    const anonymous = await post();
    const wrong = await post(`${token}x`);
    const withSession = await client('post', '/api/mcp').send(INITIALIZE);

    expect([anonymous.status, wrong.status, withSession.status]).toEqual([
      401, 401, 401,
    ]);
    expect((await status())?.lastUsedAt).toBeNull();
  });

  it('ne donne au jeton aucun accès au reste de l’API', async () => {
    const server = app.getHttpServer();
    const ues = await request(server).get('/api/ues').set('X-API-Key', token);
    const access = await request(server)
      .delete('/api/ai-access')
      .set('X-API-Key', token);
    const exported = await request(server)
      .get('/api/exports')
      .set('X-API-Key', token);

    expect([ues.status, access.status, exported.status]).toEqual([
      401, 401, 401,
    ]);
  });

  it('n’accepte que les requêtes POST', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/mcp')
      .set('X-API-Key', token);

    expect(response.status).toBe(405);
    expect(response.get('Allow')).toBe('POST');
  });

  it('annonce ses outils à un client MCP, en distinguant lectures et écritures', async () => {
    const { tools } = await withMcp((mcp) => mcp.listTools());

    expect(tools.map((tool) => tool.name)).toEqual([
      'list_ues',
      'list_courses',
      'get_course_outline',
      'read_course_document',
      'read_blocks',
      'find_blocks',
      'read_content_format',
      'list_terms',
      'read_term',
      'list_tools',
      'read_tool',
      'read_commands',
      'list_exercise_answers',
      'read_exercise_answer',
      'correct_exercise_answer',
      'view_image',
      'search',
      'list_projects',
      'read_project',
      'read_project_document',
      'read_project_attachment',
      'read_project_diagram',
      'read_project_model',
      'read_project_mld',
      'replace_section',
      'insert_section',
      'delete_section',
      'replace_block',
      'insert_block',
      'delete_block',
      'edit_diagram',
      'edit_blocks',
      'create_course',
      'set_course_document',
      'add_exercises',
      'set_exercise_solution',
      'upload_course_image',
      'create_term',
      'update_term',
      'create_tool',
      'update_tool',
      'create_command',
      'update_command',
      'create_project',
      'update_project',
      'create_project_document',
      'set_project_document',
      'create_project_diagram',
      'edit_project_diagram',
      'edit_project_model',
      'list_tests',
      'read_test',
      'create_test',
      'set_test_content',
      'read_test_paper',
      'correct_test_paper',
      'read_test_review',
      'write_test_review',
      'upload_test_image',
      'request_upload',
    ]);
    expect(
      tools
        .filter((tool) => !tool.annotations?.readOnlyHint)
        .map((tool) => [tool.name, tool.annotations?.destructiveHint]),
    ).toEqual([
      ['correct_exercise_answer', true],
      ['replace_section', true],
      ['insert_section', false],
      ['delete_section', true],
      ['replace_block', true],
      ['insert_block', false],
      ['delete_block', true],
      ['edit_diagram', true],
      ['edit_blocks', true],
      ['create_course', false],
      ['set_course_document', true],
      ['add_exercises', false],
      ['set_exercise_solution', true],
      ['upload_course_image', false],
      ['create_term', false],
      ['update_term', true],
      ['create_tool', false],
      ['update_tool', true],
      ['create_command', false],
      ['update_command', true],
      ['create_project', false],
      ['update_project', true],
      ['create_project_document', false],
      ['set_project_document', true],
      ['create_project_diagram', false],
      ['edit_project_diagram', true],
      ['edit_project_model', true],
      ['create_test', false],
      ['set_test_content', true],
      ['correct_test_paper', true],
      ['write_test_review', true],
      ['upload_test_image', false],
      ['request_upload', false],
    ]);
    expect((await status())?.lastUsedAt).toEqual(expect.any(String));
  });

  it('liste les UE puis les cours d’une UE', async () => {
    const ues = await call('list_ues');
    const courses = await call('list_courses', { ue: 'UTC502' });

    expect(JSON.parse(ues.content[0].text)).toEqual([
      {
        code: 'UTC502',
        title: 'Systèmes',
        description: '',
        counts: { courses: 1, terms: 0, files: 0 },
      },
    ]);
    expect(JSON.parse(courses.content[0].text)).toEqual([
      {
        id: expect.any(Number) as number,
        title: 'Les processus',
        position: 1,
        sectionCount: 0,
        updatedAt: expect.any(String) as string,
      },
    ]);
  });

  it('donne le plan d’un cours, document par document, avec sa révision', async () => {
    const saved = await saveCourse(client, courseId, {
      content: markdownToContent(COURSE).document,
      exercisesContent: markdownToContent(EXERCISES).document,
    });
    expect(saved.status).toBe(200);

    const outline = await call('get_course_outline', { course: courseId });

    expect(JSON.parse(outline.content[0].text)).toEqual({
      id: courseId,
      ue: 'UTC502',
      title: 'Les processus',
      revision: 2,
      updatedAt: expect.any(String) as string,
      documents: {
        cours: {
          sections: [
            {
              id: expect.stringMatching(/^[a-z0-9]{8}$/) as string,
              level: 2,
              title: '1. Processus',
            },
            {
              id: expect.stringMatching(/^[a-z0-9]{8}$/) as string,
              level: 3,
              title: '1.1 États',
            },
            {
              id: expect.stringMatching(/^[a-z0-9]{8}$/) as string,
              level: 2,
              title: '2. Ordonnancement',
            },
          ],
        },
        fiche: null,
        exercices: {
          sections: [
            {
              id: expect.stringMatching(/^[a-z0-9]{8}$/) as string,
              level: 2,
              title: '1. Exercices',
            },
          ],
          exercises: [
            { key: 'exercice-1-tourniquet', title: 'Exercice 1 : tourniquet' },
          ],
        },
      },
    });
  });

  it('rend un document en Markdown, en entier ou une seule section', async () => {
    const whole = await call('read_course_document', {
      course: courseId,
      document: 'cours',
    });
    const outline = await call('get_course_outline', { course: courseId });
    const firstSection = (JSON.parse(outline.content[0].text) as CourseOutline)
      .documents.cours?.sections[0].id;
    const section = await call('read_course_document', {
      course: courseId,
      document: 'cours',
      section: firstSection,
    });
    const exercises = await call('read_course_document', {
      course: courseId,
      document: 'exercices',
    });

    expect(whole.content[1].text).toBe(COURSE);
    expect(JSON.parse(whole.content[0].text)).toEqual({
      course: courseId,
      document: 'cours',
      revision: 2,
      losses: [],
    });
    expect(section.content[1].text).toBe(
      COURSE.slice(0, COURSE.indexOf('## 2.')).trimEnd() + '\n',
    );
    expect(JSON.parse(section.content[0].text)).toMatchObject({
      section: { id: firstSection, level: 2, title: '1. Processus' },
    });
    expect(exercises.content[1].text).toBe(EXERCISES);
  });

  it('ne rend que le plan du document demandé', async () => {
    const whole = await call('get_course_outline', { course: courseId });
    const only = await call('get_course_outline', {
      course: courseId,
      document: 'cours',
    });
    const unknown = await call('get_course_outline', {
      course: courseId,
      document: 'annexe',
    });

    const { documents, ...about } = JSON.parse(
      whole.content[0].text,
    ) as CourseOutline;
    expect(Object.keys(documents)).toEqual(['cours', 'fiche', 'exercices']);
    expect(JSON.parse(only.content[0].text)).toEqual({
      ...about,
      documents: { cours: documents.cours },
    });
    expect(unknown.isError).toBe(true);
  });

  it('rend les blocs d’une section ou d’un corrigé, avec rang et empreinte', async () => {
    const outline = await call('get_course_outline', { course: courseId });
    const firstSection = (JSON.parse(outline.content[0].text) as CourseOutline)
      .documents.cours?.sections[0].id;
    const section = await call('read_blocks', {
      course: courseId,
      document: 'cours',
      section: firstSection,
    });
    const solution = await call('read_blocks', {
      course: courseId,
      exercise: 'exercice-1-tourniquet',
    });
    const statement = await call('read_blocks', {
      course: courseId,
      exercise: 'exercice-1-tourniquet',
      part: 'enonce',
    });

    expect(JSON.parse(section.content[0].text)).toEqual({
      course: courseId,
      document: 'cours',
      section: firstSection,
      revision: 2,
    });
    expect(section.content.slice(1).map((block) => block.text)).toEqual([
      expect.stringMatching(
        /^\[bloc 1 · empreinte [0-9a-f]{8} · paragraph\]\n\nUn \*\*processus\*\* est un programme en cours d'exécution\.\n$/,
      ),
      expect.stringMatching(
        /^\[bloc 2 · empreinte [0-9a-f]{8} · heading · non retouchable\]\n\n### 1\.1 États\n$/,
      ),
      expect.stringMatching(
        /^\[bloc 3 · empreinte [0-9a-f]{8} · bulletList\]\n\n- Prêt\n- Élu\n$/,
      ),
    ]);
    const preview = await call('read_blocks', {
      course: courseId,
      document: 'cours',
      section: firstSection,
      preview: true,
    });
    expect(preview.content).toHaveLength(2);
    expect(JSON.parse(preview.content[0].text)).toEqual(
      JSON.parse(section.content[0].text),
    );
    expect(preview.content[1].text.split('\n')).toEqual(
      section.content
        .slice(1)
        .map(({ text }) => text.split('\n').filter((line) => line !== ''))
        .map(([heading, first]) => `${heading} ${first}`),
    );
    expect(JSON.parse(solution.content[0].text)).toMatchObject({
      document: 'exercices',
      exercise: 'exercice-1-tourniquet',
      part: 'corrige',
    });
    expect(solution.content[1].text).toMatch(/\n\nCorrigé\.\n$/);
    expect(statement.content[1].text).toMatch(/\n\nÉnoncé\.\n$/);
  });

  it('refuse une lecture par blocs mal désignée', async () => {
    const neither = await call('read_blocks', { course: courseId });
    const noDocument = await call('read_blocks', {
      course: courseId,
      section: 'abc',
    });
    const unknownSection = await call('read_blocks', {
      course: courseId,
      document: 'cours',
      section: 'inconnue',
    });
    const unknownExercise = await call('read_blocks', {
      course: courseId,
      exercise: 'inconnu',
    });

    expect(neither.content[0].text).toBe(
      'Donnez « section » (avec « document ») ou « exercise », l’un ou l’autre.',
    );
    expect(noDocument.content[0].text).toBe(
      'Une section demande « document », et « part » ne vaut que pour un exercice.',
    );
    expect(unknownSection.content[0].text).toBe(
      'Ce document n’a pas de section « inconnue ». Ses sections sont données par get_course_outline.',
    );
    expect(unknownExercise.content[0].text).toBe(
      'Ce document n’a pas d’exercice « inconnu ». Les clés des exercices sont données par get_course_outline.',
    );
    expect(
      [neither, noDocument, unknownSection, unknownExercise].every(
        (result) => result.isError,
      ),
    ).toBe(true);
  });

  it('refuse un cours, un document ou une section qui n’existent pas', async () => {
    const course = await call('read_course_document', {
      course: courseId + 1000,
      document: 'cours',
    });
    const sheet = await call('read_course_document', {
      course: courseId,
      document: 'fiche',
    });
    const section = await call('read_course_document', {
      course: courseId,
      document: 'cours',
      section: 'inconnue',
    });
    const unknown = await call('read_course_document', {
      course: courseId,
      document: 'autre',
    });

    expect(course.content[0].text).toBe('Ce cours n’existe pas.');
    expect(sheet.content[0].text).toBe(
      'Ce cours n’a pas de fiche de révision.',
    );
    expect(section.content[0].text).toBe(
      'Ce document n’a pas de section « inconnue ». Ses sections sont données par get_course_outline.',
    );
    expect(
      [course, sheet, section, unknown].every((result) => result.isError),
    ).toBe(true);
  });

  it('donne la référence du format du contenu', async () => {
    const format = await call('read_content_format');

    expect(format.isError).toBeUndefined();
    expect(format.content[0].text).toContain('# Contrats partagés');
    expect(format.content[0].text).toContain('[!exercice]');
  });

  it('liste les termes d’une UE et rend une définition en Markdown', async () => {
    const definition =
      '> [!definition]\n> Un **processus** est un programme en cours d’exécution.\n';
    const created = await client('post', '/api/terms').send({
      type: 'definition',
      label: 'Processus',
      content: markdownToContent(definition).document,
      courseId,
    });
    await client('post', '/api/terms').send({
      type: 'acronym',
      label: 'PID',
      expandedForm: 'Process Identifier',
      ueCode: 'UTC502',
    });
    const termId = (created.body as { id: number }).id;

    const all = await call('list_terms', { ue: 'UTC502' });
    const acronyms = await call('list_terms', {
      ue: 'UTC502',
      type: 'acronyme',
    });
    const term = await call('read_term', { term: termId });
    const unknown = await call('read_term', { term: termId + 1000 });

    expect(JSON.parse(all.content[0].text)).toEqual([
      {
        id: expect.any(Number) as number,
        type: 'acronyme',
        libelle: 'PID',
        forme_developpee: 'Process Identifier',
        cours: null,
      },
      {
        id: termId,
        type: 'definition',
        libelle: 'Processus',
        forme_developpee: null,
        cours: courseId,
      },
    ]);
    expect(JSON.parse(acronyms.content[0].text)).toHaveLength(1);
    expect(JSON.parse(term.content[0].text)).toEqual({
      id: termId,
      ue: 'UTC502',
      type: 'definition',
      libelle: 'Processus',
      forme_developpee: null,
      cours: { id: courseId, title: 'Les processus' },
      modifie_le: expect.any(String) as string,
      losses: [],
    });
    expect(term.content[1].text).toBe(definition);
    expect(unknown.isError).toBe(true);
    expect(unknown.content[0].text).toBe('Ce terme n’existe pas.');
  });

  it('liste les outils, rend une fiche d’outil et ses commandes aux clés de commandes.json', async () => {
    const imported = await client('post', '/api/command-imports').send({
      content: COMMANDS,
    });
    expect(imported.status).toBe(201);

    const tools = JSON.parse((await call('list_tools')).content[0].text) as {
      id: number;
      outil: string;
    }[];
    const cisco = tools.find((tool) => tool.outil === 'Cisco IOS')?.id;
    const tool = await call('read_tool', { tool: cisco });
    const commands = JSON.parse(
      (await call('read_commands', { tool: cisco })).content[0].text,
    ) as { nom: string }[];
    const unknown = await call('read_commands', { tool: 100000 });

    expect(tools.map((item) => item.outil)).toEqual([
      'Cisco IOS',
      'Shell Unix',
    ]);
    expect(JSON.parse(tool.content[0].text)).toMatchObject({
      outil: 'Cisco IOS',
      presentation: 'Terminal des routeurs et commutateurs Cisco.',
      modes: [
        { nom: 'Utilisateur', invite: 'Router>', entree: '' },
        { nom: 'Privilégié', invite: 'Router#', entree: 'enable' },
        {
          nom: 'Configuration globale',
          invite: 'Router(config)#',
          entree: 'configure terminal',
        },
      ],
      declinaisons: ['IOS', 'IOS-XE'],
      commandes: [
        { nom: 'ping', description: 'Teste si une machine répond.' },
        { nom: 'show ip route', description: 'Affiche la table de routage.' },
      ],
      losses: [],
    });
    expect(tool.content[1].text).toContain(
      '## À quoi il sert\n\nIOS se pilote',
    );
    expect(commands.find((command) => command.nom === 'ping')).toMatchObject({
      syntaxe: 'ping <adresse> [repeat <nombre>]',
      mode: 'Privilégié',
      declinaisons: [],
      themes: ['réseau', 'diagnostic'],
      options: [
        { texte: 'repeat <nombre>', declinaisons: [] },
        { texte: 'source <interface>', declinaisons: ['IOS-XE'] },
      ],
      exemples: [{ ligne: 'ping 192.168.1.1' }],
    });
    expect(unknown.content[0].text).toBe('Cet outil n’existe pas.');
  });

  it('recherche dans toute l’application, extrait en texte seul', async () => {
    const found = JSON.parse(
      (await call('search', { query: 'processus' })).content[0].text,
    ) as Record<string, { total: number; items: { excerpt: string }[] }>;
    const empty = await call('search', { query: '' });

    expect(Object.keys(found)).toEqual([
      'courses',
      'definitions',
      'acronyms',
      'files',
      'tools',
      'commands',
    ]);
    expect(found['courses'].total).toBe(1);
    expect(found['definitions'].items[0].excerpt).toContain('processus');
    expect(empty.isError).toBe(true);
  });

  it('rend un refus de l’application comme une erreur d’outil lisible', async () => {
    const unknown = await call('list_courses', { ue: 'INCONNUE' });
    const invalid = await call('list_courses', {});

    expect(unknown.isError).toBe(true);
    expect(unknown.content[0].text).toContain('UE');
    expect(invalid.isError).toBe(true);
  });

  it('révoque l’ancien jeton quand un nouveau est créé, puis le nouveau sur demande', async () => {
    const old = token;
    token = await generate();

    expect((await post(old)).status).toBe(401);
    expect((await post(token)).status).toBe(200);

    expect((await client('delete', '/api/ai-access')).status).toBe(204);
    expect((await post(token)).status).toBe(401);
    expect(await status()).toBeNull();
  });
});
