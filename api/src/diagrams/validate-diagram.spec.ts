import { readFileSync } from 'node:fs';
import { validateDiagram, validateDiagramDraft } from './validate-diagram.js';

type Element = Record<string, unknown>;

function node(id: string, extra: Element = {}): Element {
  return {
    id,
    shape: 'rectangle',
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    ...extra,
  };
}

function edge(id: string, source: string, target: string): Element {
  return { id, source, target };
}

function diagram(nodes: unknown[], edges: unknown[] = []): Element {
  return { version: 1, mode: 'free', nodes, edges };
}

describe('validateDiagram', () => {
  it('accepte le schéma d’exemple partagé avec le front', () => {
    const example: unknown = JSON.parse(
      readFileSync(
        new URL('../../../contracts/diagram.example.json', import.meta.url),
        'utf8',
      ),
    );

    expect(validateDiagram(example)).toEqual([]);
  });

  it('accepte un schéma vide', () => {
    expect(validateDiagram(diagram([]))).toEqual([]);
  });

  it.each([null, 'schéma', [], {}, { ...diagram([]), version: 2 }])(
    'refuse un schéma mal formé : %j',
    (value) => {
      expect(validateDiagram(value)).toContain('Le schéma est mal formé.');
    },
  );

  it('refuse un mode inconnu', () => {
    expect(validateDiagram({ ...diagram([]), mode: 'merise' })).toContain(
      'Valeur non autorisée pour « mode » sur le schéma.',
    );
  });

  it('refuse une propriété inconnue sur une forme', () => {
    const errors = validateDiagram(
      diagram([node('a', { onclick: 'alert(1)' })]),
    );

    expect(errors).toEqual([
      'Propriété non autorisée sur la forme « a » : « onclick ».',
    ]);
  });

  it('refuse une forme sans taille', () => {
    const errors = validateDiagram(diagram([node('a', { width: undefined })]));

    expect(errors).toEqual([
      'Propriété manquante sur la forme « a » : « width ».',
    ]);
  });

  it.each([
    ['shape', 'étoile'],
    ['x', Number.NaN],
    ['y', 1e9],
    ['width', 0],
    ['text', 'a'.repeat(1001)],
    ['color', '#ff0000'],
    ['strokeWidth', 4],
    ['textSize', 'huge'],
    ['id', 'a b'],
  ])('refuse la valeur de « %s » sur une forme', (name, value) => {
    const errors = validateDiagram(diagram([node('a', { [name]: value })]));

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(`Valeur non autorisée pour « ${name} »`);
  });

  it('refuse deux éléments de même identifiant', () => {
    const errors = validateDiagram(
      diagram([node('a'), node('b')], [edge('a', 'a', 'b')]),
    );

    expect(errors).toEqual(['Identifiant en double dans le schéma : « a ».']);
  });

  it('refuse un parent qui n’est ni un conteneur ni un groupe', () => {
    const errors = validateDiagram(
      diagram([node('a'), node('b', { parent: 'a' })]),
    );

    expect(errors).toEqual([
      'La forme « b » a pour parent « a », qui n’est ni un conteneur ni un groupe du schéma.',
    ]);
  });

  it('refuse un parent absent', () => {
    const errors = validateDiagram(diagram([node('a', { parent: 'zone' })]));

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('a pour parent « zone »');
  });

  it('refuse des conteneurs qui se contiennent l’un l’autre', () => {
    const errors = validateDiagram(
      diagram([
        node('a', { shape: 'container', parent: 'b' }),
        node('b', { shape: 'group', parent: 'a' }),
      ]),
    );

    expect(errors).toContain('La forme « a » est contenue dans elle-même.');
  });

  it('refuse un lien vers une forme absente', () => {
    const errors = validateDiagram(
      diagram([node('a')], [edge('lien', 'a', 'b')]),
    );

    expect(errors).toEqual([
      'Le lien « lien » est relié à une forme absente du schéma : « b ».',
    ]);
  });

  it('refuse des points de passage mal formés', () => {
    const errors = validateDiagram(
      diagram(
        [node('a'), node('b')],
        [{ ...edge('lien', 'a', 'b'), points: [{ x: 1, y: 2, z: 3 }] }],
      ),
    );

    expect(errors).toEqual([
      'Valeur non autorisée pour « points » sur le lien « lien ».',
    ]);
  });

  it('refuse un schéma de plus de 500 formes', () => {
    const nodes = Array.from({ length: 501 }, (_, index) => node(`n${index}`));

    expect(validateDiagram(diagram(nodes))).toEqual([
      'Le schéma contient trop de formes ou de liens.',
    ]);
  });

  it('s’arrête à dix erreurs', () => {
    const nodes = Array.from({ length: 30 }, (_, index) =>
      node(`n${index}`, { shape: 'étoile' }),
    );

    expect(validateDiagram(diagram(nodes))).toHaveLength(10);
  });
});

describe('validateDiagramDraft', () => {
  it('accepte des formes sans position ni taille', () => {
    const errors = validateDiagramDraft(
      diagram([{ id: 'a', shape: 'rectangle', text: 'Client' }]),
    );

    expect(errors).toEqual([]);
  });

  it('accepte aussi un schéma complet', () => {
    expect(validateDiagramDraft(diagram([node('a')]))).toEqual([]);
  });

  it('refuse une forme qui n’a qu’une de ses deux coordonnées', () => {
    const errors = validateDiagramDraft(
      diagram([{ id: 'a', shape: 'rectangle', x: 10 }]),
    );

    expect(errors).toEqual([
      'La forme « a » a une seule de ses deux coordonnées : donnez « x » et « y », ou aucune.',
    ]);
  });

  it('garde les autres règles : formes connues, liens vers des formes du schéma', () => {
    expect(
      validateDiagramDraft(diagram([{ id: 'a', shape: 'étoile' }])),
    ).toHaveLength(1);
    expect(
      validateDiagramDraft(
        diagram([{ id: 'a', shape: 'rectangle' }], [edge('l', 'a', 'b')]),
      ),
    ).toEqual([
      'Le lien « l » est relié à une forme absente du schéma : « b ».',
    ]);
  });
});
