import { Diagram } from './diagram.js';
import { diagramText } from './diagram-text.js';

describe('diagramText', () => {
  it('donne les textes des formes puis les étiquettes des liens, un par ligne', () => {
    const diagram: Diagram = {
      version: 1,
      mode: 'free',
      nodes: [
        {
          id: 'a',
          shape: 'rectangle',
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          text: 'Client',
        },
        { id: 'b', shape: 'group', x: 0, y: 0, width: 10, height: 10 },
        {
          id: 'c',
          shape: 'note',
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          text: ' Base de\ndonnées ',
        },
      ],
      edges: [
        { id: 'd', source: 'a', target: 'c', label: 'lit' },
        { id: 'e', source: 'c', target: 'a', label: '  ' },
      ],
    };

    expect(diagramText(diagram)).toBe('Client\nBase de données\nlit');
  });

  it('donne aussi le nom des membres d’une classe', () => {
    const diagram: Diagram = {
      version: 1,
      mode: 'class',
      nodes: [
        {
          id: 'c',
          shape: 'class',
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          text: 'Commande',
          members: [
            { id: 'm1', kind: 'attribute', name: 'date', type: 'Date' },
            { id: 'm2', kind: 'operation', name: 'valider' },
          ],
        },
      ],
      edges: [],
    };

    expect(diagramText(diagram)).toBe('Commande\ndate\nvalider');
  });

  it('donne aussi les activités d’un état et ce que dit une transition', () => {
    const diagram: Diagram = {
      version: 1,
      mode: 'state',
      nodes: [
        {
          id: 'a',
          shape: 'state',
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          text: 'En préparation',
          activities: { entry: 'réserver le stock', exit: 'imprimer le bon' },
        },
      ],
      edges: [
        {
          id: 't',
          source: 'a',
          target: 'a',
          event: 'relance',
          guard: 'délai dépassé',
          action: 'envoyer un rappel',
        },
      ],
    };

    expect(diagramText(diagram)).toBe(
      'En préparation\nréserver le stock\nimprimer le bon\nrelance\ndélai dépassé\nenvoyer un rappel',
    );
  });
});
