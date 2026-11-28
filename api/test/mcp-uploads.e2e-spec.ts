import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AddressInfo } from 'node:net';
import supertest from 'supertest';
import { DataSource } from 'typeorm';
import { GeneratedAiAccess } from '../src/mcp/ai-access.controller.js';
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

interface Ticket {
  url: string;
  ticket: string;
  expire_le: string;
  commande: string;
}

interface FileSummary {
  id: number;
  name: string;
  size: number;
}

const PDF = Buffer.from('%PDF-1.4 essai');
// Image PNG d'un pixel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('Serveur MCP : envoi d’un document source par billet', () => {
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
        arguments: { ...args },
      })) as ToolResult;
    } finally {
      await mcp.close();
    }
  }

  async function ticket(name = 'support.pdf'): Promise<Ticket> {
    const result = await call('request_upload', {
      course: courseId,
      kind: 'source',
      name,
    });
    return JSON.parse(result.content[0].text) as Ticket;
  }

  // Envoie le fichier sans session : seul le billet donne accès.
  function send(value: string | undefined, name = 'envoye.bin') {
    const request = supertest(app.getHttpServer()).post('/api/uploads');
    if (value !== undefined) {
      void request.set('X-Upload-Ticket', value);
    }
    return request.attach('file', PDF, name);
  }

  async function folderFiles(): Promise<FileSummary[]> {
    const folder = await client('get', `/api/courses/${courseId}/folder`);
    const { id } = folder.body as { id: number };
    return (await client('get', `/api/ues/UTC502/files?folder=${id}`))
      .body as FileSummary[];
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
    const access = await client('post', '/api/ai-access').send({
      password: 'mot de passe long',
    });
    token = (access.body as GeneratedAiAccess).token;
    const course = await client('post', '/api/ues/UTC502/courses').send({
      title: 'Les processus',
    });
    courseId = (course.body as { id: number }).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('donne un billet et la commande d’envoi, à l’adresse du serveur', async () => {
    const issued = await ticket();

    expect(issued.url).toBe(`${url.origin}/api/uploads`);
    expect(issued.ticket).toMatch(/^envoi_[\w-]{43}$/);
    expect(issued.commande).toContain(`X-Upload-Ticket: ${issued.ticket}`);
    expect(Date.parse(issued.expire_le)).toBeGreaterThan(Date.now());
  });

  it('range le document dans le dossier du cours, sous le nom annoncé', async () => {
    const issued = await ticket('Cahier de TD.pdf');

    const response = await send(issued.ticket);
    const files = await folderFiles();
    const download = await client('get', `/api/files/${files[0].id}/download`);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      course: courseId,
      folder: 'Les processus',
      file: { id: files[0].id, name: 'Cahier de TD.pdf', size: PDF.length },
    });
    expect(files).toHaveLength(1);
    expect(download.body).toEqual(PDF);
  });

  it('numérote un nom déjà pris au lieu de remplacer le document', async () => {
    const response = await send((await ticket('Cahier de TD.pdf')).ticket);

    expect(response.status).toBe(201);
    expect((await folderFiles()).map((file) => file.name)).toEqual([
      'Cahier de TD - 2.pdf',
      'Cahier de TD.pdf',
    ]);
  });

  it('refuse un billet absent, inconnu ou déjà utilisé', async () => {
    const issued = await ticket('autre.pdf');
    await send(issued.ticket);

    const missing = await send(undefined);
    const unknown = await send('envoi_inconnu');
    const reused = await send(issued.ticket);

    expect(missing.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(reused.status).toBe(401);
    expect(await folderFiles()).toHaveLength(3);
  });

  it('refuse un billet expiré', async () => {
    const issued = await ticket('tard.pdf');
    await app.get(DataSource)
      .query(`UPDATE upload_tickets SET expires_at = now() - interval '1 second'
               WHERE used_at IS NULL`);

    const response = await send(issued.ticket);

    expect(response.status).toBe(401);
  });

  it('consomme le billet même si aucun fichier n’est envoyé', async () => {
    const issued = await ticket('vide.pdf');

    const empty = await supertest(app.getHttpServer())
      .post('/api/uploads')
      .set('X-Upload-Ticket', issued.ticket);
    const again = await send(issued.ticket);

    expect(empty.status).toBe(400);
    expect(again.status).toBe(401);
  });

  it('refuse un billet pour un cours inconnu ou un nom invalide', async () => {
    const unknown = await call('request_upload', {
      course: courseId + 1000,
      kind: 'source',
      name: 'support.pdf',
    });
    const badName = await call('request_upload', {
      course: courseId,
      kind: 'source',
      name: '../secret.pdf',
    });

    expect(unknown.isError).toBe(true);
    expect(badName.isError).toBe(true);
  });

  it('enregistre une image PNG dans le cours et rend l’adresse à écrire', async () => {
    const issued = JSON.parse(
      (
        await call('request_upload', {
          course: courseId,
          kind: 'image',
          alt: 'Capture du terminal',
        })
      ).content[0].text,
    ) as Ticket;

    const response = await supertest(app.getHttpServer())
      .post('/api/uploads')
      .set('X-Upload-Ticket', issued.ticket)
      .attach('file', PNG, 'capture.png');
    const { src, markdown } = response.body as {
      src: string;
      markdown: string;
    };
    const image = await client('get', src);

    expect(response.status).toBe(201);
    expect(src).toMatch(new RegExp(`^/api/courses/${courseId}/images/\\d+$`));
    expect(markdown).toBe(`![Capture du terminal](${src})`);
    expect(image.status).toBe(200);
    expect(image.get('Content-Type')).toBe('image/png');
  });

  it('refuse comme image un fichier qui n’en est pas une', async () => {
    const issued = JSON.parse(
      (
        await call('request_upload', {
          course: courseId,
          kind: 'image',
          alt: 'Faux',
        })
      ).content[0].text,
    ) as Ticket;

    const response = await send(issued.ticket, 'faux.png');

    expect(response.status).toBe(400);
  });

  it('demande un nom pour un document source et un texte alternatif pour une image', async () => {
    const source = await call('request_upload', {
      course: courseId,
      kind: 'source',
    });
    const image = await call('request_upload', {
      course: courseId,
      kind: 'image',
      name: 'capture.png',
    });

    expect(source.isError).toBe(true);
    expect(image.isError).toBe(true);
  });

  it('retire les billets en attente quand le jeton d’accès est remplacé', async () => {
    const issued = await ticket('attente.pdf');
    const access = await client('post', '/api/ai-access').send({
      password: 'mot de passe long',
    });
    token = (access.body as GeneratedAiAccess).token;

    const response = await send(issued.ticket);

    expect(response.status).toBe(401);
  });
});
