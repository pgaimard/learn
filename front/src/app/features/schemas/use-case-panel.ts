import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { UseCaseRelation } from './diagram';
import { USE_CASE_LINKS, UseCaseSelection } from './use-case-editing';

// Panneau de propriétés d'un diagramme de cas d'utilisation : la nature du lien
// sélectionné. Il montre et émet ; l'éditeur applique.
@Component({
  selector: 'app-use-case-panel',
  templateUrl: './use-case-panel.html',
  styleUrl: './use-case-panel.css',
  host: { role: 'region', 'aria-label': 'Propriétés' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UseCasePanel {
  readonly selection = input.required<UseCaseSelection>();
  readonly relationChanged = output<UseCaseRelation | null>();

  protected readonly links = USE_CASE_LINKS;
}
