import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ArrowKind } from './diagram';

// Dessin de chaque pointe, sur une grille de 24 par 12 : le trait, puis la pointe à droite.
const TIPS: Record<ArrowKind, { line: string; head?: string; filled?: true }> = {
  none: { line: 'M2 6h20' },
  arrow: { line: 'M2 6h13', head: 'M22 6l-8-4v8z', filled: true },
  open: { line: 'M2 6h20', head: 'M15 2l7 4-7 4' },
  triangle: { line: 'M2 6h11', head: 'M22 6l-9-4.5v9z' },
  diamond: { line: 'M2 6h8', head: 'M22 6l-6-4-6 4 6 4z' },
  'diamond-filled': { line: 'M2 6h8', head: 'M22 6l-6-4-6 4 6 4z', filled: true },
};

// Pictogramme d'une pointe de lien, au bout d'un trait. La pointe est à droite ; « start »
// la retourne, pour le départ du lien.
@Component({
  selector: 'app-diagram-tip',
  template: `
    <svg viewBox="0 0 24 12" width="28" height="14" aria-hidden="true" [class.start]="start()">
      <path [attr.d]="tip().line" />
      @if (tip().head; as head) {
        <path [attr.d]="head" [class.filled]="tip().filled" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    svg {
      fill: none;
      stroke: currentcolor;
      stroke-width: 1.25;
      stroke-linejoin: round;
    }
    .filled {
      fill: currentcolor;
    }
    .start {
      transform: scaleX(-1);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagramTip {
  readonly kind = input.required<ArrowKind>();
  readonly start = input(false);

  protected readonly tip = computed(() => TIPS[this.kind()]);
}
