import { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ErrorResponse } from '../src/common/http-error.filter.js';
import { UploadedImageResponse } from '../src/courses/images/image-http.js';
import { ProjectNoteWithProject } from '../src/projects/notes/project-notes.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const SVG_WITH_SCRIPT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)">' +
  '<script>alert(2)</script><rect width="10" height="10"/></svg>';

function doc(src: string, alt = ''): object {
  return {
    type: 'doc',
    content: [
      { type: 'paragraph' },
      {
        type: 'figure',
        attrs: { src, alt },
        content: [{ type: 'text', text: 'Légende' }],
      },
    ],
  };
}

describe('Images de document de projet', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let noteId: number;
  let otherNoteId: number;
  const storageDirectory = join(process.env.UPLOADS_DIR ?? '', 'course-images');

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await client('post', '/api/projects').send({ name: 'Gestion de stock' });
    const createNote = async (title: string): Promise<number> => {
      const response = await client('post', '/api/projects/1/notes').send({
        title,
      });
      return (response.body as ProjectNoteWithProject).id;
    };
    noteId = await createNote('Entretien');
    otherNoteId = await createNote('Règles de gestion');
  });

  afterAll(async () => {
    await app.close();
  });

  async function upload(
    data: Buffer,
    target = `/api/project-notes/${noteId}/images`,
  ): Promise<request.Response> {
    return client('post', target).attach('file', data, 'image');
  }

  async function uploadPng(target?: string): Promise<UploadedImageResponse> {
    return (await upload(PNG, target)).body as UploadedImageResponse;
  }

  function storedFiles(): string[] {
    return existsSync(storageDirectory) ? readdirSync(storageDirectory) : [];
  }

  it('refuse l’envoi et la lecture sans session', async () => {
    const server = app.getHttpServer();

    const sent = await request(server)
      .post(`/api/project-notes/${noteId}/images`)
      .attach('file', PNG, 'capture.png');
    const read = await request(server).get(
      `/api/project-notes/${noteId}/images/1`,
    );

    expect(sent.status).toBe(401);
    expect(read.status).toBe(401);
  });

  it('enregistre un PNG et le sert avec des en-têtes stricts', async () => {
    const response = await client('post', `/api/project-notes/${noteId}/images`)
      .field('altText', 'Plan de l’entrepôt')
      .attach('file', PNG, 'capture.png');

    expect(response.status).toBe(201);
    const image = response.body as UploadedImageResponse;
    expect(image).toMatchObject({
      src: `/api/project-notes/${noteId}/images/${image.id}`,
      mimeType: 'image/png',
      altText: 'Plan de l’entrepôt',
    });
    const served = await client('get', image.src);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
  });

  it('nettoie un SVG avant de l’enregistrer', async () => {
    const image = (await upload(Buffer.from(SVG_WITH_SCRIPT)))
      .body as UploadedImageResponse;

    const served = await client('get', image.src).buffer(true);

    expect(image.mimeType).toBe('image/svg+xml');
    expect(String(served.body)).not.toContain('script');
    expect(String(served.body)).not.toContain('onload');
  });

  it('refuse un fichier qui n’est pas une image, un envoi vide et un document inconnu', async () => {
    const text = await upload(Buffer.from('du texte'));
    const empty = await client('post', `/api/project-notes/${noteId}/images`);
    const unknown = await upload(PNG, '/api/project-notes/9999/images');

    expect(text.status).toBe(400);
    expect(empty.status).toBe(400);
    expect(unknown.status).toBe(404);
  });

  it('ne sert pas l’image d’un document sous l’adresse d’un autre', async () => {
    const image = await uploadPng();

    const response = await client(
      'get',
      `/api/project-notes/${otherNoteId}/images/${image.id}`,
    );

    expect(response.status).toBe(404);
  });

  it('à l’enregistrement, garde les images utilisées et supprime les autres', async () => {
    const kept = await uploadPng();

    const saved = await client('patch', `/api/project-notes/${noteId}`).send({
      content: doc(kept.src, 'Plan des allées'),
    });

    expect(saved.status).toBe(200);
    expect(storedFiles()).toHaveLength(1);
    const rows = await app
      .get(DataSource)
      .query<{ id: number; alt_text: string }[]>(
        'SELECT id, alt_text FROM project_note_images',
      );
    expect(rows).toEqual([{ id: kept.id, alt_text: 'Plan des allées' }]);
  });

  it('garde les images quand seul le titre change', async () => {
    await client('patch', `/api/project-notes/${noteId}`).send({
      title: 'Entretien du 12',
    });

    expect(storedFiles()).toHaveLength(1);
  });

  it('refuse l’image d’un autre document', async () => {
    const foreign = await uploadPng(`/api/project-notes/${otherNoteId}/images`);

    const response = await client('patch', `/api/project-notes/${noteId}`).send(
      { content: doc(foreign.src) },
    );

    expect(response.status).toBe(400);
    expect((response.body as ErrorResponse).messages).toEqual([
      'Le contenu référence une image qui n’appartient pas à ce document.',
    ]);
  });

  it('supprime les fichiers avec le document, puis avec le projet', async () => {
    expect(storedFiles()).toHaveLength(2);

    await client('delete', `/api/project-notes/${noteId}`);
    expect(storedFiles()).toHaveLength(1);

    await client('delete', '/api/projects/1');
    expect(storedFiles()).toEqual([]);
  });
});
