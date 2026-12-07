import { Cell } from '@maxgraph/core';
import classExample from '../../../../../contracts/diagram-class.example.json';
import meriseExample from '../../../../../contracts/diagram-merise.example.json';
import useCaseExample from '../../../../../contracts/diagram-use-case.example.json';
import example from '../../../../../contracts/diagram.example.json';
import { Diagram } from './diagram';
import { createGraph, drawDiagram, endLabelPlace, readDiagram } from './diagram-graph';
import { renderDiagram } from './diagram-renderer';

function roundTrip(diagram: Diagram): Diagram {
  const container = document.createElement('div');
  document.body.append(container);
  const graph = createGraph(container);
  try {
    drawDiagram(graph, diagram);
    return readDiagram(graph);
  } finally {
    graph.destroy();
    container.remove();
  }
}

describe('readDiagram', () => {
  // Le même fichier est validé par la liste blanche de l'API : ce que l'éditeur de schémas
  // relit doit rester dans le format.
  it('relit à l’identique le schéma d’exemple partagé avec l’API', () => {
    const diagram = example as Diagram;
    // Un groupe ne dessine rien : son style n'est pas gardé.
    const expected = {
      ...diagram,
      nodes: diagram.nodes.map((node) =>
        node.shape === 'group'
          ? {
              id: node.id,
              shape: node.shape,
              x: node.x,
              y: node.y,
              width: node.width,
              height: node.height,
            }
          : node,
      ),
      // Tracé droit, flèche pleine à l'arrivée et aucune pointe au départ sont les valeurs
      // par défaut : ils ne s'écrivent pas.
      edges: diagram.edges.map((edge) => {
        const { routing, endArrow, ...rest } = edge;
        return {
          ...rest,
          ...(routing === 'orthogonal' ? { routing } : {}),
          ...(endArrow && endArrow !== 'arrow' ? { endArrow } : {}),
        };
      }),
    };

    const read = roundTrip(diagram);

    expect(read.nodes).toEqual(expect.arrayContaining(expected.nodes));
    expect(read.nodes).toHaveLength(expected.nodes.length);
    expect(read.edges).toEqual(expected.edges);
  });

  it('garde l’ordre d’empilement, une forme parente avant celles qu’elle porte', () => {
    const read = roundTrip(example as Diagram);
    const ids = read.nodes.map((node) => node.id);

    expect(ids.indexOf('zone')).toBeLessThan(ids.indexOf('poste'));
    expect(ids.indexOf('grappe')).toBeLessThan(ids.indexOf('copie-1'));
    expect(ids.indexOf('copie-1')).toBeLessThan(ids.indexOf('copie-2'));
  });

  it('donne un identifiant unique à une forme et à un lien créés à la main', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const graph = createGraph(container);
    drawDiagram(graph, {
      version: 1,
      mode: 'free',
      nodes: [{ id: 'node-1', shape: 'rectangle', x: 0, y: 0, width: 100, height: 50 }],
      edges: [],
    });
    const parent = graph.getDefaultParent();
    const added = graph.insertVertex({ parent, position: [200, 0], size: [100, 50] });
    added.setId('');
    const link = graph.insertEdge({ parent, source: added, target: parent.getChildren()[0] });
    link.setId('');

    const read = readDiagram(graph);

    expect(read.nodes.map((node) => node.id)).toEqual(['node-1', 'node-2']);
    expect(read.edges).toEqual([{ id: 'edge-2', source: 'node-2', target: 'node-1' }]);
    expect(readDiagram(graph)).toEqual(read);
    graph.destroy();
    container.remove();
  });

  it('relit à l’identique le schéma Merise d’exemple : mode, attributs, cardinalités', () => {
    const diagram = meriseExample as Diagram;

    expect(roundTrip(diagram)).toEqual(diagram);
  });

  it('relit à l’identique le diagramme de cas d’utilisation d’exemple partagé avec l’API', () => {
    const diagram = useCaseExample as Diagram;

    expect(roundTrip(diagram)).toEqual(diagram);
  });

  it('relit à l’identique le diagramme de classes d’exemple partagé avec l’API', () => {
    const diagram = classExample as Diagram;

    expect(roundTrip(diagram)).toEqual(diagram);
  });

  it('donne de nouveaux identifiants aux membres d’une classe copiée', () => {
    const diagram = classExample as Diagram;
    const [first] = diagram.nodes;
    const copied = { ...diagram, nodes: [first, { ...first, id: 'copie' }], edges: [] };

    const [original, copy] = roundTrip(copied).nodes;

    expect(original.members?.map((member) => member.id)).toEqual(['payable-payer']);
    expect(copy.members?.map((member) => member.id)).toEqual(['member-1']);
  });

  it('garde une pointe demandée sur un lien Merise, qui n’en a pas par défaut', () => {
    const diagram = meriseExample as Diagram;
    const [first, ...others] = diagram.edges;
    const pointed = { ...diagram, edges: [{ ...first, endArrow: 'arrow' as const }, ...others] };

    expect(roundTrip(pointed).edges[0]).toEqual(pointed.edges[0]);
  });
});

describe('note', () => {
  function sizeAfter(text: string): { x: number; y: number; width: number; height: number } {
    const container = document.createElement('div');
    document.body.append(container);
    const graph = createGraph(container);
    try {
      drawDiagram(graph, {
        version: 1,
        mode: 'free',
        nodes: [{ id: 'n', shape: 'note', x: 40, y: 60, width: 140, height: 70 }],
        edges: [],
      });
      const cell = graph.getDataModel().getCell('n');
      if (!cell) {
        throw new Error('Note absente');
      }
      graph.cellLabelChanged(cell, text, false);
      const { x, y, width, height } = readDiagram(graph).nodes[0];
      return { x, y, width, height };
    } finally {
      graph.destroy();
      container.remove();
    }
  }

  it('prend la taille de son texte quand il change, sans bouger son coin', () => {
    const short = sizeAfter('À revoir');
    const long = sizeAfter('Paiement par carte seulement, sans frais supplémentaires');
    const tall = sizeAfter('Un\nDeux\nTrois\nQuatre');

    expect(short).toMatchObject({ x: 40, y: 60 });
    expect(long.width).toBeGreaterThan(short.width);
    expect(long.height).toBe(short.height);
    expect(tall.height).toBeGreaterThan(short.height);
  });
});

describe('lien en boucle', () => {
  it('suit sa forme quand elle se déplace', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const graph = createGraph(container);
    drawDiagram(graph, {
      version: 1,
      mode: 'free',
      nodes: [{ id: 'a', shape: 'rectangle', x: 0, y: 0, width: 100, height: 60 }],
      edges: [
        {
          id: 'boucle',
          source: 'a',
          target: 'a',
          points: [
            { x: 130, y: 10 },
            { x: 130, y: 50 },
          ],
        },
      ],
    });

    graph.moveCells([graph.getDataModel().getCell('a') as Cell], 40, 20);
    const moved = readDiagram(graph);
    graph.destroy();
    container.remove();

    expect(moved.nodes[0]).toMatchObject({ x: 40, y: 20 });
    expect(moved.edges[0].points).toEqual([
      { x: 170, y: 30 },
      { x: 170, y: 70 },
    ]);
  });
});

describe('association renommée', () => {
  function renamed(name: string): { x: number; y: number; width: number; height: number } {
    const container = document.createElement('div');
    document.body.append(container);
    const graph = createGraph(container);
    try {
      drawDiagram(graph, meriseExample as Diagram);
      const cell = graph.getDataModel().getCell('passe');
      if (!cell) {
        throw new Error('Association absente');
      }
      graph.cellLabelChanged(cell, name, false);
      const { x, y, width, height } =
        readDiagram(graph).nodes.find((node) => node.id === 'passe') ?? {};
      return { x: x ?? 0, y: y ?? 0, width: width ?? 0, height: height ?? 0 };
    } finally {
      graph.destroy();
      container.remove();
    }
  }

  it('prend la largeur de son nouveau nom, autour du même centre', () => {
    // « passe » : 80 de large à partir de 330, soit un centre à 370.
    expect(renamed('est composée de')).toEqual({ x: 290, y: 95, width: 160, height: 40 });
  });

  it('s’arrête à la largeur maximale et gagne une ligne', () => {
    expect(renamed('est rattachée administrativement à')).toEqual({
      x: 270,
      y: 85,
      width: 200,
      height: 60,
    });
  });
});

describe('renderDiagram en mode Merise', () => {
  function texts(): (string | null)[] {
    const drawing = renderDiagram(meriseExample as Diagram);
    return [...drawing.querySelectorAll('text')].map((text) => text.textContent);
  }

  it('écrit le nom des entités, leurs attributs et les cardinalités', () => {
    const written = texts();

    expect(written).toEqual(expect.arrayContaining(['Client', 'numéro', 'prix unitaire']));
    expect(written).toEqual(expect.arrayContaining(['0,n', 'parrain', 'filleul']));
  });

  it('écrit entre parenthèses la cardinalité d’une identification relative', () => {
    expect(texts()).toContain('(1,1)');
  });

  it('écrit sur deux lignes un nom d’association trop long', () => {
    const diagram = meriseExample as Diagram;
    const long = {
      ...diagram,
      nodes: diagram.nodes.map((node) =>
        node.id === 'passe' ? { ...node, text: 'est rattachée administrativement à' } : node,
      ),
    };

    const written = [...renderDiagram(long).querySelectorAll('text')].map(
      (text) => text.textContent,
    );

    expect(written).toEqual(expect.arrayContaining(['est rattachée', 'administrativement à']));
  });
});

describe('endLabelPlace', () => {
  it('écrit au-dessus et au-dessous d’un trait horizontal, au-delà de la forme', () => {
    const end = { x: 100, y: 50 };

    expect(endLabelPlace(end, { x: 300, y: 50 }, 20, 1)).toEqual({ x: 128, y: 39 });
    expect(endLabelPlace(end, { x: 300, y: 50 }, 20, -1)).toEqual({ x: 128, y: 61 });
    // Vers la gauche, le texte reste au-dessus pour le même côté.
    expect(endLabelPlace(end, { x: 0, y: 50 }, 20, 1)).toEqual({ x: 72, y: 39 });
  });

  it('écrit à droite et à gauche d’un trait vertical, sans le toucher', () => {
    const end = { x: 100, y: 50 };

    expect(endLabelPlace(end, { x: 100, y: 200 }, 20, 1)).toEqual({ x: 121, y: 68 });
    expect(endLabelPlace(end, { x: 100, y: 200 }, 20, -1)).toEqual({ x: 79, y: 68 });
  });
});
