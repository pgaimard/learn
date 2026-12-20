import { ContentNode } from '../../courses/content/content-node.js';
import { gradeOf, quizScore } from './paper-grading.js';

// QCM dont chaque question est donnée par ses choix : vrai pour une bonne réponse.
function quiz(...questions: boolean[][]): ContentNode {
  return {
    type: 'quiz',
    content: questions.map((choices) => ({
      type: 'quizQuestion',
      content: [
        { type: 'quizPrompt' },
        ...choices.map((correct) => ({
          type: 'quizChoice',
          attrs: { correct },
        })),
        { type: 'quizExplanation' },
      ],
    })),
  };
}

describe('quizScore', () => {
  const twoQuestions = quiz([true, false, true], [false, true]);

  it('compte les questions dont toutes les cases sont justes', () => {
    expect(
      quizScore(
        twoQuestions,
        [
          [true, false, true],
          [false, true],
        ],
        4,
      ),
    ).toBe(4);
    expect(
      quizScore(
        twoQuestions,
        [
          [true, false, true],
          [true, false],
        ],
        4,
      ),
    ).toBe(2);
  });

  it('ne donne pas de point partiel à une question', () => {
    expect(quizScore(twoQuestions, [[true, false, false]], 4)).toBe(0);
    expect(quizScore(twoQuestions, [[true, true, true]], 4)).toBe(0);
  });

  it('compte zéro sans réponse', () => {
    expect(quizScore(twoQuestions, [], 4)).toBe(0);
  });

  it('arrondit au centième', () => {
    expect(quizScore(quiz([true], [true], [true]), [[true], [true]], 4)).toBe(
      2.67,
    );
  });
});

describe('gradeOf', () => {
  it('ramène les points sur 20', () => {
    expect(gradeOf(7.5, 10)).toBe(15);
    expect(gradeOf(10, 30)).toBe(6.67);
  });
});
