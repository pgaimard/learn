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
  it.each([
    'diagram.example.json',
    'diagram-merise.example.json',
    'diagram-use-case.example.json',
    'diagram-class.example.json',
    'diagram-state.example.json',
  ])('accepte le schéma d’exemple partagé avec le front : %s', (name) => {
    const example: unknown = JSON.parse(
      readFileSync(
        new URL(`../../../contracts/${name}`, import.meta.url),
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
    expect(validateDiagram({ ...diagram([]), mode: 'uml' })).toContain(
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

describe('validateDiagram en mode Merise', () => {
  const client = node('client', {
    shape: 'entity',
    text: 'Client',
    attributes: [
      { id: 'client-numero', name: 'numéro', identifier: true },
      { id: 'client-nom', name: 'nom' },
    ],
  });
  const commande = node('commande', { shape: 'entity', text: 'Commande' });
  const passe = node('passe', {
    shape: 'association',
    text: 'passe',
    attributes: [{ id: 'passe-date', name: 'date' }],
  });

  it('réserve l’inclusion, l’extension et la généralisation au diagramme de cas d’utilisation', () => {
    const nodes = [node('a'), node('b')];
    const typed = { ...edge('e', 'a', 'b'), relation: 'include' };
    const unknown = { ...edge('e', 'a', 'b'), relation: 'uses' };
    const cases = [
      node('a', { shape: 'use-case' }),
      node('b', { shape: 'use-case' }),
    ];

    expect(validateDiagram(diagram(nodes, [typed]))).toEqual([
      'Le lien « e » a une nature (« relation ») : cela n’existe que dans un diagramme de cas d’utilisation ou de classes.',
    ]);
    expect(
      validateDiagram({ ...diagram(cases, [typed]), mode: 'use-case' }),
    ).toEqual([]);
    expect(
      validateDiagram({ ...diagram(cases, [unknown]), mode: 'use-case' }),
    ).toEqual(['Valeur non autorisée pour « relation » sur le lien « e ».']);
  });

  it('range les cas d’utilisation dans la frontière du système', () => {
    const inside = [
      node('s', { shape: 'system' }),
      node('c', { shape: 'use-case', parent: 's' }),
    ];

    expect(validateDiagram({ ...diagram(inside), mode: 'use-case' })).toEqual(
      [],
    );
    expect(validateDiagram(diagram([node('s', { shape: 'actor' })]))).toEqual([
      'La forme « s » est de type « actor », qui n’existe pas dans un schéma de mode « free ».',
    ]);
  });

  function classes(nodes: unknown[], edges: unknown[] = []): Element {
    return { version: 1, mode: 'class', nodes, edges };
  }

  const PAIR = [node('a', { shape: 'class' }), node('b', { shape: 'class' })];

  it.each([
    'aggregation',
    'composition',
    'generalization',
    'realization',
    'dependency',
  ])('accepte un lien de classes de nature %s', (relation) => {
    const typed = { ...edge('e', 'a', 'b'), relation };

    expect(validateDiagram(classes(PAIR, [typed]))).toEqual([]);
  });

  it('réserve chaque nature de lien à son mode', () => {
    const included = { ...edge('e', 'a', 'b'), relation: 'include' };
    const composed = { ...edge('e', 'a', 'b'), relation: 'composition' };
    const cases = [
      node('a', { shape: 'use-case' }),
      node('b', { shape: 'use-case' }),
    ];

    expect(validateDiagram(classes(PAIR, [included]))).toEqual([
      'Le lien « e » est de nature « include », qui n’existe pas dans un schéma de mode « class » : aggregation, composition, generalization, realization, dependency.',
    ]);
    expect(
      validateDiagram({ ...diagram(cases, [composed]), mode: 'use-case' }),
    ).toEqual([
      'Le lien « e » est de nature « composition », qui n’existe pas dans un schéma de mode « use-case » : include, extend, generalization.',
    ]);
  });

  it('accepte multiplicités, rôles et navigabilité sur une association ou une composition', () => {
    const ends = {
      sourceMultiplicity: '1',
      targetMultiplicity: '0..*',
      sourceRole: 'commande',
      targetRole: 'lignes',
    };
    const association = {
      ...edge('e', 'a', 'b'),
      ...ends,
      navigability: 'both',
    };
    const composition = {
      ...edge('f', 'a', 'b'),
      ...ends,
      relation: 'composition',
      navigability: 'forward',
    };

    expect(validateDiagram(classes(PAIR, [association, composition]))).toEqual(
      [],
    );
  });

  it('refuse les bouts d’association ailleurs, et une composition parcourue vers son tout', () => {
    const refusal =
      'Le lien « e » porte une multiplicité, un rôle ou une navigabilité : ce doit être une association, une agrégation ou une composition d’un diagramme de classes.';
    const inherited = {
      ...edge('e', 'a', 'b'),
      relation: 'generalization',
      targetMultiplicity: '1',
    };
    const free = { ...edge('e', 'a', 'b'), navigability: 'forward' };
    const backward = {
      ...edge('e', 'a', 'b'),
      relation: 'aggregation',
      navigability: 'both',
    };

    expect(validateDiagram(classes(PAIR, [inherited]))).toEqual([refusal]);
    expect(validateDiagram(diagram([node('a'), node('b')], [free]))).toEqual([
      refusal,
    ]);
    expect(validateDiagram(classes(PAIR, [backward]))).toEqual([
      'Le lien « e » est une agrégation ou une composition : sa navigabilité ne peut être que « forward », vers l’arrivée.',
    ]);
  });

  it('accepte les membres d’une classe, avec leur signature', () => {
    const members = [
      { id: 'm1', kind: 'attribute', name: 'nom', visibility: 'private' },
      {
        id: 'm2',
        kind: 'operation',
        name: 'payer',
        type: 'boolean',
        parameters: [{ name: 'montant', type: 'float' }, { name: 'date' }],
      },
    ];
    const account = node('c', {
      shape: 'class',
      classKind: 'abstract',
      members,
    });

    expect(validateDiagram(classes([account]))).toEqual([]);
  });

  it('réserve la nature de classe et les membres à une classe', () => {
    const note = node('n', { shape: 'note', classKind: 'interface' });

    expect(validateDiagram(classes([note]))).toEqual([
      'La forme « n » ne peut porter ni nature de classe ni membres : ce n’est pas une classe.',
    ]);
    expect(validateDiagram(diagram([node('c', { shape: 'class' })]))).toEqual([
      'La forme « c » est de type « class », qui n’existe pas dans un schéma de mode « free ».',
    ]);
  });

  it.each([
    [{ id: 'm', kind: 'method', name: 'a' }, 'kind'],
    [{ id: 'm', kind: 'attribute', name: 'a', visibility: '+' }, 'visibility'],
    [
      { id: 'm', kind: 'operation', name: 'a', parameters: [{ type: 'int' }] },
      'parameters',
    ],
    [
      {
        id: 'm',
        kind: 'operation',
        name: 'a',
        parameters: [{ name: 'x', value: 1 }],
      },
      'parameters',
    ],
  ])('refuse un membre mal formé : %j', (member, property) => {
    const account = node('c', { shape: 'class', members: [member] });

    expect(validateDiagram(classes([account]))).toEqual([
      `Valeur non autorisée pour « ${property} » sur le membre « m ».`,
    ]);
  });

  it('refuse des paramètres sur un attribut et un identifiant de membre en double', () => {
    const typed = { id: 'm', kind: 'attribute', name: 'a', parameters: [] };
    const twice = { id: 'c', kind: 'attribute', name: 'a' };

    expect(
      validateDiagram(
        classes([node('c', { shape: 'class', members: [typed] })]),
      ),
    ).toEqual([
      'Le membre « m » ne peut pas avoir de paramètres : ce n’est pas une opération.',
    ]);
    expect(
      validateDiagram(
        classes([node('c', { shape: 'class', members: [twice] })]),
      ),
    ).toEqual(['Identifiant en double dans le schéma : « c ».']);
  });

  function merise(nodes: unknown[], edges: unknown[] = []): Element {
    return { version: 1, mode: 'merise', nodes, edges };
  }

  function link(id: string, source: string, extra: Element): Element {
    return { ...edge(id, source, 'passe'), ...extra };
  }

  it('accepte des entités, une association et leurs cardinalités', () => {
    const errors = validateDiagram(
      merise(
        [client, commande, passe, node('remarque', { shape: 'note' })],
        [
          link('l1', 'client', { cardinality: '0,n', role: 'acheteur' }),
          link('l2', 'commande', { cardinality: '1,1', relative: true }),
          edge('l3', 'remarque', 'client'),
        ],
      ),
    );

    expect(errors).toEqual([]);
  });

  it('refuse une forme du schéma libre, et une forme Merise dans un schéma libre', () => {
    expect(validateDiagram(merise([node('a')]))).toEqual([
      'La forme « a » est de type « rectangle », qui n’existe pas dans un schéma de mode « merise ».',
    ]);
    expect(validateDiagram(diagram([client]))).toEqual([
      'La forme « client » est de type « entity », qui n’existe pas dans un schéma de mode « free ».',
    ]);
  });

  it('accepte une contrainte entre associations, reliée en pointillé, dans un schéma Merise seulement', () => {
    const constraint = node('x', { shape: 'constraint', text: 'X' });

    expect(
      validateDiagram(
        merise(
          [client, passe, constraint],
          [{ ...edge('l1', 'x', 'passe'), dashed: true }],
        ),
      ),
    ).toEqual([]);
    expect(validateDiagram(diagram([constraint]))).toEqual([
      'La forme « x » est de type « constraint », qui n’existe pas dans un schéma de mode « free ».',
    ]);
  });

  it('refuse des attributs sur une forme qui n’en porte pas', () => {
    const note = node('n', { shape: 'note', attributes: [] });

    expect(validateDiagram(merise([note]))).toEqual([
      'La forme « n » ne peut pas porter d’attributs : ce n’est ni une entité ni une association.',
    ]);
  });

  it('refuse un attribut mal formé ou dont l’identifiant est déjà pris', () => {
    const entity = (attributes: unknown[]): Element =>
      node('e', { shape: 'entity', attributes });

    expect(
      validateDiagram(merise([entity([{ id: 'a', name: 'nom', type: 'x' }])])),
    ).toEqual(['Propriété non autorisée sur l’attribut « a » : « type ».']);
    expect(validateDiagram(merise([entity([{ id: 'a' }])]))).toEqual([
      'Propriété manquante sur l’attribut « a » : « name ».',
    ]);
    expect(
      validateDiagram(merise([entity([{ id: 'e', name: 'nom' }])])),
    ).toEqual(['Identifiant en double dans le schéma : « e ».']);
  });

  it('refuse un identifiant sur l’attribut d’une association', () => {
    const association = node('a', {
      shape: 'association',
      attributes: [{ id: 'x', name: 'date', identifier: true }],
    });

    expect(validateDiagram(merise([association]))).toEqual([
      'L’attribut « x » ne peut pas être un identifiant : « a » n’est pas une entité.',
    ]);
  });

  it('refuse une cardinalité hors de la liste', () => {
    const errors = validateDiagram(
      merise([client, passe], [link('l1', 'client', { cardinality: 'n,n' })]),
    );

    expect(errors).toEqual([
      'Valeur non autorisée pour « cardinality » sur le lien « l1 ».',
    ]);
  });

  it('refuse une cardinalité ailleurs qu’entre une entité et une association', () => {
    const message =
      'Le lien « l1 » porte une cardinalité, un rôle ou une identification relative : il doit relier une entité et une association d’un schéma Merise.';
    const betweenEntities = {
      ...edge('l1', 'client', 'commande'),
      cardinality: '1,n',
    };
    const inFreeMode = { ...edge('l1', 'a', 'b'), role: 'chef' };

    expect(
      validateDiagram(merise([client, commande], [betweenEntities])),
    ).toEqual([message]);
    expect(
      validateDiagram(diagram([node('a'), node('b')], [inFreeMode])),
    ).toEqual([message]);
  });

  it('refuse une identification relative sans la cardinalité 1,1', () => {
    const errors = validateDiagram(
      merise(
        [client, passe],
        [link('l1', 'client', { cardinality: '0,n', relative: true })],
      ),
    );

    expect(errors).toEqual([
      'Le lien « l1 » est une identification relative : sa cardinalité doit être « 1,1 ».',
    ]);
  });

  describe('diagramme d’états-transitions', () => {
    function states(nodes: unknown[]): Element {
      return { version: 1, mode: 'state', nodes, edges: [] };
    }

    it('accepte un état avec ses activités, un état initial et un état final', () => {
      expect(
        validateDiagram(
          states([
            node('debut', { shape: 'initial' }),
            node('attente', {
              shape: 'state',
              activities: { entry: 'ouvrir', exit: 'fermer' },
            }),
            node('fin', { shape: 'final' }),
          ]),
        ),
      ).toEqual([]);
    });

    it('refuse une activité inconnue, vide ou trop longue', () => {
      for (const activities of [
        { after: 'attendre' },
        { entry: '' },
        { do: 'x'.repeat(101) },
        'ouvrir',
      ]) {
        expect(
          validateDiagram(states([node('a', { shape: 'state', activities })])),
        ).not.toEqual([]);
      }
    });

    it('refuse des activités sur une forme qui n’est pas un état', () => {
      expect(
        validateDiagram(
          states([
            node('debut', { shape: 'initial', activities: { do: 'rien' } }),
          ]),
        ),
      ).toContain(
        'La forme « debut » ne peut pas porter d’activités : ce n’est pas un état.',
      );
    });

    it('refuse un état hors de ce mode, et une classe dans ce mode', () => {
      expect(
        validateDiagram(diagram([node('a', { shape: 'state' })])),
      ).not.toEqual([]);
      expect(
        validateDiagram(states([node('a', { shape: 'class' })])),
      ).not.toEqual([]);
    });

    it('accepte un point de choix et une transition réflexive qui dit tout', () => {
      const value = {
        ...states([
          node('a', { shape: 'state' }),
          node('choix', { shape: 'choice' }),
        ]),
        edges: [
          { id: 't1', source: 'a', target: 'choix', event: 'valider' },
          {
            id: 't2',
            source: 'a',
            target: 'a',
            event: 'relance',
            guard: 'délai dépassé',
            action: 'envoyer un rappel',
          },
        ],
      };

      expect(validateDiagram(value)).toEqual([]);
    });

    it('refuse un événement trop long, et un point de choix hors de ce mode', () => {
      const value = {
        ...states([node('a', { shape: 'state' })]),
        edges: [{ id: 't', source: 'a', target: 'a', event: 'x'.repeat(101) }],
      };

      expect(validateDiagram(value)).not.toEqual([]);
      expect(
        validateDiagram(diagram([node('a', { shape: 'choice' })])),
      ).not.toEqual([]);
    });

    it('refuse une garde sur un lien d’un autre mode', () => {
      const value = {
        ...diagram([node('a'), node('b')]),
        edges: [{ id: 'l', source: 'a', target: 'b', guard: 'prêt' }],
      };

      expect(validateDiagram(value)).toContain(
        'Le lien « l » porte un événement, une garde ou une action : cela n’existe que dans un diagramme d’états-transitions.',
      );
    });
  });
});
