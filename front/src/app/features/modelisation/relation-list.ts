import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Relation } from './logical-model';

// Notation textuelle du MLD : une ligne par table, puis ce que désigne chaque clé étrangère.
@Component({
  selector: 'app-relation-list',
  templateUrl: './relation-list.html',
  styleUrl: './relation-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelationList {
  readonly relations = input.required<Relation[]>();
  // Identifiant du titre qui nomme la liste.
  readonly labelledBy = input.required<string>();
}
