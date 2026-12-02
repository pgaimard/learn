import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Dropdown, DropdownOption } from '../../core/ui/dropdown';
import { Icon } from '../../core/ui/icon';
import { Modal } from '../../core/ui/modal';
import { DataItemForm } from './data-item-form';
import {
  DATA_TYPE_LABELS,
  DATA_TYPES,
  DataItem,
  DataItemInput,
  DataModel,
  DataType,
  describeType,
  isQualified,
} from './data-model';
import { SortColumn, viewDictionary } from './dictionary-view';
import { DataChanges, DataModelOperation, ProjectModelService } from './project-model.service';
import { Project, ProjectService } from './project.service';

const ALL_TYPES = 'all';

const TYPE_FILTERS: DropdownOption[] = [
  { value: ALL_TYPES, label: 'Tous les types' },
  ...DATA_TYPES.map((type) => ({ value: type, label: DATA_TYPE_LABELS[type] })),
];

// Propriétés d'une donnée, dans l'ordre du formulaire.
const FIELDS: (keyof DataItemInput)[] = [
  'name',
  'type',
  'length',
  'scale',
  'required',
  'description',
  'rule',
  'computed',
  'formula',
  'note',
];

// Ce qui change entre la donnée enregistrée et la saisie ; null retire une propriété.
function changesBetween(item: DataItem, input: DataItemInput): DataChanges {
  const changes: Record<string, unknown> = {};
  for (const field of FIELDS) {
    if (input[field] !== item[field]) {
      changes[field] = input[field] ?? null;
    }
  }
  return changes;
}

// Élément du MCD qui porte chaque donnée : « Client (entité) ».
function ownersOf(model: DataModel): Map<string, string> {
  const owners = new Map<string, string>();
  for (const entity of model.entities) {
    for (const attribute of entity.attributes) {
      owners.set(attribute.data, `${entity.name} (entité)`);
    }
  }
  for (const association of model.associations) {
    for (const data of association.attributes) {
      owners.set(data, `${association.name} (association)`);
    }
  }
  return owners;
}

// Dictionnaire de données d'un projet : un tableau qui se trie, se filtre et se cherche.
// Chaque modification est enregistrée aussitôt, par opération.
@Component({
  selector: 'app-dictionary-page',
  imports: [DataItemForm, Dropdown, Icon, Modal, RouterLink],
  templateUrl: './dictionary-page.html',
  styleUrl: './dictionary-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictionaryPage {
  // Paramètre de la route /modelisation/:projectId/dictionnaire.
  readonly projectId = input.required<string>();

  private readonly projectService = inject(ProjectService);
  private readonly modelService = inject(ProjectModelService);
  private readonly dialog = inject(DialogService);
  private readonly title = inject(Title);

  protected readonly project = signal<Project | null>(null);
  protected readonly data = signal<DataItem[]>([]);
  // Entité ou association qui porte chaque donnée, par identifiant de donnée.
  protected readonly owners = signal(new Map<string, string>());
  private revision = 0;
  protected readonly isLoading = signal(true);
  protected readonly pageErrors = signal<string[]>([]);

  protected readonly search = signal('');
  protected readonly typeFilter = signal(ALL_TYPES);
  protected readonly sort = signal<SortColumn>('name');
  protected readonly descending = signal(false);
  protected readonly typeFilters = TYPE_FILTERS;
  // Données nommées mais pas encore décrites : elles attendent leur type hors du tableau.
  protected readonly pending = computed(() =>
    this.data()
      .filter((item) => !isQualified(item))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  );
  protected readonly qualified = computed(() => this.data().filter(isQualified));
  protected readonly visible = computed(() =>
    viewDictionary(this.qualified(), {
      search: this.search(),
      type: this.typeFilter() === ALL_TYPES ? null : (this.typeFilter() as DataType),
      sort: this.sort(),
      descending: this.descending(),
    }),
  );

  // Donnée en cours de modification, « new » pour une création, null si le formulaire est fermé.
  protected readonly editing = signal<DataItem | 'new' | null>(null);
  protected readonly formErrors = signal<string[]>([]);
  protected readonly isSaving = signal(false);

  protected readonly describeType = describeType;

  constructor() {
    effect(() => this.load(Number(this.projectId())));
  }

  // Un clic sur l'en-tête trie par cette colonne ; un second inverse l'ordre.
  protected sortBy(column: SortColumn): void {
    if (this.sort() === column) {
      this.descending.update((descending) => !descending);
    } else {
      this.sort.set(column);
      this.descending.set(false);
    }
  }

  protected ariaSort(column: SortColumn): 'ascending' | 'descending' | 'none' {
    if (this.sort() !== column) {
      return 'none';
    }
    return this.descending() ? 'descending' : 'ascending';
  }

  protected open(target: DataItem | 'new'): void {
    this.formErrors.set([]);
    this.editing.set(target);
  }

  protected close(): void {
    this.editing.set(null);
  }

  protected save(input: DataItemInput): void {
    const target = this.editing();
    if (target === null || this.isSaving()) {
      return;
    }
    const operation: DataModelOperation =
      target === 'new'
        ? { op: 'add_data', data: input }
        : { op: 'update_data', id: target.id, changes: changesBetween(target, input) };
    this.isSaving.set(true);
    this.apply(operation, {
      next: () => this.close(),
      error: (messages) => this.formErrors.set(messages),
    });
  }

  protected async remove(item: DataItem): Promise<void> {
    const confirmed = await this.dialog.confirmDeletion(
      'Supprimer la donnée',
      this.owners().has(item.id)
        ? `La donnée « ${item.name} » sera retirée du dictionnaire, et de « ${this.owners().get(item.id)} » qui la porte.`
        : `La donnée « ${item.name} » sera retirée du dictionnaire.`,
    );
    if (confirmed) {
      this.apply(
        { op: 'remove_data', id: item.id },
        { next: () => undefined, error: (messages) => this.pageErrors.set(messages) },
      );
    }
  }

  private apply(
    operation: DataModelOperation,
    then: { next: () => void; error: (messages: string[]) => void },
  ): void {
    this.pageErrors.set([]);
    this.modelService.edit(Number(this.projectId()), this.revision, [operation]).subscribe({
      next: ({ model, revision }) => {
        this.isSaving.set(false);
        this.data.set(model.data);
        this.owners.set(ownersOf(model));
        this.revision = revision;
        then.next();
      },
      error: (error: ApiError) => {
        this.isSaving.set(false);
        then.error(error.messages);
      },
    });
  }

  private load(projectId: number): void {
    this.projectService.get(projectId).subscribe({
      next: (project) => {
        this.project.set(project);
        this.title.setTitle(`Dictionnaire – ${project.name}`);
      },
      error: (error: ApiError) => this.pageErrors.set(error.messages),
    });
    this.modelService.get(projectId).subscribe({
      next: ({ model, revision }) => {
        this.data.set(model.data);
        this.owners.set(ownersOf(model));
        this.revision = revision;
        this.isLoading.set(false);
      },
      error: (error: ApiError) => {
        this.pageErrors.set(error.messages);
        this.isLoading.set(false);
      },
    });
  }
}
