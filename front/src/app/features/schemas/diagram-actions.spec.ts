import { Graph } from '@maxgraph/core';
import { Diagram, DiagramNode } from './diagram';
import { isAvailable, nudge, runAction, selectionState } from './diagram-actions';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';

function node(id: string, x: number, y: number, extra: Partial<DiagramNode> = {}): DiagramNode {
  return { id, shape: 'rectangle', x, y, width: 100, height: 40, ...extra };
}

const DIAGRAM: Diagram = {
  version: 1,
  mode: 'free',
  nodes: [node('a', 0, 0), node('b', 150, 30), node('c', 500, 90)],
  edges: [{ id: 'lien', source: 'a', target: 'b' }],
};

describe('actions de l’éditeur de schémas', () => {
  let container: HTMLElement;
  let graph: Graph;

  function select(...ids: string[]): void {
    const cells = graph
      .getDefaultParent()
      .getChildren()
      .filter((cell) => ids.includes(cell.getId() ?? ''));
    graph.setSelectionCells(cells);
  }

  function shape(id: string): DiagramNode {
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
    drawDiagram(graph, DIAGRAM);
  });

  afterEach(() => {
    graph.destroy();
    container.remove();
  });

  it('ne propose que ce que la sélection permet', () => {
    expect(isAvailable('delete', selectionState(graph))).toBe(false);

    select('a');
    expect(isAvailable('duplicate', selectionState(graph))).toBe(true);
    expect(isAvailable('group', selectionState(graph))).toBe(false);
    expect(isAvailable('align-left', selectionState(graph))).toBe(false);

    select('a', 'b');
    expect(isAvailable('group', selectionState(graph))).toBe(true);
    expect(isAvailable('distribute-horizontal', selectionState(graph))).toBe(false);

    select('a', 'b', 'c');
    expect(isAvailable('distribute-horizontal', selectionState(graph))).toBe(true);
    expect(isAvailable('ungroup', selectionState(graph))).toBe(false);
  });

  it('ne compte pas un lien parmi les formes à aligner', () => {
    select('a', 'lien');

    expect(selectionState(graph)).toMatchObject({ count: 2, shapes: 1 });
  });

  it('duplique la sélection à côté de l’original et sélectionne la copie', () => {
    select('a');

    runAction(graph, 'duplicate');

    const nodes = readDiagram(graph).nodes;
    expect(nodes).toHaveLength(4);
    expect(nodes[3]).toMatchObject({ x: 20, y: 20, width: 100, height: 40 });
    expect(graph.getSelectionCells().map((cell) => cell.getId())).toEqual([nodes[3].id]);
  });

  it('groupe des formes sans les déplacer, puis les dégroupe', () => {
    select('a', 'b');

    runAction(graph, 'group');

    const grouped = readDiagram(graph).nodes;
    const group = grouped.find((entry) => entry.shape === 'group');
    expect(group).toMatchObject({ x: 0, y: 0, width: 250, height: 70 });
    expect(shape('a')).toMatchObject({ x: 0, y: 0, parent: group?.id });
    expect(shape('b')).toMatchObject({ x: 150, y: 30, parent: group?.id });
    expect(selectionState(graph).hasGroup).toBe(true);

    runAction(graph, 'ungroup');

    expect(readDiagram(graph).nodes.some((entry) => entry.shape === 'group')).toBe(false);
    expect(shape('a')).toEqual(node('a', 0, 0));
    expect(shape('b')).toEqual(node('b', 150, 30));
  });

  it('aligne les formes sur un bord', () => {
    select('a', 'b', 'c');

    runAction(graph, 'align-top');
    expect([shape('a').y, shape('b').y, shape('c').y]).toEqual([0, 0, 0]);

    runAction(graph, 'align-right');
    expect([shape('a').x, shape('b').x, shape('c').x]).toEqual([500, 500, 500]);
  });

  it('répartit les formes à intervalles égaux entre la première et la dernière', () => {
    select('a', 'b', 'c');

    runAction(graph, 'distribute-horizontal');

    expect([shape('a').x, shape('b').x, shape('c').x]).toEqual([0, 250, 500]);
  });

  it('change l’ordre d’empilement', () => {
    select('a');

    runAction(graph, 'front');
    expect(readDiagram(graph).nodes.map((entry) => entry.id)).toEqual(['b', 'c', 'a']);

    runAction(graph, 'back');
    expect(readDiagram(graph).nodes.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
  });

  it('copie puis colle, et coupe', () => {
    select('c');
    runAction(graph, 'copy');
    runAction(graph, 'paste');
    expect(readDiagram(graph).nodes).toHaveLength(4);

    select('c');
    runAction(graph, 'cut');
    expect(readDiagram(graph).nodes.map((entry) => entry.id)).not.toContain('c');
  });

  it('supprime une forme avec ses liens', () => {
    select('a');

    runAction(graph, 'delete');

    expect(readDiagram(graph)).toMatchObject({ nodes: [{ id: 'b' }, { id: 'c' }], edges: [] });
  });

  it('déplace la sélection d’un pas', () => {
    select('b');

    nudge(graph, 10, -10);

    expect(shape('b')).toMatchObject({ x: 160, y: 20 });
  });
});
