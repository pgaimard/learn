import { DiagramEdge, DiagramNode } from './diagram';
import { edgeFields, edgeStyle, linkLabel, nodeFields, nodeStyle } from './diagram-style';

function node(extra: Partial<DiagramNode> = {}): DiagramNode {
  return { id: 'a', shape: 'rectangle', x: 0, y: 0, width: 100, height: 50, ...extra };
}

function edge(extra: Partial<DiagramEdge> = {}): DiagramEdge {
  return { id: 'e', source: 'a', target: 'b', ...extra };
}

describe('nodeStyle', () => {
  it('donne à une forme sans style le trait fin, le texte moyen et la teinte neutre', () => {
    expect(nodeStyle(node())).toMatchObject({
      strokeWidth: 1,
      fontSize: 13,
      strokeColor: 'var(--color-text-muted)',
      fillColor: 'var(--color-surface)',
    });
  });

  it('prend les couleurs dans les variables du thème, jamais en dur', () => {
    const style = nodeStyle(node({ color: 'blue', strokeWidth: 3, textSize: 'large' }));

    expect(style).toMatchObject({
      strokeColor: 'var(--color-callout-change)',
      fillColor: 'var(--color-callout-change-soft)',
      strokeWidth: 3,
      fontSize: 16,
    });
  });

  it('ne dessine ni le fond ni le bord d’un texte libre ou d’un groupe, même colorés', () => {
    for (const shape of ['text', 'group'] as const) {
      expect(nodeStyle(node({ shape, color: 'pink' }))).toMatchObject({
        fillColor: 'none',
        strokeColor: 'none',
      });
    }
  });

  it('accroche les liens au contour d’une ellipse et d’un losange', () => {
    expect(nodeStyle(node({ shape: 'ellipse' })).perimeter).toBe('ellipsePerimeter');
    expect(nodeStyle(node({ shape: 'diamond' })).perimeter).toBe('rhombusPerimeter');
  });
});

describe('edgeStyle', () => {
  it('trace par défaut un lien droit, plein, fléché à l’arrivée seulement', () => {
    const style = edgeStyle(edge());

    expect(style).toMatchObject({ startArrow: 'none', endArrow: 'classic', dashed: false });
    expect(style.edgeStyle).toBeUndefined();
  });

  it('applique le tracé coudé, le pointillé et les flèches demandés', () => {
    const style = edgeStyle(
      edge({ routing: 'orthogonal', dashed: true, startArrow: 'diamond', endArrow: 'none' }),
    );

    expect(style).toMatchObject({
      edgeStyle: 'diagramOrthogonal',
      dashed: true,
      startArrow: 'diamond',
      startFill: false,
      endArrow: 'none',
    });
  });
});

describe('nodeFields et edgeFields', () => {
  it('relisent ce que nodeStyle a écrit, sans les valeurs par défaut', () => {
    expect(nodeFields(nodeStyle(node()))).toEqual({ shape: 'rectangle' });
    expect(
      nodeFields(
        nodeStyle(node({ shape: 'note', color: 'green', strokeWidth: 2, textSize: 'small' })),
      ),
    ).toEqual({ shape: 'note', color: 'green', strokeWidth: 2, textSize: 'small' });
  });

  it('relisent la couleur d’un texte libre, portée par ses lettres', () => {
    expect(nodeFields(nodeStyle(node({ shape: 'text', color: 'pink' })))).toEqual({
      shape: 'text',
      color: 'pink',
    });
  });

  it('relisent ce que edgeStyle a écrit, sans les valeurs par défaut', () => {
    expect(edgeFields(edgeStyle(edge()))).toEqual({});
    expect(
      edgeFields(
        edgeStyle(
          edge({
            routing: 'orthogonal',
            dashed: true,
            startArrow: 'triangle',
            endArrow: 'none',
            color: 'teal',
          }),
        ),
      ),
    ).toEqual({
      routing: 'orthogonal',
      dashed: true,
      startArrow: 'triangle',
      endArrow: 'none',
      color: 'teal',
    });
  });

  it('lisent comme un lien par défaut un lien tracé sans style', () => {
    expect(edgeFields({})).toEqual({});
  });
});

describe('pointes des liens', () => {
  it.each(['none', 'arrow', 'open', 'triangle', 'diamond', 'diamond-filled'] as const)(
    'relit la pointe « %s » à chaque bout',
    (kind) => {
      const fields = edgeFields(edgeStyle(edge({ startArrow: kind, endArrow: kind })));

      expect(fields.startArrow ?? 'none').toBe(kind);
      expect(fields.endArrow ?? 'arrow').toBe(kind);
    },
  );

  it('distingue le losange vide du losange plein par son remplissage', () => {
    expect(edgeStyle(edge({ endArrow: 'diamond' }))).toMatchObject({
      endArrow: 'diamond',
      endFill: false,
    });
    expect(edgeStyle(edge({ endArrow: 'diamond-filled' }))).toMatchObject({
      endArrow: 'diamond',
      endFill: true,
    });
  });
});

describe('style d’un schéma Merise', () => {
  const attributes = [
    { id: 'numero', name: 'numéro', identifier: true },
    { id: 'nom', name: 'nom' },
  ];

  it('garde les attributs d’une entité à travers son style', () => {
    const fields = nodeFields(nodeStyle(node({ shape: 'entity', attributes, color: 'blue' })));

    expect(fields).toEqual({ shape: 'entity', color: 'blue', attributes });
  });

  it('centre le nom d’une association sans attribut, et le monte quand elle en porte', () => {
    expect(nodeStyle(node({ shape: 'association' })).verticalAlign).toBe('middle');
    expect(nodeStyle(node({ shape: 'association', attributes })).verticalAlign).toBe('top');
  });

  it('garde cardinalité, rôle et identification relative à travers le style d’un lien', () => {
    const link = { cardinality: '1,1', role: 'chef', relative: true } as const;

    expect(edgeFields(edgeStyle(edge(link), 'none'), 'none')).toEqual(link);
  });

  it('ne donne pas de pointe à un lien Merise qui n’en demande pas', () => {
    expect(edgeStyle(edge(), 'none').endArrow).toBe('none');
    expect(edgeFields(edgeStyle(edge({ endArrow: 'arrow' }), 'none'), 'none').endArrow).toBe(
      'arrow',
    );
  });

  it('compose le libellé d’un lien : cardinalité, rôle, étiquette', () => {
    expect(linkLabel({ cardinality: '0,n' }, '')).toBe('0,n');
    expect(linkLabel({ cardinality: '1,1', relative: true, role: 'ligne' }, 'note')).toBe(
      '(1,1)\nligne\nnote',
    );
    expect(linkLabel({}, 'étiquette')).toBe('étiquette');
  });
});

describe('style d’un lien de classes', () => {
  it('dessine chaque nature : losange au départ du tout, triangle ou flèche à l’arrivée', () => {
    expect(edgeStyle(edge({ relation: 'aggregation' }), 'none')).toMatchObject({
      startArrow: 'diamond',
      startFill: false,
      endArrow: 'none',
      dashed: false,
    });
    expect(edgeStyle(edge({ relation: 'composition' }), 'none')).toMatchObject({
      startArrow: 'diamond',
      startFill: true,
    });
    expect(edgeStyle(edge({ relation: 'realization' }), 'none')).toMatchObject({
      endArrow: 'block',
      endFill: false,
      dashed: true,
    });
    expect(edgeStyle(edge({ relation: 'dependency' }), 'none')).toMatchObject({
      endArrow: 'open',
      dashed: true,
    });
  });

  it('marque la navigabilité d’une flèche ouverte, sans retirer le losange', () => {
    expect(edgeStyle(edge({ navigability: 'both' }), 'none')).toMatchObject({
      startArrow: 'open',
      endArrow: 'open',
    });
    expect(edgeStyle(edge({ navigability: 'backward' }), 'none')).toMatchObject({
      startArrow: 'open',
      endArrow: 'none',
    });
    expect(
      edgeStyle(edge({ relation: 'composition', navigability: 'forward' }), 'none'),
    ).toMatchObject({ startArrow: 'diamond', endArrow: 'open' });
  });

  it('garde les bouts d’une association à travers le style, sans enregistrer ses pointes', () => {
    const fields = {
      sourceMultiplicity: '1',
      targetMultiplicity: '0..*',
      sourceRole: 'acheteur',
      targetRole: 'commandes',
      navigability: 'forward' as const,
    };

    expect(edgeFields(edgeStyle(edge(fields), 'none'), 'none')).toEqual(fields);
    expect(
      edgeFields(edgeStyle(edge({ ...fields, relation: 'aggregation' }), 'none'), 'none'),
    ).toEqual({ ...fields, relation: 'aggregation' });
  });

  it('ne garde pas de bouts d’association sur un héritage', () => {
    const style = edgeStyle(edge({ relation: 'generalization', targetRole: 'x' }), 'none');

    expect(edgeFields(style, 'none')).toEqual({ relation: 'generalization' });
  });
});
