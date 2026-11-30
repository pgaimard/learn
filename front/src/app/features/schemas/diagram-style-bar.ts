import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Icon } from '../../core/ui/icon';
import { ArrowKind, DiagramColor, TextSize } from './diagram';
import { ARROW_KINDS, colorTones, DIAGRAM_COLORS } from './diagram-style';
import { SelectionStyle, StyleChange } from './diagram-styling';
import { DiagramTip } from './diagram-tip';

const COLOR_LABELS: Record<DiagramColor, string> = {
  neutral: 'Neutre',
  teal: 'Sarcelle',
  blue: 'Bleu',
  amber: 'Ambre',
  purple: 'Violet',
  pink: 'Rose',
  green: 'Vert',
};

const ARROW_LABELS: Record<ArrowKind, string> = {
  none: 'Sans pointe',
  arrow: 'Flèche pleine',
  open: 'Flèche ouverte',
  triangle: 'Triangle vide',
  diamond: 'Losange vide',
  'diamond-filled': 'Losange plein',
};

type LinkEnd = 'startArrow' | 'endArrow';

const ENDS: { key: LinkEnd; label: string }[] = [
  { key: 'startArrow', label: 'Pointe au départ' },
  { key: 'endArrow', label: 'Pointe à l’arrivée' },
];

const TEXT_SIZES: { size: TextSize; label: string }[] = [
  { size: 'small', label: 'Petit texte' },
  { size: 'medium', label: 'Texte moyen' },
  { size: 'large', label: 'Grand texte' },
];

// Barre de styles de l'éditeur de schémas : elle montre le style de la sélection et émet
// chaque réglage. Sans sélection, ses réglages sont inactifs.
@Component({
  selector: 'app-diagram-style-bar',
  imports: [DiagramTip, Icon],
  templateUrl: './diagram-style-bar.html',
  styleUrl: './diagram-style-bar.css',
  host: {
    role: 'toolbar',
    'aria-label': 'Style de la sélection',
    '(document:mousedown)': 'closeIfOutside($event)',
    '(keydown.escape)': 'closeOnEscape($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagramStyleBar {
  readonly selection = input.required<SelectionStyle | null>();

  readonly changed = output<StyleChange>();

  protected readonly colors = DIAGRAM_COLORS.map((color) => ({
    color,
    label: COLOR_LABELS[color],
    ...colorTones(color),
  }));
  protected readonly widths = [1, 2, 3] as const;
  protected readonly textSizes = TEXT_SIZES;
  protected readonly arrows = ARROW_KINDS;
  protected readonly ends = ENDS;
  // Bout du lien dont la liste des pointes est ouverte.
  protected readonly opened = signal<LinkEnd | null>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected tipLabel(kind: ArrowKind): string {
    return ARROW_LABELS[kind];
  }

  protected toggle(end: LinkEnd): void {
    this.opened.update((current) => (current === end ? null : end));
  }

  protected pick(end: LinkEnd, kind: ArrowKind): void {
    this.opened.set(null);
    this.changed.emit({ [end]: kind });
  }

  protected closeIfOutside(event: Event): void {
    const picker = (event.target as Element | null)?.closest('.picker');
    if (!picker || !this.host.nativeElement.contains(picker)) {
      this.opened.set(null);
    }
  }

  // Échap ferme la liste ouverte, pas la fenêtre de l'éditeur.
  protected closeOnEscape(event: Event): void {
    if (this.opened()) {
      event.preventDefault();
      event.stopPropagation();
      this.opened.set(null);
    }
  }
}
