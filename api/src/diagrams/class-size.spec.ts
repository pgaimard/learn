import { readFileSync } from 'node:fs';
import { classSize } from './class-size.js';
import { Diagram } from './diagram.js';
import { layoutDiagram } from './layout-diagram.js';

const example = JSON.parse(
  readFileSync(
    new URL('../../../contracts/diagram-class.example.json', import.meta.url),
    'utf8',
  ),
) as Diagram;

describe('classSize', () => {
  // L'exemple partagé porte les hauteurs que l'éditeur donne à ses classes.
  it.each(example.nodes.filter((node) => node.shape === 'class'))(
    'donne à la classe « $text » la hauteur que lui donne l’éditeur',
    ({ height, ...node }) => {
      expect(classSize(node).height).toBe(height);
    },
  );

  it('compte une ligne par membre et un compartiment pour les opérations', () => {
    const size = classSize({
      id: 'c',
      shape: 'class',
      text: 'Compte',
      members: [
        { id: 'm1', kind: 'attribute', name: 'solde', type: 'Real' },
        { id: 'm2', kind: 'operation', name: 'crediter' },
        { id: 'm3', kind: 'operation', name: 'debiter' },
      ],
    });

    // Un bandeau de 30, une ligne puis deux de 20, et 12 de marge par compartiment.
    expect(size.height).toBe(120);
  });

  it('mesure une signature au plus près : espaces et ponctuation sont étroits', () => {
    const size = classSize({
      id: 'c',
      shape: 'class',
      text: 'Commande',
      members: [
        {
          id: 'm1',
          kind: 'operation',
          name: 'ajouter',
          visibility: 'public',
          parameters: [
            { name: 'article', type: 'Article' },
            { name: 'quantite', type: 'Integer' },
          ],
        },
      ],
    });

    // À l'écran, cette signature de 48 caractères mesure 254 px en corps 13.
    expect(size.width).toBe(320);
  });

  it('ne donne à une énumération sans opération que le compartiment de ses valeurs', () => {
    const size = classSize({
      id: 'e',
      shape: 'class',
      text: 'Etat',
      classKind: 'enumeration',
      members: [{ id: 'v1', kind: 'attribute', name: 'OUVERT' }],
    });

    // Un bandeau de 48 avec le stéréotype, une ligne de 20 et 12 de marge.
    expect(size.height).toBe(80);
  });
});

describe('layoutDiagram, diagramme de classes', () => {
  it('donne à une classe placée la hauteur de ses membres, sans la rétrécir en largeur', () => {
    const placed = layoutDiagram({
      version: 1,
      mode: 'class',
      nodes: [
        {
          id: 'c',
          shape: 'class',
          text: 'Compte',
          x: 40,
          y: 40,
          width: 300,
          height: 200,
          members: [
            { id: 'm1', kind: 'attribute', name: 'solde' },
            { id: 'm2', kind: 'operation', name: 'crediter' },
          ],
        },
      ],
      edges: [],
    });

    expect(placed.nodes[0]).toMatchObject({
      x: 40,
      y: 40,
      width: 300,
      height: 100,
    });
  });
});
