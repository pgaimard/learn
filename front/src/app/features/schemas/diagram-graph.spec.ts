import example from '../../../../../contracts/diagram.example.json';
import { Diagram } from './diagram';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';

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
});
