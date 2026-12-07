import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SuggestInput } from '../../core/ui/suggest-input';
import { ClassRelation, Navigability } from './diagram';
import {
  CLASS_LINKS,
  ClassLinkChange,
  ClassLinkSelection,
  MULTIPLICITIES,
} from './class-link-editing';

type EndText = 'sourceMultiplicity' | 'targetMultiplicity' | 'sourceRole' | 'targetRole';

// Panneau de propriétés d'un lien d'un diagramme de classes : sa nature, puis pour une
// association, une agrégation ou une composition, la multiplicité et le rôle de chaque
// bout et le sens de parcours. Il montre et émet ; l'éditeur applique.
@Component({
  selector: 'app-class-link-panel',
  imports: [SuggestInput],
  templateUrl: './class-link-panel.html',
  styleUrl: './class-link-panel.css',
  host: { role: 'region', 'aria-label': 'Propriétés' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassLinkPanel {
  readonly selection = input.required<ClassLinkSelection>();

  readonly relationChanged = output<ClassRelation | null>();
  readonly linkChanged = output<ClassLinkChange>();

  protected readonly links = CLASS_LINKS;
  protected readonly multiplicities = MULTIPLICITIES;

  // Les deux bouts du lien, avec la classe qu'ils touchent.
  protected readonly ends = computed(() => {
    const { source, target, sourceMultiplicity, targetMultiplicity, sourceRole, targetRole } =
      this.selection();
    return [
      {
        title: `Départ : « ${source} »`,
        of: `de « ${source} »`,
        multiplicity: { key: 'sourceMultiplicity' as const, value: sourceMultiplicity },
        role: { key: 'sourceRole' as const, value: sourceRole },
      },
      {
        title: `Arrivée : « ${target} »`,
        of: `de « ${target} »`,
        multiplicity: { key: 'targetMultiplicity' as const, value: targetMultiplicity },
        role: { key: 'targetRole' as const, value: targetRole },
      },
    ];
  });

  // Sens de parcours proposés. Le losange d'une agrégation ou d'une composition occupe le
  // départ : elle ne se parcourt que vers l'arrivée.
  protected readonly ways = computed(() => {
    const { source, target, relation } = this.selection();
    const all: { way: Navigability | null; label: string }[] = [
      { way: null, label: 'Non précisée' },
      { way: 'forward', label: `Vers « ${target} »` },
      { way: 'backward', label: `Vers « ${source} »` },
      { way: 'both', label: 'Les deux sens' },
    ];
    return relation === null ? all : all.slice(0, 2);
  });

  protected setText(key: EndText, event: Event): void {
    this.linkChanged.emit({ [key]: (event.target as HTMLInputElement).value });
  }
}
