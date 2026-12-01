import { Graph } from '@maxgraph/core';
import example from '../../../../../contracts/diagram-merise.example.json';
import { Diagram } from './diagram';
import { createGraph, drawDiagram, readDiagram } from './diagram-graph';
import { freshAttributeId, meriseSelection, setAttributes, setLink } from './merise-editing';

describe('édition d’un MCD', () => {
  let container: HTMLElement;
  let graph: Graph;

  function select(id: string): void {
    const cell = graph.getDataModel().getCell(id);
    if (!cell) {
      throw new Error(`Cellule absente : ${id}`);
    }
    graph.setSelectionCell(cell);
  }

  function node(id: string): Diagram['nodes'][number] {
    const found = readDiagram(graph).nodes.find((entry) => entry.id === id);
    if (!found) {
      throw new Error(`Forme absente : ${id}`);
    }
    return found;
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
    drawDiagram(graph, example as Diagram);
  });

  afterEach(() => {
    graph.destroy();
    container.remove();
  });

  it('décrit l’entité, l’association ou le lien sélectionné, et rien d’autre', () => {
    select('client');
    expect(meriseSelection(graph)).toMatchObject({ kind: 'entity', name: 'Client' });
    select('contient');
    expect(meriseSelection(graph)).toMatchObject({
      kind: 'association',
      attributes: [{ id: 'contient-quantite', name: 'quantité' }],
    });
    select('ligne-contient');
    expect(meriseSelection(graph)).toEqual({
      kind: 'link',
      cardinality: '1,1',
      role: '',
      relative: true,
      entity: 'Ligne',
      association: 'contient',
    });
    // Une note, et le lien qui en part, n'ont pas de propriétés Merise.
    select('remarque');
    expect(meriseSelection(graph)).toBeNull();
    select('remarque-ligne');
    expect(meriseSelection(graph)).toBeNull();
  });

  it('ajoute un attribut à une entité, qui grandit pour le montrer', () => {
    select('commande');
    const { attributes = [], height } = node('commande');

    setAttributes(graph, [...attributes, { id: freshAttributeId(graph), name: 'montant' }]);

    expect(node('commande').attributes?.map(({ name }) => name)).toEqual([
      'numéro',
      'date',
      'montant',
    ]);
    expect(node('commande').height).toBe(height + 20);
    expect(node('commande').color).toBe('blue');
  });

  it('donne à un nouvel attribut un identifiant qui n’est pris nulle part', () => {
    const first = freshAttributeId(graph);
    select('client');
    setAttributes(graph, [{ id: first, name: 'a' }]);

    expect(freshAttributeId(graph)).not.toBe(first);
  });

  it('ne garde pas d’identifiant sur l’attribut d’une association', () => {
    select('passe');

    setAttributes(graph, [{ id: 'passe-date', name: 'date', identifier: true }]);

    expect(node('passe').attributes).toEqual([{ id: 'passe-date', name: 'date' }]);
    // L'association quitte la hauteur de son seul nom.
    expect(node('passe').height).toBe(70);
  });

  it('annule un changement d’attributs en une seule étape', () => {
    select('client');
    let steps = 0;
    graph.getDataModel().addListener('undo', () => (steps += 1));

    setAttributes(graph, []);

    expect(steps).toBe(1);
  });

  it('change la cardinalité d’un lien et la retire', () => {
    select('client-passe');

    setLink(graph, { cardinality: '1,n' });
    expect(edge('client-passe').cardinality).toBe('1,n');

    setLink(graph, { cardinality: null });
    expect(edge('client-passe')).toEqual({ id: 'client-passe', source: 'client', target: 'passe' });
  });

  it('impose 1,1 à une identification relative, et la retire avec une autre cardinalité', () => {
    select('commande-contient');

    setLink(graph, { relative: true });
    expect(edge('commande-contient')).toMatchObject({ cardinality: '1,1', relative: true });

    setLink(graph, { cardinality: '0,n' });
    expect(edge('commande-contient').relative).toBeUndefined();
  });

  it('enregistre le rôle sans ses espaces de bord', () => {
    select('client-passe');

    setLink(graph, { role: ' acheteur ' });

    expect(edge('client-passe').role).toBe('acheteur');
  });

  it('donne de nouveaux identifiants aux attributs d’une entité dupliquée', () => {
    select('client');
    graph.setSelectionCells(graph.cloneCells(graph.getSelectionCells()));
    graph.addCells(graph.getSelectionCells(), graph.getDefaultParent());

    const ids = readDiagram(graph).nodes.flatMap((entry) =>
      (entry.attributes ?? []).map((attribute) => attribute.id),
    );

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(11);
  });
});
