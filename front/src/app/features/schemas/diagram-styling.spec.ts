import { Graph } from '@maxgraph/core';
import { Diagram, DiagramEdge, DiagramNode } from './diagram';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';
import { applyStyle, selectionStyle } from './diagram-styling';

const DIAGRAM: Diagram = {
  version: 1,
  mode: 'free',
  nodes: [
    { id: 'a', shape: 'rectangle', x: 0, y: 0, width: 100, height: 40, color: 'teal' },
    { id: 'b', shape: 'text', x: 200, y: 0, width: 100, height: 40, text: 'Titre' },
    { id: 'groupe', shape: 'group', x: 0, y: 100, width: 250, height: 40 },
    { id: 'c', shape: 'ellipse', x: 0, y: 100, width: 100, height: 40, parent: 'groupe' },
    { id: 'd', shape: 'note', x: 150, y: 100, width: 100, height: 40, parent: 'groupe' },
  ],
  edges: [
    {
      id: 'lien',
      source: 'a',
      target: 'b',
      routing: 'orthogonal',
      points: [{ x: 150, y: 60 }],
    },
  ],
};

describe('styles de la sélection', () => {
  let container: HTMLElement;
  let graph: Graph;

  function select(...ids: string[]): void {
    const model = graph.getDataModel();
    graph.setSelectionCells(ids.flatMap((id) => model.getCell(id) ?? []));
  }

  function node(id: string): DiagramNode | undefined {
    return readDiagram(graph).nodes.find((entry) => entry.id === id);
  }

  function edge(): DiagramEdge {
    return readDiagram(graph).edges[0];
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    graph = createGraph(container);
    drawDiagram(graph, DIAGRAM);
  });

  afterEach(() => {
    graph.destroy();
    container.remove();
  });

  it('ne montre rien sans sélection', () => {
    expect(selectionStyle(graph)).toBeNull();
  });

  it('montre le style de la forme sélectionnée, valeurs par défaut comprises', () => {
    select('a');

    expect(selectionStyle(graph)).toEqual({ color: 'teal', strokeWidth: 1, textSize: 'medium' });
  });

  it('montre les réglages d’un lien dès que la sélection en contient un', () => {
    select('a', 'lien');

    expect(selectionStyle(graph)?.link).toEqual({
      routing: 'orthogonal',
      startArrow: 'none',
      endArrow: 'arrow',
      dashed: false,
    });
  });

  it('change la couleur, le trait et le texte d’une forme sans toucher au reste', () => {
    select('a');

    applyStyle(graph, { color: 'pink' });
    applyStyle(graph, { strokeWidth: 3 });
    applyStyle(graph, { textSize: 'small' });

    expect(node('a')).toEqual({
      ...DIAGRAM.nodes[0],
      color: 'pink',
      strokeWidth: 3,
      textSize: 'small',
    });
    expect(node('b')).toEqual(DIAGRAM.nodes[1]);
  });

  it('revient à la couleur neutre', () => {
    select('a');

    applyStyle(graph, { color: 'neutral' });

    expect(node('a')?.color).toBeUndefined();
  });

  it('applique le réglage d’un groupe aux formes qu’il porte', () => {
    select('groupe');

    applyStyle(graph, { color: 'amber' });

    expect(node('c')?.color).toBe('amber');
    expect(node('d')?.color).toBe('amber');
    expect(node('groupe')).toEqual(DIAGRAM.nodes[2]);
    expect(selectionStyle(graph)?.color).toBe('amber');
  });

  it('règle les pointes et le pointillé d’un lien', () => {
    select('lien');

    applyStyle(graph, { startArrow: 'diamond-filled' });
    applyStyle(graph, { endArrow: 'triangle' });
    applyStyle(graph, { dashed: true });

    expect(edge()).toMatchObject({
      startArrow: 'diamond-filled',
      endArrow: 'triangle',
      dashed: true,
    });
    expect(edge().points).toEqual([{ x: 150, y: 60 }]);
  });

  it('retire les coudes d’un lien qui redevient droit', () => {
    select('lien');

    applyStyle(graph, { routing: 'straight' });

    expect(edge().routing).toBeUndefined();
    expect(edge().points).toBeUndefined();
  });

  it('n’applique pas à une forme un réglage réservé aux liens', () => {
    select('a', 'lien');

    applyStyle(graph, { dashed: true });

    expect(node('a')).toEqual(DIAGRAM.nodes[0]);
    expect(edge().dashed).toBe(true);
  });
});
