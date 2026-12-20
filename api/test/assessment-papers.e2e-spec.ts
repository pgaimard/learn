import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  AssessmentDetails,
  AssessmentsService,
  AssessmentSummary,
} from '../src/assessments/assessments.service.js';
import { PaperReading } from '../src/assessments/papers/papers.service.js';
import { blocksOf } from '../src/mcp/course-writer.service.js';
import {
  AuthenticatedClient,
  createAuthenticatedClient,
} from './authenticated-client.js';
import { createTestApp } from './create-test-app.js';
import { resetDatabase } from './reset-database.js';

const QUIZ = `> [!qcm] Processus
>
> 1. Que garde le contexte ?
>    - [x] Ses registres
>    - [ ] Son code source
>
>    Explication secrète.
> 2. Le tourniquet est :
>    - [ ] non préemptif
>    - [x] préemptif
>
>    Explication secrète.
`;
const EXERCISE = `
> [!exercice] Ordonnancement
>
> Déroulez le tourniquet.
>
> > [!corrige]
> > Corrigé secret.
`;
// Image PNG d'un pixel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function documentOf(text: string): object {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

describe('Copies d’un test', () => {
  let app: NestExpressApplication;
  let client: AuthenticatedClient;
  let assessments: AssessmentsService;

  async function createTest(
    markdown = QUIZ + EXERCISE,
    points = [4, 6],
    durationMinutes: number | null = null,
  ): Promise<number> {
    const input = {
      content: { type: 'doc', content: blocksOf(markdown) },
      points,
    };
    const { id } = await assessments.create(
      'UTC502',
      'Test 1',
      input,
      durationMinutes,
    );
    return id;
  }

  function startExam(): Promise<PaperReading> {
    return createTest(QUIZ + EXERCISE, [4, 6], 120).then(start);
  }

  // Fait comme si l'examen courait depuis ce nombre de minutes de plus.
  async function elapse(paper: number, minutes: number): Promise<void> {
    await app
      .get(DataSource)
      .query(
        'UPDATE assessment_papers SET resumed_at = resumed_at - make_interval(mins => $2) WHERE id = $1',
        [paper, minutes],
      );
  }

  async function read(paper: number): Promise<PaperReading> {
    return (await client('get', `/api/assessment-papers/${paper}`))
      .body as PaperReading;
  }

  async function act(
    paper: number,
    action: 'pause' | 'resume',
  ): Promise<{ status: number; body: PaperReading }> {
    return client('post', `/api/assessment-papers/${paper}/${action}`);
  }

  async function start(test: number): Promise<PaperReading> {
    const response = await client('post', `/api/assessments/${test}/papers`);
    expect(response.status).toBe(201);
    return response.body as PaperReading;
  }

  async function answer(
    paper: number,
    key: string,
    body: object,
  ): Promise<number> {
    const path = `/api/assessment-papers/${paper}/answers/${key}`;
    return (await client('put', path).send(body)).status;
  }

  async function submit(paper: number): Promise<PaperReading> {
    const response = await client(
      'post',
      `/api/assessment-papers/${paper}/submit`,
    );
    expect(response.status).toBe(200);
    return response.body as PaperReading;
  }

  async function summary(): Promise<AssessmentSummary> {
    const response = await client('get', '/api/ues/UTC502/assessments');
    return (response.body as AssessmentSummary[])[0];
  }

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app.get(DataSource));
    client = await createAuthenticatedClient(app);
    assessments = app.get(AssessmentsService);
    await client('post', '/api/ues').send({ code: 'UTC502', title: 'Système' });
  });

  // Une seule connexion pour toute la suite : leur nombre est limité.
  beforeEach(async () => {
    await app.get(DataSource).query('DELETE FROM assessments');
  });

  afterAll(async () => {
    await app.close();
  });

  it('exige une session', async () => {
    const server = app.getHttpServer();

    for (const response of [
      await request(server).post('/api/assessments/1/papers'),
      await request(server).get('/api/assessment-papers/1'),
      await request(server).put('/api/assessment-papers/1/answers/qcm-1'),
      await request(server).post('/api/assessment-papers/1/submit'),
      await request(server).post('/api/assessment-papers/1/pause'),
      await request(server).post('/api/assessment-papers/1/resume'),
      await request(server).post('/api/assessments/1/images'),
    ]) {
      expect(response.status).toBe(401);
    }
  });

  it('cache les réponses tant que la copie n’est pas rendue', async () => {
    const paper = await start(await createTest());

    expect(paper.submittedAt).toBeNull();
    expect(JSON.stringify(paper)).toContain('Déroulez le tourniquet.');
    expect(JSON.stringify(paper)).not.toContain('secret');
    expect(JSON.stringify(paper)).not.toContain('"correct":true');

    expect(JSON.stringify(await submit(paper.id))).toContain('Corrigé secret.');
  });

  it('garde les réponses au fil de la saisie et reprend la copie en cours', async () => {
    const test = await createTest();
    const { id } = await start(test);

    expect(await answer(id, 'qcm-1', { checked: [[true, false], []] })).toBe(
      204,
    );
    expect(
      await answer(id, 'qcm-1', {
        checked: [
          [true, false],
          [true, false],
        ],
      }),
    ).toBe(204);
    expect(
      await answer(id, 'ordonnancement', { answer: documentOf('P1, P2') }),
    ).toBe(204);

    const resumed = await start(test);
    expect(resumed.id).toBe(id);
    expect(resumed.parts.map((part) => part.answer)).toEqual([
      {
        checked: [
          [true, false],
          [true, false],
        ],
      },
      documentOf('P1, P2'),
    ]);
    expect(await summary()).toMatchObject({ isStarted: true, lastPaper: null });
  });

  it('note les QCM à la remise et laisse les exercices à corriger', async () => {
    const test = await createTest();
    const { id } = await start(test);
    await answer(id, 'qcm-1', {
      checked: [
        [true, false],
        [true, false],
      ],
    });

    const paper = await submit(id);

    expect(paper.submittedAt).not.toBeNull();
    expect(paper.parts).toMatchObject([
      { key: 'qcm-1', score: 2 },
      { key: 'ordonnancement', score: null, answer: null },
    ]);
    expect(paper.grade).toBeNull();
    expect((await summary()).lastPaper).toMatchObject({ grade: null });
  });

  it('donne sa note à une copie sans exercice, et garde chaque copie', async () => {
    const test = await createTest(QUIZ, [5]);
    const first = await start(test);
    await submit(first.id);
    const second = await start(test);
    await answer(second.id, 'qcm-1', {
      checked: [
        [true, false],
        [false, true],
      ],
    });

    expect((await submit(second.id)).grade).toBe(20);

    expect((await summary()).lastPaper).toMatchObject({ grade: 20 });
    const details = (await client('get', `/api/assessments/${test}`))
      .body as AssessmentDetails;
    expect(details.papers).toMatchObject([
      { id: second.id, grade: 20 },
      { id: first.id, grade: 0 },
    ]);
  });

  it('fige une copie rendue', async () => {
    const { id } = await start(await createTest());
    await submit(id);

    expect(await answer(id, 'qcm-1', { checked: [[true, false]] })).toBe(409);
    expect(
      (await client('post', `/api/assessment-papers/${id}/submit`)).status,
    ).toBe(409);
  });

  it('refuse une réponse invalide', async () => {
    const { id } = await start(await createTest());

    for (const [key, body, status] of [
      ['qcm-1', { answer: documentOf('texte') }, 400],
      ['qcm-1', { checked: ['oui'] }, 400],
      ['ordonnancement', { checked: [[true]] }, 400],
      ['ordonnancement', { answer: { type: 'script' } }, 400],
      ['ordonnancement', {}, 400],
      ['inconnu', { checked: [[true]] }, 404],
    ] as const) {
      expect(await answer(id, key, body)).toBe(status);
    }
  });

  it('reçoit l’image d’une réponse, qui reste celle de son test', async () => {
    const test = await createTest();
    const { id } = await start(test);
    const sent = await client('post', `/api/assessments/${test}/images`).attach(
      'file',
      PNG,
      'capture.png',
    );
    expect(sent.status).toBe(201);
    const { src } = sent.body as { src: string };
    const figure = (address: string): object => ({
      answer: {
        type: 'doc',
        content: [{ type: 'figure', attrs: { src: address, alt: '' } }],
      },
    });

    expect((await client('get', src)).status).toBe(200);
    expect(await answer(id, 'ordonnancement', figure(src))).toBe(204);
    expect(
      await answer(
        id,
        'ordonnancement',
        figure('/api/assessments/999/images/1'),
      ),
    ).toBe(400);
  });

  it('fige le contenu du test dès qu’une copie est commencée', async () => {
    const test = await createTest();
    await start(test);

    await expect(
      assessments.setContent(test, {
        content: { type: 'doc', content: blocksOf(QUIZ) },
        points: [4],
      }),
    ).rejects.toThrow('Une copie de ce test est commencée');
  });

  it('n’ouvre qu’une copie à la fois', async () => {
    const test = await createTest();

    const papers = await Promise.all([start(test), start(test), start(test)]);

    expect(new Set(papers.map(({ id }) => id)).size).toBe(1);
  });

  it('ne commence ni un test vide, ni un test absent, et supprime les copies avec leur test', async () => {
    const { id: empty } = await assessments.create('UTC502', 'Vide');
    const test = await createTest();
    const { id } = await start(test);

    expect(
      (await client('post', `/api/assessments/${empty}/papers`)).status,
    ).toBe(400);
    expect((await client('post', '/api/assessments/999/papers')).status).toBe(
      404,
    );
    expect((await client('delete', `/api/assessments/${test}`)).status).toBe(
      204,
    );
    expect((await client('get', `/api/assessment-papers/${id}`)).status).toBe(
      404,
    );
  });

  describe('d’un examen', () => {
    it('compte le temps dès le début de la copie, même page fermée', async () => {
      const exam = await startExam();
      expect(exam.clock).toMatchObject({
        durationMinutes: 120,
        isPaused: false,
      });
      expect(exam.clock?.elapsedSeconds).toBeLessThan(5);

      await elapse(exam.id, 30);

      const { clock } = await read(exam.id);
      expect(clock?.elapsedSeconds).toBeGreaterThanOrEqual(1800);
      expect(clock?.elapsedSeconds).toBeLessThan(1805);
    });

    it('s’arrête en pause, sans montrer le sujet ni accepter de réponse', async () => {
      const { id } = await startExam();
      await elapse(id, 30);

      const paused = await act(id, 'pause');

      expect(paused.status).toBe(200);
      expect(paused.body.clock?.isPaused).toBe(true);
      expect(paused.body.content).toBeNull();
      expect((await read(id)).content).toBeNull();
      expect(
        await answer(id, 'ordonnancement', { answer: documentOf('P1') }),
      ).toBe(409);
      // Recommencer ne fait pas repartir le temps.
      const test = paused.body.assessment.id;
      expect((await start(test)).clock?.isPaused).toBe(true);

      const resumed = await act(id, 'resume');
      expect(resumed.body.content).not.toBeNull();
      expect(resumed.body.clock?.isPaused).toBe(false);
      expect(resumed.body.clock?.elapsedSeconds).toBeGreaterThanOrEqual(1800);
      expect(resumed.body.clock?.elapsedSeconds).toBeLessThan(1805);
    });

    it('se rend de lui-même à la fin du temps, avec les réponses enregistrées', async () => {
      const { id, assessment } = await startExam();
      await answer(id, 'qcm-1', {
        checked: [
          [true, false],
          [false, true],
        ],
      });
      await elapse(id, 125);

      // Rien n'a lu la copie depuis l'échéance : l'écriture est refusée quand même.
      expect(
        await answer(id, 'ordonnancement', { answer: documentOf('P1') }),
      ).toBe(409);
      const paper = await read(id);
      expect(paper.parts).toMatchObject([
        { score: 4 },
        { answer: null, score: null },
      ]);
      expect(paper.clock?.elapsedSeconds).toBe(7200);
      expect((await act(id, 'pause')).status).toBe(409);
      // Rendue à l'échéance, pas à l'heure où on la rouvre.
      const late = Date.now() - new Date(paper.submittedAt ?? 0).getTime();
      expect(late).toBeGreaterThan(290_000);
      expect(await summary()).toMatchObject({
        durationMinutes: 120,
        isStarted: false,
      });
      expect((await start(assessment.id)).id).not.toBe(id);
    });

    it('compte les pauses à part : le temps restant est le même après', async () => {
      const { id } = await startExam();
      await elapse(id, 100);
      await act(id, 'pause');
      await act(id, 'resume');
      await elapse(id, 15);
      expect((await read(id)).submittedAt).toBeNull();

      await elapse(id, 6);
      expect((await read(id)).submittedAt).not.toBeNull();
    });

    it('garde le temps passé d’un examen rendu avant la fin', async () => {
      const { id } = await startExam();
      await elapse(id, 45);

      const { clock } = await submit(id);

      expect(clock?.isPaused).toBe(false);
      expect(clock?.elapsedSeconds).toBeGreaterThanOrEqual(2700);
      expect(clock?.elapsedSeconds).toBeLessThan(2705);
    });
  });

  it('ne chronomètre pas un entraînement', async () => {
    const paper = await start(await createTest());

    expect(paper.clock).toBeNull();
    expect((await act(paper.id, 'pause')).status).toBe(400);
  });
});
