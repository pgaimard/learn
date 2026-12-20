import { ContentNode } from '../content/content-node';
import { exportedContent } from './export-sections';

function heading(level: number, text: string): ContentNode {
  return { type: 'heading', attrs: { level }, content: [{ type: 'text', text }] };
}

function paragraph(text: string): ContentNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

function texts(blocks: ContentNode[]): string[] {
  const course = exportedContent({ type: 'doc', content: blocks });
  return (course.content ?? []).map((block) => block.content?.[0].text ?? '');
}

describe('exportedContent', () => {
  it('retire les évolutions technologiques et garde les compléments', () => {
    const exported = texts([
      heading(2, '1. La mémoire'),
      heading(3, '1.1 Compléments : le cache'),
      paragraph('Détail du cache.'),
      heading(3, '1.2 Évolutions technologiques : 64 bits'),
      paragraph('Aujourd’hui.'),
      heading(4, '1.2.1 Dans le détail'),
      paragraph('Encore aujourd’hui.'),
      heading(3, '1.3 Les adresses'),
      paragraph('Une adresse.'),
    ]);

    expect(exported).toEqual([
      '1. La mémoire',
      '1.1 Compléments : le cache',
      'Détail du cache.',
      '1.3 Les adresses',
      'Une adresse.',
    ]);
  });

  it('retire ce qui parle du document lui-même, jusqu’à la fin du cours', () => {
    const exported = texts([
      heading(2, 'Comment lire ce document'),
      paragraph('Mode d’emploi.'),
      heading(2, 'Structure du chapitre'),
      paragraph('Le plan.'),
      heading(2, '1. Le bus'),
      heading(2, '2. Écarts avec le cours d’origine'),
      paragraph('Table des écarts.'),
    ]);

    expect(exported).toEqual(['1. Le bus']);
  });

  it('garde une section dont le titre ne fait que ressembler', () => {
    const titles = ['2.4 Structure du datagramme', '2.5 L’évolution des technologies'];

    expect(texts(titles.map((title) => heading(3, title)))).toEqual(titles);
  });
});
