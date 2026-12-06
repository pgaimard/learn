import { diagramOperationOf } from './diagram-operation-input.js';

describe('diagramOperationOf', () => {
  it('range les champs d’une forme ajoutée, identifiant compris', () => {
    expect(
      diagramOperationOf(
        { op: 'add_node', id: 'api', shape: 'rectangle', text: 'API' },
        1,
      ),
    ).toEqual({
      op: 'add_node',
      node: { id: 'api', shape: 'rectangle', text: 'API' },
    });
  });

  it('range les champs d’un lien ajouté sans identifiant', () => {
    expect(
      diagramOperationOf(
        { op: 'add_edge', source: 'a', target: 'b', label: 'lit' },
        1,
      ),
    ).toEqual({
      op: 'add_edge',
      edge: { source: 'a', target: 'b', label: 'lit' },
    });
  });

  it('ne garde d’une modification que les champs donnés, null compris', () => {
    expect(
      diagramOperationOf(
        { op: 'update_node', id: 'a', parent: null, x: 10, y: 20 },
        1,
      ),
    ).toEqual({
      op: 'update_node',
      id: 'a',
      changes: { parent: null, x: 10, y: 20 },
    });
  });

  it('porte la nature d’un lien de cas d’utilisation', () => {
    expect(
      diagramOperationOf(
        { op: 'add_edge', source: 'a', target: 'b', relation: 'include' },
        1,
      ),
    ).toEqual({
      op: 'add_edge',
      edge: { source: 'a', target: 'b', relation: 'include' },
    });
  });

  it('demande l’identifiant de l’élément à changer ou à retirer', () => {
    expect(() => diagramOperationOf({ op: 'remove_edge' }, 3)).toThrow(
      'Opération 3 : « remove_edge » demande « id », l’identifiant de l’élément visé.',
    );
  });

  it('refuse un champ qui ne vaut pas pour l’opération', () => {
    expect(() =>
      diagramOperationOf({ op: 'update_node', id: 'a', label: 'x' }, 2),
    ).toThrow('Opération 2 : « label » ne vaut pas pour « update_node ».');
    expect(() =>
      diagramOperationOf({ op: 'remove_node', id: 'a', text: 'x' }, 1),
    ).toThrow('« text » ne vaut pas pour « remove_node ».');
  });
});
