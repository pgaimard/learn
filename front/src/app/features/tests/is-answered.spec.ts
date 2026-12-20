import { isAnswered } from './is-answered';

describe('isAnswered', () => {
  it('reconnaît une réponse à un QCM à sa première case cochée', () => {
    expect(isAnswered(null)).toBe(false);
    expect(isAnswered({ checked: [[false, false], []] })).toBe(false);
    expect(isAnswered({ checked: [[false, false], [true]] })).toBe(true);
  });

  it('ne compte pas une réponse vidée de son texte', () => {
    const paragraph = (text: string) => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });

    expect(isAnswered({ type: 'doc', content: [{ type: 'paragraph' }] })).toBe(false);
    expect(isAnswered(paragraph(' '))).toBe(false);
    expect(isAnswered(paragraph('P1, P2'))).toBe(true);
    expect(isAnswered({ type: 'doc', content: [{ type: 'figure' }] })).toBe(true);
  });
});
