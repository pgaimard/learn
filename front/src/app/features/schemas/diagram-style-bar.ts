import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon } from '../../core/ui/icon';
import { DiagramColor, TextSize } from './diagram';
import { colorTones, DIAGRAM_COLORS } from './diagram-style';
import { SelectionStyle, StyleChange } from './diagram-styling';

const COLOR_LABELS: Record<DiagramColor, string> = {
  neutral: 'Neutre',
  teal: 'Sarcelle',
  blue: 'Bleu',
  amber: 'Ambre',
  purple: 'Violet',
  pink: 'Rose',
  green: 'Vert',
};

const TEXT_SIZES: { size: TextSize; label: string }[] = [
  { size: 'small', label: 'Petit texte' },
  { size: 'medium', label: 'Texte moyen' },
  { size: 'large', label: 'Grand texte' },
];

// Barre de styles de l'éditeur de schémas : elle montre le style de la sélection et émet
// chaque réglage. Sans sélection, ses réglages sont inactifs.
@Component({
  selector: 'app-diagram-style-bar',
  imports: [Icon],
  templateUrl: './diagram-style-bar.html',
  styleUrl: './diagram-style-bar.css',
  host: { role: 'toolbar', 'aria-label': 'Style de la sélection' },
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
}
