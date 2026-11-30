import { DiagramEdge, DiagramNode } from './diagram';
import { edgeStyle, nodeStyle } from './diagram-style';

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
      edge({ routing: 'orthogonal', dashed: true, startArrow: true, endArrow: false }),
    );

    expect(style).toMatchObject({
      edgeStyle: 'orthogonalEdgeStyle',
      dashed: true,
      startArrow: 'classic',
      endArrow: 'none',
    });
  });
});
