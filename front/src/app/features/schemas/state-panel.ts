import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { StateActivities } from './diagram';
import { StateSelection } from './state-editing';

// Changement des activités, appliqué par l'éditeur à celles qu'il lit dans le dessin : deux
// saisies qui se suivent de près ne partent pas du même état.
export type ActivitiesChange = (activities: StateActivities) => StateActivities;

const ACTIVITIES: { kind: keyof StateActivities; hint: string }[] = [
  { kind: 'entry', hint: 'à l’entrée dans l’état' },
  { kind: 'do', hint: 'tant qu’on y est' },
  { kind: 'exit', hint: 'à la sortie' },
];

// Panneau de propriétés d'un état : ses activités internes, chacune dans son champ, et
// l'ajout d'une transition réflexive. Il montre et émet ; l'éditeur applique.
@Component({
  selector: 'app-state-panel',
  templateUrl: './state-panel.html',
  styleUrl: './state-panel.css',
  host: { role: 'region', 'aria-label': 'Propriétés' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatePanel {
  readonly selection = input.required<StateSelection>();

  readonly activitiesChanged = output<ActivitiesChange>();
  readonly selfTransitionAdded = output<void>();

  protected readonly activities = ACTIVITIES;

  protected setActivity(kind: keyof StateActivities, event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.activitiesChanged.emit((current) => ({ ...current, [kind]: text }));
  }
}
