import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { Icon } from '../../core/ui/icon';
import { Cardinality, DiagramAttribute } from './diagram';
import { LinkChange, MeriseSelection } from './merise-editing';

const CARDINALITIES: Cardinality[] = ['0,1', '1,1', '0,n', '1,n'];

// Panneau de propriétés d'un MCD : les attributs de l'entité ou de l'association
// sélectionnée, ou la cardinalité du lien sélectionné. Il montre et émet ; l'éditeur applique.
@Component({
  selector: 'app-merise-panel',
  imports: [Icon],
  templateUrl: './merise-panel.html',
  styleUrl: './merise-panel.css',
  host: { role: 'region', 'aria-label': 'Propriétés' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerisePanel {
  readonly selection = input.required<MeriseSelection>();

  // Nouvelle liste des attributs de la forme sélectionnée.
  readonly attributesChanged = output<DiagramAttribute[]>();
  // Attribut à ajouter : l'éditeur lui donne son identifiant.
  readonly attributeAdded = output();
  readonly linkChanged = output<LinkChange>();

  protected readonly cardinalities = CARDINALITIES;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // Place le curseur dans le nom du dernier attribut, celui qui vient d'être ajouté.
  focusLastAttribute(): void {
    const names = this.host.querySelectorAll<HTMLInputElement>('.attribute-name');
    names.item(names.length - 1)?.focus();
  }

  protected rename(attributes: DiagramAttribute[], index: number, event: Event): void {
    const name = (event.target as HTMLInputElement).value.trim();
    if (name === attributes[index].name) {
      return;
    }
    this.attributesChanged.emit(
      attributes.map((attribute, rank) => (rank === index ? { ...attribute, name } : attribute)),
    );
  }

  protected setIdentifier(attributes: DiagramAttribute[], index: number, event: Event): void {
    const identifier = (event.target as HTMLInputElement).checked;
    this.attributesChanged.emit(
      attributes.map((attribute, rank) =>
        rank === index ? { id: attribute.id, name: attribute.name, identifier } : attribute,
      ),
    );
  }

  protected move(attributes: DiagramAttribute[], index: number, step: -1 | 1): void {
    const moved = [...attributes];
    const [attribute] = moved.splice(index, 1);
    moved.splice(index + step, 0, attribute);
    this.attributesChanged.emit(moved);
  }

  protected remove(attributes: DiagramAttribute[], index: number): void {
    this.attributesChanged.emit(attributes.filter((_, rank) => rank !== index));
  }

  // Un second clic sur la cardinalité choisie la retire.
  protected pick(current: Cardinality | null, cardinality: Cardinality): void {
    this.linkChanged.emit({ cardinality: current === cardinality ? null : cardinality });
  }

  protected setRole(event: Event): void {
    this.linkChanged.emit({ role: (event.target as HTMLInputElement).value });
  }

  protected setRelative(event: Event): void {
    this.linkChanged.emit({ relative: (event.target as HTMLInputElement).checked });
  }
}
