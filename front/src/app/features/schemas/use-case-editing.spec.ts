import { Graph } from '@maxgraph/core';
import example from '../../../../../contracts/diagram-use-case.example.json';
import { Diagram } from './diagram';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';
import { setRelation, useCaseAlerts, useCaseSelection } from './use-case-editing';

const EXAMPLE = example as Diagram;

describe('édition d’un diagramme de cas d’utilisation', () => {
  let container: HTMLElement;
  let graph: Graph;

  function select(id: string): void {
    const cell = graph.getDataModel().getCell(id);
    if (!cell) {
      throw new Error(`Cellule absente : ${id}`);
    }
    graph.setSelectionCell(cell);
  }

  function edge(id: string): Diagram['edges'][number] {
    const found = readDiagram(graph).edges.find((entry) => entry.id === id);
    if (!found) {
      throw new Error(`Lien absent : ${id}`);
    }
    return found;
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    graph = createGraph(container);
    drawDiagram(graph, EXAMPLE);
  });

  afterEach(() => {
    graph.destroy();
    container.remove();
  });

  it('montre la nature du lien sélectionné et ce qu’il relie', () => {
    select('e2');

    expect(useCaseSelection(graph)).toEqual({
      relation: 'include',
      source: 'Passer une commande',
      target: 'Payer',
    });
  });

  it('montre une association pour un lien sans nature, et rien pour une forme', () => {
    select('e1');
    expect(useCaseSelection(graph)?.relation).toBeNull();

    select('client');
    expect(useCaseSelection(graph)).toBeNull();
  });

  it('donne sa nature à un lien, puis la retire', () => {
    const association = { id: 'e1', source: 'client', target: 'commander' };
    select('e1');

    setRelation(graph, 'extend');
    expect(edge('e1')).toEqual({ ...association, relation: 'extend' });

    setRelation(graph, null);
    expect(edge('e1')).toEqual(association);
  });
});

describe('useCaseAlerts', () => {
  function withEdges(edges: Diagram['edges']): Diagram {
    return { ...EXAMPLE, edges };
  }

  it('ne signale rien dans le diagramme d’exemple', () => {
    expect(useCaseAlerts(EXAMPLE)).toEqual([]);
  });

  it('signale un acteur, un cas ou une frontière sans nom', () => {
    const diagram: Diagram = {
      ...EXAMPLE,
      nodes: EXAMPLE.nodes.map((node) =>
        node.id === 'client' || node.id === 'payer' ? { ...node, text: ' ' } : node,
      ),
    };

    expect(useCaseAlerts(diagram)).toEqual(
      expect.arrayContaining(['Un acteur n’a pas de nom.', 'Un cas d’utilisation n’a pas de nom.']),
    );
  });

  it('signale une inclusion qui ne relie pas deux cas', () => {
    const alerts = useCaseAlerts(
      withEdges([{ id: 'e', source: 'client', target: 'payer', relation: 'include' }]),
    );

    expect(alerts).toEqual([
      'Le lien entre « Client » et « Payer » est une inclusion ou une extension : il relie deux cas d’utilisation.',
    ]);
  });

  it('signale une généralisation entre un acteur et un cas', () => {
    const alerts = useCaseAlerts(
      withEdges([{ id: 'e', source: 'membre', target: 'payer', relation: 'generalization' }]),
    );

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toContain('est une généralisation');
  });

  it('signale un lien sans nature entre deux cas ou entre deux acteurs', () => {
    const alerts = useCaseAlerts(
      withEdges([
        { id: 'a', source: 'commander', target: 'payer' },
        { id: 'b', source: 'membre', target: 'client' },
      ]),
    );

    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toContain('inclusion, extension ou généralisation');
    expect(alerts[1]).toContain('entre deux acteurs, c’est une généralisation');
  });

  it('signale un lien accroché à la frontière du système, et laisse libre celui d’une note', () => {
    const alerts = useCaseAlerts(
      withEdges([
        { id: 'a', source: 'client', target: 'boutique' },
        { id: 'b', source: 'remarque', target: 'boutique' },
      ]),
    );

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toContain('s’accroche à la frontière du système');
  });
});
