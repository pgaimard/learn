import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { Icon } from '../../core/ui/icon';
import { SuggestInput } from '../../core/ui/suggest-input';
import { Cardinality, DiagramAttribute } from './diagram';
import { CONSTRAINT_SIGLES, LinkChange, MeriseSelection } from './merise-editing';

const CARDINALITIES: Cardinality[] = ['0,1', '1,1', '0,n', '1,n'];

// Panneau de propriétés d'un MCD : les attributs de l'entité ou de l'association
// sélectionnée, la cardinalité du lien sélectionné, ou le sigle de la contrainte
// sélectionnée. Il montre et émet ; l'éditeur applique.
@Component({
  selector: 'app-merise-panel',
  imports: [Icon, SuggestInput],
  templateUrl: './merise-panel.html',
  styleUrl: './merise-panel.css',
  host: { role: 'region', 'aria-label': 'Propriétés' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerisePanel {
  readonly selection = input.required<MeriseSelection>();
  // Données existantes qu'un attribut peut reprendre : taper leur nom les désigne, au lieu
  // d'en créer une nouvelle.
  readonly suggestions = input<Pick<DiagramAttribute, 'id' | 'name'>[]>([]);
  protected readonly suggestionNames = computed(() =>
    this.suggestions().map((suggestion) => suggestion.name),
  );

  // Noms d'attribut déjà pris ailleurs, avec l'élément qui les porte : dans un modèle, une
  // donnée n'a qu'un porteur. Vide pour un simple dessin.
  readonly taken = input<{ name: string; owner: string }[]>([]);
  // Vrai dans un modèle : deux attributs de la forme ne peuvent pas avoir le même nom.
  readonly uniqueNames = input(false);

  // Refus de la dernière saisie, dit sous la liste.
  protected readonly refusal = signal('');

  // Nouvelle liste des attributs de la forme sélectionnée.
  readonly attributesChanged = output<DiagramAttribute[]>();
  // Attribut à ajouter : l'éditeur lui donne son identifiant.
  readonly attributeAdded = output();
  readonly linkChanged = output<LinkChange>();
  // Sigle choisi pour la contrainte sélectionnée.
  readonly constraintChanged = output<string>();

  protected readonly cardinalities = CARDINALITIES;
  protected readonly sigles = CONSTRAINT_SIGLES;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // Place le curseur dans le nom du dernier attribut, celui qui vient d'être ajouté.
  focusLastAttribute(): void {
    const names = this.host.querySelectorAll<HTMLInputElement>('.attribute-name input');
    names.item(names.length - 1)?.focus();
  }

  protected rename(attributes: DiagramAttribute[], index: number, event: Event): void {
    const field = event.target as HTMLInputElement;
    const name = field.value.trim();
    this.refusal.set('');
    if (name === attributes[index].name) {
      return;
    }
    const owner = this.ownerOf(name, attributes, index);
    if (name !== '' && owner !== null) {
      // Le champ reprend son ancien nom : rien n'est changé.
      field.value = attributes[index].name;
      this.refusal.set(`« ${name} » est déjà un attribut de « ${owner} ».`);
      return;
    }
    const known = this.suggestions().find(
      (suggestion) => suggestion.name.toLowerCase() === name.toLowerCase(),
    );
    // Le nom d'une donnée existante la désigne : l'attribut prend son identifiant.
    const renamed = known ? { id: known.id, name: known.name } : { name };
    this.attributesChanged.emit(
      attributes.map((attribute, rank) =>
        rank === index ? { ...attribute, ...renamed } : attribute,
      ),
    );
  }

  // Élément qui porte déjà un attribut de ce nom, ailleurs ou dans la forme elle-même.
  private ownerOf(name: string, attributes: DiagramAttribute[], index: number): string | null {
    const lower = name.toLowerCase();
    const elsewhere = this.taken().find((entry) => entry.name.toLowerCase() === lower);
    if (elsewhere) {
      return elsewhere.owner;
    }
    const selection = this.selection();
    const twice = attributes.some(
      (other, rank) => rank !== index && other.name.toLowerCase() === lower,
    );
    return this.uniqueNames() && twice && 'name' in selection ? selection.name : null;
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
