import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { Dropdown, DropdownOption } from '../../core/ui/dropdown';
import { Icon } from '../../core/ui/icon';
import { SuggestInput } from '../../core/ui/suggest-input';
import { ClassKind, ClassMember, ClassParameter, Visibility } from './diagram';
import { CLASS_KINDS, ClassSelection } from './class-editing';
import { VISIBILITIES } from './class-geometry';

// Panneau de propriétés d'un diagramme de classes : la nature de la classe sélectionnée,
// ses attributs et ses opérations, chaque partie d'une signature dans son champ. Il montre
// et émet ; l'éditeur applique.

// Changement des membres, appliqué par l'éditeur à la liste qu'il lit dans le dessin : deux
// saisies qui se suivent de près ne partent pas de la même liste.
export type MembersChange = (members: ClassMember[]) => ClassMember[];

const VISIBILITY_LABELS: Record<Visibility, string> = {
  public: 'public',
  private: 'privé',
  protected: 'protégé',
  package: 'paquetage',
};

@Component({
  selector: 'app-class-panel',
  imports: [Dropdown, Icon, SuggestInput],
  templateUrl: './class-panel.html',
  styleUrl: './class-panel.css',
  host: { role: 'region', 'aria-label': 'Propriétés' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassPanel {
  readonly selection = input.required<ClassSelection>();
  // Types proposés quand on saisit un type ; la saisie reste libre.
  readonly types = input<string[]>([]);

  readonly kindChanged = output<ClassKind | null>();
  readonly membersChanged = output<MembersChange>();
  // Membre à ajouter : l'éditeur lui donne son identifiant.
  readonly memberAdded = output<ClassMember['kind']>();

  protected readonly kinds = CLASS_KINDS;
  // Le bouton ne montre que le symbole ; la liste le dit en toutes lettres.
  protected readonly visibilityOptions: DropdownOption[] = [
    { value: '', label: 'Aucune', short: '' },
    ...VISIBILITIES.map(({ visibility, symbol }) => ({
      value: visibility,
      label: `${symbol} ${VISIBILITY_LABELS[visibility]}`,
      short: symbol,
    })),
  ];
  protected readonly isEnumeration = computed(() => this.selection().kind === 'enumeration');
  // Les deux compartiments de la classe ; les attributs d'une énumération sont ses valeurs.
  protected readonly groups = computed(() => {
    const members = this.selection().members;
    const values = this.isEnumeration();
    return [
      {
        kind: 'attribute' as const,
        title: values ? 'Valeurs' : 'Attributs',
        one: values ? 'la valeur' : 'l’attribut',
        add: values ? 'Ajouter une valeur' : 'Ajouter un attribut',
        empty: values ? 'Aucune valeur.' : 'Aucun attribut.',
        members: members.filter((member) => member.kind === 'attribute'),
      },
      {
        kind: 'operation' as const,
        title: 'Opérations',
        one: 'l’opération',
        add: 'Ajouter une opération',
        empty: 'Aucune opération.',
        members: members.filter((member) => member.kind === 'operation'),
      },
    ];
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // Place le curseur dans le nom du dernier membre du compartiment, celui qui vient d'être
  // ajouté.
  focusLast(kind: ClassMember['kind']): void {
    const names = this.host.querySelectorAll<HTMLInputElement>(
      `[data-kind="${kind}"] .member-name`,
    );
    names.item(names.length - 1)?.focus();
  }

  private patch(id: string, change: (member: ClassMember) => ClassMember): void {
    this.membersChanged.emit((members) =>
      members.map((member) => (member.id === id ? change(member) : member)),
    );
  }

  protected rename(member: ClassMember, event: Event): void {
    const name = (event.target as HTMLInputElement).value;
    this.patch(member.id, (current) => ({ ...current, name }));
  }

  protected setType(member: ClassMember, event: Event): void {
    const type = (event.target as HTMLInputElement).value;
    this.patch(member.id, (current) => ({ ...current, type }));
  }

  protected setVisibility(member: ClassMember, value: string): void {
    const visibility = VISIBILITIES.find((entry) => entry.visibility === value)?.visibility;
    this.patch(member.id, (current) => ({ ...current, visibility }));
  }

  // Échange le membre avec son voisin du même compartiment.
  protected move({ id, kind }: ClassMember, step: -1 | 1): void {
    this.membersChanged.emit((members) => {
      const same = members.filter((other) => other.kind === kind);
      const neighbour = same[same.findIndex((other) => other.id === id) + step] as
        ClassMember | undefined;
      const from = members.findIndex((other) => other.id === id);
      const to = members.findIndex((other) => other.id === neighbour?.id);
      const moved = [...members];
      if (from >= 0 && to >= 0) {
        [moved[from], moved[to]] = [moved[to], moved[from]];
      }
      return moved;
    });
  }

  protected remove({ id }: ClassMember): void {
    this.membersChanged.emit((members) => members.filter((other) => other.id !== id));
  }

  private setParameters(
    member: ClassMember,
    change: (parameters: ClassParameter[]) => ClassParameter[],
  ): void {
    this.patch(member.id, (current) => ({
      ...current,
      parameters: change(current.parameters ?? []),
    }));
  }

  protected addParameter(member: ClassMember): void {
    this.setParameters(member, (parameters) => [...parameters, { name: '' }]);
    // Le champ du nouveau paramètre n'existe qu'au rendu suivant.
    setTimeout(() => {
      const names = this.host.querySelectorAll<HTMLInputElement>(
        `[data-member="${member.id}"] .parameter-name`,
      );
      names.item(names.length - 1)?.focus();
    });
  }

  protected setParameter(
    member: ClassMember,
    index: number,
    field: keyof ClassParameter,
    event: Event,
  ): void {
    const value = (event.target as HTMLInputElement).value;
    this.setParameters(member, (parameters) =>
      parameters.map((parameter, rank) =>
        rank === index ? { ...parameter, [field]: value } : parameter,
      ),
    );
  }

  protected removeParameter(member: ClassMember, index: number): void {
    this.setParameters(member, (parameters) => parameters.filter((_, rank) => rank !== index));
  }
}
