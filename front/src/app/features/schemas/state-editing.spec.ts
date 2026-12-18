import { Graph } from '@maxgraph/core';
import example from '../../../../../contracts/diagram-state.example.json';
import { Diagram, DiagramNode } from './diagram';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';
import {
  addSelfTransition,
  setActivities,
  setTransition,
  stateAlerts,
  stateSelection,
  transitionSelection,
} from './state-editing';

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

  it('écrit sur la transition son événement, sa garde et son action', () => {
    const label = (id: string): string | null => graph.getLabel(graph.getDataModel().getCell(id));

    expect(label('t2')).toBe('paiement reçu');
    expect(label('t4')).toBe('[colis complet] / expédier');
    expect(label('t6')).toBe('relance / envoyer un rappel');
  });

  it('montre les parties de la transition sélectionnée et nomme ses bouts', () => {
    select('t4');
    expect(transitionSelection(graph)).toEqual({
      source: 'un point de choix',
      target: 'l’état final',
      event: '',
      guard: 'colis complet',
      action: 'expédier',
    });

    select('t2');
    expect(transitionSelection(graph)).toMatchObject({
      source: '« En attente »',
      target: '« En préparation »',
      event: 'paiement reçu',
    });

    select('attente');
    expect(transitionSelection(graph)).toBeNull();
  });

  it('change une partie de la transition sans toucher aux autres, et retire celle qu’on vide', () => {
    select('t4');

    setTransition(graph, { event: ' contrôle fait ', action: '  ' });

    expect(readDiagram(graph).edges.find((edge) => edge.id === 't4')).toEqual({
      id: 't4',
      source: 'controle',
      target: 'fin',
      event: 'contrôle fait',
      guard: 'colis complet',
    });
  });

  it('ajoute à l’état sélectionné une transition réflexive, en boucle sur son dessus et sélectionnée', () => {
    select('preparation');

    addSelfTransition(graph);

    const added = readDiagram(graph).edges.at(-1);
    expect(added).toMatchObject({
      source: 'preparation',
      target: 'preparation',
      points: [
        { x: 520, y: 0 },
        { x: 560, y: 0 },
      ],
    });
    expect(added?.endArrow).toBeUndefined();
    expect(transitionSelection(graph)).toMatchObject({ source: '« En préparation »' });
  });

  it('n’ajoute pas de transition réflexive à un pseudo-état', () => {
    select('debut');

    addSelfTransition(graph);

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

  it('signale les transitions mal posées', () => {
    const nodes = [
      initial('i'),
      state('a', 'A'),
      { ...initial('f'), shape: 'final' as const },
      { ...initial('c'), shape: 'choice' as const },
    ];
    const edges = [
      { id: 't1', source: 'a', target: 'i' },
      { id: 't2', source: 'f', target: 'a' },
      { id: 't3', source: 'c', target: 'a', event: 'sans garde' },
      { id: 't4', source: 'c', target: 'f', guard: 'prêt' },
    ];

    expect(stateAlerts({ ...diagram(nodes), edges })).toEqual([
      'Une transition arrive sur l’état initial : il n’a que des départs.',
      'Une transition part de l’état final : il n’a que des arrivées.',
      'Une transition sort d’un point de choix sans garde.',
    ]);
  });

  it('signale plusieurs états initiaux', () => {
    expect(stateAlerts(diagram([initial('i'), initial('j'), state('a', 'A')]))).toEqual([
      'Le diagramme a plusieurs états initiaux.',
    ]);
  });
});
