import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ErrorResponse } from '../src/common/http-error.filter.js';
import { ObjectSnapshotSummary } from '../src/snapshots/object-snapshots.service.js';
import { Term } from '../src/terms/term.entity.js';
import { TermSummary } from '../src/terms/terms.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { createZip } from './create-zip.js';
import { resetDatabase } from './reset-database.js';

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

// Un chapitre dont le glossaire définit « Processus », avec un schéma, dans la version donnée.
function chapter(version: string): Buffer {
  return createZip({
    'cours.md': [
      '---',
      'ue: UTC502',
      'titre: Les processus',
      'ordre: 1',
      '---',
      '',
      '## 1. Processus',
    ].join('\n'),
    'images/def-01.svg': SVG,
    'termes.json': JSON.stringify([
      {
        type: 'definition',
        libelle: 'Processus',
        definition: `Définition ${version}.\n\n![Schéma ${version}](images/def-01.svg)`,
      },
    ]),
  });
}

describe('Instantanés d’un terme', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let termId: number;

  async function replaceBy(version: string): Promise<request.Response> {
    return client('post', '/api/course-imports')
      .field('replace', 'true')
      .field('replaceTerms', 'true')
      .attach('file', chapter(version), 'paquet.zip');
  }

  async function read(): Promise<Term> {
    return (await client('get', `/api/terms/${termId}`)).body as Term;
  }

  async function list(): Promise<ObjectSnapshotSummary[]> {
    return (await client('get', `/api/terms/${termId}/snapshots`))
      .body as ObjectSnapshotSummary[];
  }

  function imageOf(term: Term): string {
    return String(term.content.content?.[1].attrs?.['src']);
  }

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await client('post', '/api/ues').send({
      code: 'UTC502',
      title: 'Systèmes',
    });
    await replaceBy('A');
    const terms = (await client('get', '/api/terms?ue=UTC502'))
      .body as TermSummary[];
    termId = terms[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse l’accès sans session', async () => {
    const response = await request(app.getHttpServer()).get(
      `/api/terms/${termId}/snapshots`,
    );

    expect(response.status).toBe(401);
  });

  it('n’a aucune version tant que le terme n’a pas été remplacé', async () => {
    expect(await list()).toEqual([]);
  });

  it('garde l’état d’avant un remplacement par un paquet, image comprise', async () => {
    const before = await read();

    const replaced = await replaceBy('B');
    const after = await read();
    const versions = await list();

    expect(replaced.status).toBe(201);
    expect(JSON.stringify(after.content)).toContain('Définition B.');
    expect(versions).toEqual([
      {
        id: expect.any(Number) as number,
        origin: 'package',
        label: 'Processus',
        createdAt: expect.any(String) as string,
        restorable: true,
      },
    ]);
    // L'image de la version A reste servie : l'instantané la montre encore.
    expect((await client('get', imageOf(before))).status).toBe(200);
    expect(imageOf(after)).not.toBe(imageOf(before));
  });

  it('restaure une version, et garde l’état qu’elle remplace', async () => {
    const replaced = await read();
    const [snapshot] = await list();

    const restored = await client(
      'post',
      `/api/terms/${termId}/snapshots/${snapshot.id}/restore`,
    );
    const term = restored.body as Term;
    const versions = await list();

    expect(restored.status).toBe(200);
    expect(JSON.stringify(term.content)).toContain('Définition A.');
    expect((await client('get', imageOf(term))).status).toBe(200);
    expect(versions.map((version) => version.origin)).toEqual([
      'restore',
      'package',
    ]);
    // L'image de la version B reste servie : l'instantané d'avant la restauration la montre.
    expect((await client('get', imageOf(replaced))).status).toBe(200);
  });

  it('met à jour le texte de recherche du terme restauré', async () => {
    const found = (await client('get', '/api/terms?ue=UTC502'))
      .body as TermSummary[];

    expect(found[0].excerpt).toContain('Définition A.');
  });

  it('répond 404 pour une version inconnue ou celle d’un autre terme', async () => {
    const other = await client('post', '/api/terms').send({
      type: 'definition',
      label: 'Thread',
      ueCode: 'UTC502',
    });
    const [snapshot] = await list();

    const unknown = await client(
      'post',
      `/api/terms/${termId}/snapshots/999999/restore`,
    );
    const foreign = await client(
      'post',
      `/api/terms/${(other.body as Term).id}/snapshots/${snapshot.id}/restore`,
    );

    expect(unknown.status).toBe(404);
    expect((unknown.body as ErrorResponse).messages).toEqual([
      'Cette version n’existe pas.',
    ]);
    expect(foreign.status).toBe(404);
  });

  it('supprime les versions d’un terme avec lui', async () => {
    await client('delete', `/api/terms/${termId}`);

    const rows = await app
      .get(DataSource)
      .query<object[]>(
        "SELECT id FROM object_snapshots WHERE object_type = 'term' AND object_id = $1",
        [termId],
      );

    expect(rows).toEqual([]);
  });
});
