import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TransitionChange, TransitionSelection } from './state-editing';

type TransitionPart = 'event' | 'guard' | 'action';

const PARTS: { part: TransitionPart; label: string; hint: string }[] = [
  { part: 'event', label: 'Événement', hint: 'ce qui la déclenche' },
  { part: 'guard', label: 'Garde', hint: 'la condition pour la franchir' },
  { part: 'action', label: 'Action', hint: 'ce qu’elle fait' },
];

// Panneau de propriétés d'une transition : son événement, sa garde et son action, chacun
// dans son champ. L'application écrit elle-même « événement [garde] / action ». Il montre
// et émet ; l'éditeur applique.
@Component({
  selector: 'app-transition-panel',
  templateUrl: './transition-panel.html',
  styleUrl: './state-panel.css',
  host: { role: 'region', 'aria-label': 'Propriétés' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransitionPanel {
  readonly selection = input.required<TransitionSelection>();

  readonly transitionChanged = output<TransitionChange>();

  protected readonly parts = PARTS;

  protected setPart(part: TransitionPart, event: Event): void {
    this.transitionChanged.emit({ [part]: (event.target as HTMLInputElement).value });
  }
}
