import { Graph } from '@maxgraph/core';
import example from '../../../../../contracts/diagram-state.example.json';
import { Diagram, DiagramNode } from './diagram';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';
import { setActivities, stateAlerts, stateSelection } from './state-editing';

const EXAMPLE = example as Diagram;

describe('édition d’un diagramme d’états-transitions', () => {
  let container: HTMLElement;
  let graph: Graph;

  function select(id: string): void {
    const cell = graph.getDataModel().getCell(id);
    if (!cell) {
      throw new Error(`Cellule absente : ${id}`);
    }
    graph.setSelectionCell(cell);
  }

  function node(id: string): DiagramNode {
    const found = readDiagram(graph).nodes.find((entry) => entry.id === id);
    if (!found) {
      throw new Error(`Forme absente : ${id}`);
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

  it('relit à l’identique le diagramme d’exemple partagé avec l’API', () => {
    expect(readDiagram(graph)).toEqual(EXAMPLE);
  });

  it('montre les activités de l’état sélectionné, et rien pour un état initial', () => {
    select('preparation');
    expect(stateSelection(graph)).toEqual({
      name: 'En préparation',
      activities: { entry: 'réserver le stock', do: 'préparer le colis', exit: 'imprimer le bon' },
    });

    select('attente');
    expect(stateSelection(graph)).toEqual({ name: 'En attente', activities: {} });

    select('debut');
    expect(stateSelection(graph)).toBeNull();
  });

  it('pose des activités sur un état, qui s’agrandit pour les montrer', () => {
    select('attente');

    setActivities(graph, { entry: '  relancer le client ', do: '   ' });

    const changed = node('attente');
    expect(changed.activities).toEqual({ entry: 'relancer le client' });
    expect(changed.height).toBe(70);
    expect(changed.width).toBeGreaterThanOrEqual(140);
  });

  it('retire les activités quand toutes sont vidées, en une étape annulable', () => {
    select('preparation');

    setActivities(graph, { entry: '', do: '', exit: '' });

    expect(node('preparation').activities).toBeUndefined();
  });

  it('ne change rien si la sélection n’est pas un état', () => {
    select('fin');

    setActivities(graph, { entry: 'x' });

    expect(readDiagram(graph)).toEqual(EXAMPLE);
  });
});

describe('stateAlerts', () => {
  const state = (id: string, text?: string): DiagramNode => ({
    id,
    shape: 'state',
    x: 0,
    y: 0,
    width: 120,
    height: 50,
    text,
  });
  const initial = (id: string): DiagramNode => ({
    id,
    shape: 'initial',
    x: 0,
    y: 0,
    width: 20,
    height: 20,
  });
  const diagram = (nodes: DiagramNode[]): Diagram => ({
    version: 1,
    mode: 'state',
    nodes,
    edges: [],
  });

  it('ne signale rien pour l’exemple, ni pour un diagramme vide', () => {
    expect(stateAlerts(EXAMPLE)).toEqual([]);
    expect(stateAlerts(diagram([]))).toEqual([]);
  });

  it('signale un état sans nom et l’absence d’état initial', () => {
    expect(stateAlerts(diagram([state('a', ' ')]))).toEqual([
      'Un état n’a pas de nom.',
      'Le diagramme n’a pas d’état initial.',
    ]);
  });

  it('signale plusieurs états initiaux', () => {
    expect(stateAlerts(diagram([initial('i'), initial('j'), state('a', 'A')]))).toEqual([
      'Le diagramme a plusieurs états initiaux.',
    ]);
  });
});
