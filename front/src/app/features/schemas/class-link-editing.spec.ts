import { Graph } from '@maxgraph/core';
import example from '../../../../../contracts/diagram-class.example.json';
import {
  classLinkAlerts,
  classLinkSelection,
  setClassLink,
  setClassRelation,
} from './class-link-editing';
import { Diagram, DiagramEdge, DiagramNode } from './diagram';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';

const EXAMPLE = example as Diagram;

describe('édition des liens d’un diagramme de classes', () => {
  let container: HTMLElement;
  let graph: Graph;

  function select(id: string): void {
    const cell = graph.getDataModel().getCell(id);
    if (!cell) {
      throw new Error(`Cellule absente : ${id}`);
    }
    graph.setSelectionCell(cell);
  }

  function edge(id: string): DiagramEdge {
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

  it('montre la nature et les bouts du lien sélectionné, et rien pour une classe', () => {
    select('e5');
    expect(classLinkSelection(graph)).toEqual({
      relation: 'composition',
      source: 'Commande',
      target: 'Ligne',
      hasEnds: true,
      navigability: 'forward',
      sourceMultiplicity: '1',
      targetMultiplicity: '1..*',
      sourceRole: '',
      targetRole: 'lignes',
    });

    select('e3');
    expect(classLinkSelection(graph)).toMatchObject({ relation: 'generalization', hasEnds: false });

    select('commande');
    expect(classLinkSelection(graph)).toBeNull();
  });

  it('retire multiplicités, rôles et navigabilité d’un lien devenu héritage', () => {
    select('e5');

    setClassRelation(graph, 'generalization');

    expect(edge('e5')).toEqual({
      id: 'e5',
      source: 'commande',
      target: 'ligne',
      relation: 'generalization',
    });
  });

  it('ne garde que le parcours vers l’arrivée quand une association devient agrégation', () => {
    select('e8');
    setClassRelation(graph, 'aggregation');
    expect(edge('e8').navigability).toBe('forward');

    setClassRelation(graph, null);
    setClassLink(graph, { navigability: 'backward' });
    setClassRelation(graph, 'composition');
    expect(edge('e8').navigability).toBeUndefined();
    expect(edge('e8').sourceRole).toBe('parrain');
  });

  it('change un bout sans toucher aux autres, et retire un texte vidé', () => {
    select('e6');

    setClassLink(graph, { targetRole: ' commandes ' });
    setClassLink(graph, { sourceRole: '' });
    setClassLink(graph, { navigability: 'forward' });

    expect(edge('e6')).toEqual({
      id: 'e6',
      source: 'client',
      target: 'commande',
      relation: 'aggregation',
      sourceMultiplicity: '1',
      targetMultiplicity: '0..*',
      targetRole: 'commandes',
      navigability: 'forward',
    });

    setClassLink(graph, { navigability: null });
    expect(edge('e6').navigability).toBeUndefined();
  });

  it('ne signale rien dans le diagramme d’exemple', () => {
    expect(classLinkAlerts(EXAMPLE)).toEqual([]);
  });

  it('signale les héritages, réalisations et multiplicités qui clochent', () => {
    const shape = (id: string, classKind?: DiagramNode['classKind']): DiagramNode => ({
      id,
      shape: 'class',
      x: 0,
      y: 0,
      width: 140,
      height: 60,
      text: id,
      ...(classKind ? { classKind } : {}),
    });
    const link = (source: string, target: string, extra: Partial<DiagramEdge>): DiagramEdge => ({
      id: `${source}-${target}-${extra.relation ?? 'a'}`,
      source,
      target,
      ...extra,
    });
    const diagram: Diagram = {
      version: 1,
      mode: 'class',
      nodes: [shape('A'), shape('B'), shape('I', 'interface'), shape('E', 'enumeration')],
      edges: [
        link('A', 'A', { relation: 'generalization' }),
        link('A', 'E', { relation: 'generalization' }),
        link('A', 'I', { relation: 'generalization' }),
        link('I', 'B', { relation: 'generalization' }),
        link('A', 'B', { relation: 'realization' }),
        link('A', 'B', { sourceMultiplicity: 'n', targetMultiplicity: '2..5' }),
        link('A', 'I', { relation: 'realization' }),
      ],
    };

    expect(classLinkAlerts(diagram)).toEqual([
      '« A » hérite d’elle-même.',
      'L’héritage entre « A » et « E » touche une énumération : une énumération n’hérite pas.',
      '« A » hérite de l’interface « I » : c’est une réalisation.',
      'L’interface « I » hérite de la classe « B » : une interface n’hérite que d’une interface.',
      'La réalisation entre « A » et « B » doit viser une interface.',
      'La multiplicité « n » du lien entre « A » et « B » n’est pas de la forme 1, 0..1, * ou 1..*.',
    ]);
  });
});
