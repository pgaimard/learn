import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

let nextId = 0;

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

// Champ texte à propositions, à la place du <datalist> du navigateur : la saisie reste
// libre, et une liste dessinée par l'application propose des valeurs à la souris ou au
// clavier. Comme un <input>, il prévient par l'événement « change » de son champ, qui
// remonte jusqu'à lui : un choix dans la liste le déclenche aussi.
@Component({
  selector: 'app-suggest-input',
  templateUrl: './suggest-input.html',
  // La liste reprend l'habillage de la liste déroulante.
  styleUrls: ['./dropdown.css', './suggest-input.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuggestInput {
  readonly suggestions = input.required<string[]>();
  readonly value = input('');
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly maxLength = input<number | null>(null);
  readonly monospace = input(false, { transform: booleanAttribute });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  protected readonly listId = `suggest-input-${nextId++}`;
  protected readonly isOpen = signal(false);
  // Texte tapé depuis l'ouverture ; nul tant que rien n'est tapé : tout est proposé.
  protected readonly query = signal<string | null>(null);
  // -1 : aucune proposition désignée, Entrée valide le texte tapé.
  protected readonly activeIndex = signal(-1);
  // Valeur choisie dans la liste et déjà annoncée : le navigateur ne la redit pas.
  private chosen: string | null = null;

  protected readonly visible = computed(() => {
    const query = normalize(this.query()?.trim() ?? '');
    return query
      ? this.suggestions().filter((suggestion) => normalize(suggestion).includes(query))
      : this.suggestions();
  });
  protected readonly isShown = computed(() => this.isOpen() && this.visible().length > 0);
  protected readonly activeId = computed(() =>
    this.isShown() && this.activeIndex() >= 0 ? this.optionId(this.activeIndex()) : null,
  );

  constructor() {
    afterRenderEffect(() => {
      if (!this.isShown() || this.activeIndex() < 0) {
        return;
      }
      const active = this.host.nativeElement.querySelector<HTMLElement>('.is-active');
      // Absent de l'environnement de test, qui ne fait pas de mise en page.
      if (typeof active?.scrollIntoView === 'function') {
        active.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  protected optionId(index: number): string {
    return `${this.listId}-${index}`;
  }

  protected open(): void {
    if (!this.isOpen()) {
      this.query.set(null);
      this.activeIndex.set(-1);
      this.isOpen.set(true);
    }
  }

  protected close(): void {
    this.isOpen.set(false);
  }

  protected search(query: string): void {
    this.chosen = null;
    this.query.set(query);
    this.activeIndex.set(-1);
    this.isOpen.set(true);
  }

  protected choose(suggestion: string): void {
    const field = this.field().nativeElement;
    this.close();
    if (field.value === suggestion) {
      return;
    }
    field.value = suggestion;
    this.chosen = suggestion;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Après un choix, le navigateur annonce à son tour le changement en quittant le champ.
  protected dropRepeat(event: Event): void {
    if (event.isTrusted && this.field().nativeElement.value === this.chosen) {
      event.stopPropagation();
    }
    if (event.isTrusted) {
      this.chosen = null;
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.isShown()) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        this.open();
      }
      return;
    }
    const last = this.visible().length - 1;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex.set(Math.min(this.activeIndex() + 1, last));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.set(Math.max(this.activeIndex() - 1, 0));
    } else if (event.key === 'Enter' && this.activeIndex() >= 0) {
      event.preventDefault();
      this.choose(this.visible()[this.activeIndex()]);
    } else if (event.key === 'Enter') {
      this.close();
    } else if (event.key === 'Escape') {
      // La liste se ferme seule : ce qui la contient reste ouvert.
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  }
}
