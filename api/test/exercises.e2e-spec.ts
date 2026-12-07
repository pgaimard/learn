import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Course } from '../src/courses/course.entity.js';
import { ExerciseAttempt } from '../src/exercises/exercise-attempt.entity.js';
import { ExerciseProgress } from '../src/exercises/exercises.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

function answer(text: string): Record<string, unknown> {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

describe('Réponses aux exercices', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let courseId: number;
  let base: string;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    await client('post', '/api/ues').send({
      code: 'UTC502',
      title: 'Systèmes',
    });
    const course = await client('post', '/api/ues/UTC502/courses').send({
      title: 'Processus',
    });
    courseId = (course.body as Course).id;
    base = `/api/courses/${courseId}/exercises`;
  });

  afterAll(async () => {
    await app.close();
  });

  async function progress(key: string): Promise<ExerciseProgress> {
    const response = await client('get', `${base}/${key}`);
    expect(response.status).toBe(200);
    return response.body as ExerciseProgress;
  }

  it('refuse l’accès sans session', async () => {
    const response = await request(app.getHttpServer()).get(
      `${base}/exercice-1`,
    );

    expect(response.status).toBe(401);
  });

  it('ne connaît ni un cours absent, ni une clé mal formée', async () => {
    expect((await client('get', '/api/courses/9999/exercises/a')).status).toBe(
      404,
    );
    expect((await client('get', `${base}/Exercice%201`)).status).toBe(404);
  });

  it('part d’un exercice sans brouillon ni tentative', async () => {
    expect(await progress('exercice-1')).toEqual({ draft: null, attempts: [] });
  });

  it('garde un seul brouillon, remplacé à chaque enregistrement', async () => {
    await client('put', `${base}/exercice-1/draft`).send({
      answer: answer('Début'),
    });
    const saved = await client('put', `${base}/exercice-1/draft`).send({
      answer: answer('Début de réponse'),
    });

    expect(saved.status).toBe(200);
    const { draft, attempts } = await progress('exercice-1');
    expect(draft?.answer).toEqual(answer('Début de réponse'));
    expect(draft?.submittedAt).toBeNull();
    expect(attempts).toEqual([]);
  });

  it('refuse un brouillon dont le contenu n’est pas autorisé', async () => {
    const response = await client('put', `${base}/exercice-1/draft`).send({
      answer: { type: 'doc', content: [{ type: 'script' }] },
    });

    expect(response.status).toBe(400);
  });

  it('valide la réponse : le brouillon devient une tentative, puis se note', async () => {
    const submitted = await client('post', `${base}/exercice-1/attempts`).send({
      kind: 'exercise',
      answer: answer('Réponse finale'),
    });

    expect(submitted.status).toBe(201);
    const attempt = submitted.body as ExerciseAttempt;
    expect(attempt.submittedAt).not.toBeNull();
    expect(attempt.score).toBeNull();
    expect((await progress('exercice-1')).draft).toBeNull();

    const graded = await client(
      'patch',
      `/api/exercise-attempts/${attempt.id}`,
    ).send({ score: 14.5 });

    expect(graded.status).toBe(200);
    expect(graded.body).toMatchObject({ score: 14.5, maxScore: 20 });
    const { attempts } = await progress('exercice-1');
    expect(attempts).toEqual([
      expect.objectContaining({ id: attempt.id, score: 14.5, maxScore: 20 }),
    ]);
    // L'historique ne porte pas les réponses : elles se lisent une à une.
    expect(attempts[0]).not.toHaveProperty('answer');
    const full = await client('get', `/api/exercise-attempts/${attempt.id}`);
    expect((full.body as ExerciseAttempt).answer).toEqual(
      answer('Réponse finale'),
    );
  });

  it('refuse une note hors de 0 à 20, ou qui n’est pas au demi-point', async () => {
    const { attempts } = await progress('exercice-1');
    const path = `/api/exercise-attempts/${attempts[0].id}`;

    expect((await client('patch', path).send({ score: 21 })).status).toBe(400);
    expect((await client('patch', path).send({ score: 12.3 })).status).toBe(
      400,
    );
    expect((await client('patch', path).send({})).status).toBe(400);
  });

  it('range les tentatives de la plus récente à la plus ancienne', async () => {
    await client('post', `${base}/exercice-1/attempts`).send({
      kind: 'exercise',
      answer: answer('Seconde réponse'),
    });

    const { attempts } = await progress('exercice-1');

    expect(attempts).toHaveLength(2);
    expect(attempts[0].score).toBeNull();
    expect(attempts[1].score).toBe(14.5);
  });

  it('enregistre le score d’un QCM, sans brouillon', async () => {
    const submitted = await client('post', `${base}/qcm-1/attempts`).send({
      kind: 'quiz',
      score: 6,
      maxScore: 8,
    });

    expect(submitted.status).toBe(201);
    expect(submitted.body).toMatchObject({
      kind: 'quiz',
      score: 6,
      maxScore: 8,
      answer: null,
    });
    const tooHigh = await client('post', `${base}/qcm-1/attempts`).send({
      kind: 'quiz',
      score: 9,
      maxScore: 8,
    });
    expect(tooHigh.status).toBe(400);
    // Le score d'un QCM ne se retouche pas.
    const regraded = await client(
      'patch',
      `/api/exercise-attempts/${(submitted.body as ExerciseAttempt).id}`,
    ).send({ score: 8 });
    expect(regraded.status).toBe(400);
  });

  it('garde les cases cochées d’un QCM commencé, puis les abandonne à la demande', async () => {
    const checked = [
      [true, false, false],
      [false, true],
    ];

    const saved = await client('put', `${base}/qcm-2/draft`).send({ checked });

    expect(saved.status).toBe(200);
    const { draft, attempts } = await progress('qcm-2');
    expect(draft).toMatchObject({ kind: 'quiz', answer: { checked } });
    expect(attempts).toEqual([]);

    const removal = await client('delete', `${base}/qcm-2/draft`);

    expect(removal.status).toBe(204);
    expect((await progress('qcm-2')).draft).toBeNull();
  });

  it('remplace le brouillon d’un QCM par son score à la validation', async () => {
    await client('put', `${base}/qcm-2/draft`).send({ checked: [[true]] });

    await client('post', `${base}/qcm-2/attempts`).send({
      kind: 'quiz',
      score: 1,
      maxScore: 1,
    });

    const { draft, attempts } = await progress('qcm-2');
    expect(draft).toBeNull();
    expect(attempts).toEqual([
      expect.objectContaining({ kind: 'quiz', score: 1, maxScore: 1 }),
    ]);
  });

  it('refuse des cases cochées mal formées, ou mêlées à une réponse rédigée', async () => {
    const path = `${base}/qcm-2/draft`;

    expect(
      (await client('put', path).send({ checked: [['oui']] })).status,
    ).toBe(400);
    expect((await client('put', path).send({ checked: 'tout' })).status).toBe(
      400,
    );
    expect(
      (
        await client('put', path).send({
          checked: [[true]],
          answer: answer('x'),
        })
      ).status,
    ).toBe(400);
    expect((await client('put', path).send({})).status).toBe(400);
  });

  it('garde les cases cochées d’un QCM validé, et les refuse mal formées', async () => {
    const validated = await client('post', `${base}/qcm-3/attempts`).send({
      kind: 'quiz',
      score: 1,
      maxScore: 2,
      checked: [[true, false], [false]],
    });
    const refused = await client('post', `${base}/qcm-3/attempts`).send({
      kind: 'quiz',
      score: 1,
      maxScore: 2,
      checked: [['oui']],
    });

    expect(validated.status).toBe(201);
    expect((validated.body as ExerciseAttempt).answer).toEqual({
      checked: [[true, false], [false]],
    });
    expect(refused.status).toBe(400);
  });

  it('rend, pour l’export, la dernière réponse validée de chaque exercice, à défaut son brouillon', async () => {
    await client('put', `${base}/exercice-9/draft`).send({
      answer: answer('En cours'),
    });

    const response = await client(
      'get',
      `/api/courses/${courseId}/exercise-answers`,
    );
    const answers = response.body as ExerciseAttempt[];
    const byKey = new Map(answers.map((entry) => [entry.exerciseKey, entry]));

    expect(response.status).toBe(200);
    // Une seule réponse par exercice, quel que soit le nombre de ses tentatives.
    expect(byKey.size).toBe(answers.length);
    expect(byKey.get('qcm-3')).toMatchObject({
      kind: 'quiz',
      answer: { checked: [[true, false], [false]] },
    });
    expect(byKey.get('exercice-9')).toMatchObject({
      submittedAt: null,
      answer: answer('En cours'),
    });
    const validated = (await progress('exercice-1')).attempts[0];
    expect(byKey.get('exercice-1')?.id).toBe(validated.id);
  });

  it('refuse l’export sans session, et ne connaît pas un cours absent', async () => {
    const anonymous = await request(app.getHttpServer()).get(
      `/api/courses/${courseId}/exercise-answers`,
    );
    const unknown = await client('get', '/api/courses/999/exercise-answers');

    expect(anonymous.status).toBe(401);
    expect(unknown.status).toBe(404);
  });

  it('rouvre une réponse validée : elle redevient le brouillon, sans sa note', async () => {
    const key = 'exercice-reprise';
    await client('post', `${base}/${key}/attempts`).send({
      kind: 'exercise',
      answer: answer('Validée trop tôt'),
    });
    const [validated] = (await progress(key)).attempts;
    await client('patch', `/api/exercise-attempts/${validated.id}`).send({
      score: 12,
    });
    // Un brouillon commencé entre-temps laisse la place à la réponse rouverte.
    await client('put', `${base}/${key}/draft`).send({
      answer: answer('Autre brouillon'),
    });

    const reopened = await client(
      'post',
      `/api/exercise-attempts/${validated.id}/reopen`,
    );
    const again = await client(
      'post',
      `/api/exercise-attempts/${validated.id}/reopen`,
    );

    expect(reopened.status).toBe(200);
    expect(reopened.body).toMatchObject({
      id: validated.id,
      submittedAt: null,
      score: null,
      maxScore: null,
      answer: answer('Validée trop tôt'),
    });
    const after = await progress(key);
    expect(after.attempts).toEqual([]);
    expect(after.draft?.id).toBe(validated.id);
    // Un brouillon ne se rouvre pas.
    expect(again.status).toBe(400);
  });

  it('ne rouvre ni un QCM, ni une tentative inconnue, ni sans session', async () => {
    const quiz = (await progress('qcm-3')).attempts[0];

    expect(
      (await client('post', `/api/exercise-attempts/${quiz.id}/reopen`)).status,
    ).toBe(400);
    expect(
      (await client('post', '/api/exercise-attempts/99999/reopen')).status,
    ).toBe(404);
    expect(
      (
        await request(app.getHttpServer()).post(
          `/api/exercise-attempts/${quiz.id}/reopen`,
        )
      ).status,
    ).toBe(401);
  });

  it('corrige une réponse validée, sans toucher à la réponse d’origine', async () => {
    const key = 'exercice-corrige';
    const submitted = await client('post', `${base}/${key}/attempts`).send({
      kind: 'exercise',
      answer: answer('Un processus est un programme.'),
    });
    const id = (submitted.body as ExerciseAttempt).id;
    const correction = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Un processus est ' },
            {
              type: 'text',
              text: 'un programme',
              marks: [{ type: 'mistake' }, { type: 'highlight' }],
            },
            { type: 'text', text: '.' },
          ],
        },
        {
          type: 'correction',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Un programme en exécution.' }],
            },
          ],
        },
      ],
    };

    const corrected = await client(
      'put',
      `/api/exercise-attempts/${id}/correction`,
    ).send({ correction });

    expect(corrected.status).toBe(200);
    const read = await client('get', `/api/exercise-attempts/${id}`);
    expect(read.body).toMatchObject({
      answer: answer('Un processus est un programme.'),
      correction,
    });

    const reopened = await client(
      'post',
      `/api/exercise-attempts/${id}/reopen`,
    );
    expect(reopened.body).toMatchObject({ correction: null });
  });

  it('refuse une correction qui change la réponse, ou qui ne vise pas une réponse validée', async () => {
    const key = 'exercice-fige';
    const submitted = await client('post', `${base}/${key}/attempts`).send({
      kind: 'exercise',
      answer: answer('Réponse figée.'),
    });
    const id = (submitted.body as ExerciseAttempt).id;
    const path = `/api/exercise-attempts/${id}/correction`;
    const draft = await client('put', `${base}/exercice-brouillon/draft`).send({
      answer: answer('En cours.'),
    });
    const draftId = (draft.body as ExerciseAttempt).id;

    const changed = await client('put', path).send({
      correction: answer('Réponse réécrite.'),
    });
    const malformed = await client('put', path).send({ correction: 'texte' });
    const onDraft = await client(
      'put',
      `/api/exercise-attempts/${draftId}/correction`,
    ).send({ correction: answer('En cours.') });
    const unknown = await client(
      'put',
      '/api/exercise-attempts/999999/correction',
    ).send({ correction: answer('Rien.') });
    const anonymous = await request(app.getHttpServer())
      .put(path)
      .send({ correction: answer('Réponse figée.') });

    expect(changed.status).toBe(400);
    expect(malformed.status).toBe(400);
    expect(onDraft.status).toBe(400);
    expect(unknown.status).toBe(404);
    expect(anonymous.status).toBe(401);
  });

  it('refuse un bloc de correction ou une marque d’erreur dans un brouillon', async () => {
    const marked = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Faux', marks: [{ type: 'mistake' }] },
          ],
        },
      ],
    };
    const block = {
      type: 'doc',
      content: [{ type: 'correction', content: [{ type: 'paragraph' }] }],
    };

    for (const content of [marked, block]) {
      const response = await client('put', `${base}/exercice-1/draft`).send({
        answer: content,
      });
      expect(response.status).toBe(400);
    }
  });

  it('rend l’état des exercices du cours, sans le contenu des réponses', async () => {
    const response = await client(
      'get',
      `/api/courses/${courseId}/exercise-attempts`,
    );
    const records = response.body as Record<string, unknown>[];

    expect(response.status).toBe(200);
    expect(records.length).toBeGreaterThan(0);
    expect(records.some((record) => record['submittedAt'] === null)).toBe(true);
    expect(Object.keys(records[0]).sort()).toEqual([
      'exerciseKey',
      'id',
      'kind',
      'maxScore',
      'score',
      'submittedAt',
      'updatedAt',
    ]);
    expect(
      (await client('get', '/api/courses/9999/exercise-attempts')).status,
    ).toBe(404);
    expect(
      (
        await request(app.getHttpServer()).get(
          `/api/courses/${courseId}/exercise-attempts`,
        )
      ).status,
    ).toBe(401);
  });

  it('supprime les réponses avec le cours', async () => {
    const dataSource = app.get(DataSource);
    const count = async (): Promise<number> =>
      Number(
        (
          await dataSource.query<{ count: string }[]>(
            'SELECT count(*) FROM exercise_attempts',
          )
        )[0].count,
      );
    expect(await count()).toBe(10);

    await client('delete', `/api/courses/${courseId}`);

    expect(await count()).toBe(0);
  });
});
