import { Graph } from '@maxgraph/core';
import example from '../../../../../contracts/diagram-class.example.json';
import {
  classAlerts,
  classSelection,
  freshMemberId,
  setClassKind,
  setMembers,
  typeSuggestions,
} from './class-editing';
import { Diagram, DiagramNode } from './diagram';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';

const EXAMPLE = example as Diagram;

describe('édition d’un diagramme de classes', () => {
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

  it('montre la nature et les membres de la classe sélectionnée, et rien pour une note', () => {
    select('document');
    expect(classSelection(graph)).toMatchObject({ name: 'Document', kind: 'abstract' });
    expect(classSelection(graph)?.members).toHaveLength(2);

    select('commande');
    expect(classSelection(graph)?.kind).toBeNull();

    select('remarque');
    expect(classSelection(graph)).toBeNull();
  });

  it('change la nature d’une classe, qui prend la hauteur de son stéréotype', () => {
    select('commande');
    const before = node('commande').height;

    setClassKind(graph, 'interface');
    expect(node('commande').classKind).toBe('interface');
    expect(node('commande').height).toBe(before + 20);

    setClassKind(graph, null);
    expect(node('commande').classKind).toBeUndefined();
    expect(node('commande').height).toBe(before);
  });

  it('range les membres saisis : espaces, type vide, paramètres d’un attribut', () => {
    select('etat');

    setMembers(graph, [
      {
        id: 'a',
        kind: 'attribute',
        name: ' code ',
        type: ' ',
        parameters: [{ name: 'x' }],
      },
      {
        id: 'o',
        kind: 'operation',
        name: 'suivant',
        visibility: 'public',
        type: ' Etat ',
        parameters: [{ name: ' depuis ', type: '' }],
      },
    ]);

    expect(node('etat').members).toEqual([
      { id: 'a', kind: 'attribute', name: 'code' },
      {
        id: 'o',
        kind: 'operation',
        name: 'suivant',
        visibility: 'public',
        type: 'Etat',
        parameters: [{ name: 'depuis' }],
      },
    ]);
  });

  it('ajuste la classe à ses membres, sans la déplacer ni la rétrécir en largeur', () => {
    select('commande');
    const before = node('commande');

    setMembers(graph, []);

    expect(node('commande')).toMatchObject({ x: before.x, y: before.y, width: before.width });
    expect(node('commande').height).toBe(60);
    expect(node('commande').members).toBeUndefined();
  });

  it('donne à un nouveau membre un identifiant libre dans tout le schéma', () => {
    select('etat');
    setMembers(graph, [{ id: 'member-1', kind: 'attribute', name: 'A' }]);

    expect(freshMemberId(graph)).toBe('member-2');
  });

  it('propose les types d’UML puis les classes du diagramme, sans les notes', () => {
    expect(typeSuggestions(EXAMPLE)).toEqual([
      'Boolean',
      'Integer',
      'Real',
      'String',
      'Client',
      'Commande',
      'Document',
      'Etat',
      'Ligne',
      'Payable',
    ]);
  });

  it('signale les classes, les membres et les paramètres sans nom', () => {
    expect(classAlerts(EXAMPLE)).toEqual([]);

    const unnamed: Diagram = {
      ...EXAMPLE,
      nodes: [
        { id: 'c', shape: 'class', x: 0, y: 0, width: 140, height: 60 },
        {
          id: 'd',
          shape: 'class',
          x: 0,
          y: 0,
          width: 140,
          height: 60,
          text: 'Panier',
          members: [
            { id: 'm1', kind: 'attribute', name: '' },
            { id: 'm2', kind: 'operation', name: 'vider', parameters: [{ name: '' }] },
          ],
        },
      ],
      edges: [],
    };

    expect(classAlerts(unnamed)).toEqual([
      'Une classe n’a pas de nom.',
      'Un membre de « Panier » n’a pas de nom.',
      'Un paramètre de « vider », dans « Panier », n’a pas de nom.',
    ]);
  });
});
