import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { Diagram } from '../schemas/diagram';
import { DiagramEditor } from '../schemas/diagram-editor';
import { DiagramPreview } from '../schemas/diagram-preview';
import { associationSize, entitySize } from '../schemas/merise-geometry';
import { DataModel, ModelView } from './data-model';
import { viewDiagram, viewOperations } from './model-view';
import { DataModelOperation, ModelAlert, ProjectModelService } from './project-model.service';
import { Project, ProjectService } from './project.service';

// Délai sans modification avant d'enregistrer le dessin d'une vue.
const SAVE_DELAY = 800;
// Écart laissé sous le dessin pour un élément qu'on y place.
const PLACE_GAP = 40;

const EMPTY_MODEL: DataModel = {
  version: 1,
  data: [],
  entities: [],
  associations: [],
  links: [],
  views: [],
};

type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'failed';

const STATUS: Record<SaveState, string> = {
  idle: '',
  pending: 'Modifications en attente…',
  saving: 'Enregistrement…',
  saved: 'Enregistré',
  failed: 'Enregistrement impossible',
};

// Entité ou association du modèle, avec les vues qui la montrent.
interface ModelElement {
  id: string;
  name: string;
  kind: 'Entité' | 'Association';
  views: ModelView[];
  // Vues où elle peut encore être placée.
  otherViews: ModelView[];
}

// MCD d'un projet : ses vues, dessinées avec l'éditeur de schémas en mode Merise, et les
// éléments de son modèle. Une vue ne montre que ce qu'on y pose ; l'effacer d'une vue ne
// le retire pas du modèle.
@Component({
  selector: 'app-mcd-page',
  imports: [DiagramEditor, DiagramPreview, Icon, RouterLink],
  templateUrl: './mcd-page.html',
  styleUrl: './mcd-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McdPage {
  // Paramètre de la route /modelisation/:projectId/mcd.
  readonly projectId = input.required<string>();

  private readonly projectService = inject(ProjectService);
  private readonly modelService = inject(ProjectModelService);
  private readonly dialog = inject(DialogService);
  private readonly title = inject(Title);
  private readonly router = inject(Router);

  protected readonly project = signal<Project | null>(null);
  protected readonly model = signal<DataModel>(EMPTY_MODEL);
  private revision = 0;
  // Vérifications du modèle, mises à jour à chaque enregistrement.
  protected readonly alerts = signal<ModelAlert[]>([]);
  protected readonly errorCount = computed(
    () => this.alerts().filter((alert) => alert.severity === 'error').length,
  );
  protected readonly warningCount = computed(() => this.alerts().length - this.errorCount());
  protected readonly isLoading = signal(true);
  protected readonly errors = signal<string[]>([]);

  protected readonly previews = computed(() =>
    this.model().views.map((view) => ({ view, diagram: viewDiagram(this.model(), view) })),
  );
  protected readonly elements = computed<ModelElement[]>(() => {
    const { entities, associations, views } = this.model();
    const describe = (id: string, name: string, kind: ModelElement['kind']): ModelElement => ({
      id,
      name,
      kind,
      views: views.filter((view) => view.nodes.some((node) => node.id === id)),
      otherViews: views.filter((view) => !view.nodes.some((node) => node.id === id)),
    });
    return [
      ...entities.map((entity) => describe(entity.id, entity.name, 'Entité')),
      ...associations.map((entry) => describe(entry.id, entry.name, 'Association')),
    ].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  });

  // Vue ouverte dans l'éditeur, avec le dessin qu'elle avait à l'ouverture.
  protected readonly edited = signal<{ id: string; name: string; diagram: Diagram } | null>(null);
  private readonly saveState = signal<SaveState>('idle');
  // Un refus se lit dans l'en-tête de l'éditeur : la page est cachée derrière lui.
  protected readonly status = computed(() =>
    this.saveState() === 'failed' && this.errors().length > 0
      ? `${STATUS.failed} : ${this.errors().join(' ')}`
      : STATUS[this.saveState()],
  );
  // Tous les identifiants du modèle : l'éditeur n'en redonne aucun.
  protected readonly reservedIds = computed(() => {
    const { data, entities, associations, links, views } = this.model();
    return [data, entities, associations, links, views].flatMap((list) =>
      list.map((item) => item.id),
    );
  });
  // Données que personne ne porte encore : un attribut peut les reprendre par leur nom.
  protected readonly freeData = computed(() => {
    const { data, entities, associations } = this.model();
    const carried = new Set([
      ...entities.flatMap((entity) => entity.attributes.map((attribute) => attribute.data)),
      ...associations.flatMap((entry) => entry.attributes),
    ]);
    return data.filter((item) => !carried.has(item.id)).map(({ id, name }) => ({ id, name }));
  });

  // Attributs portés par des éléments que la vue ouverte ne montre pas : l'éditeur refuse
  // d'en nommer un second du même nom.
  protected readonly attributeOwners = computed(() => {
    const { data, entities, associations, views } = this.model();
    const names = new Map(data.map((item) => [item.id, item.name]));
    const shown = new Set(
      views.find((view) => view.id === this.edited()?.id)?.nodes.map((node) => node.id),
    );
    const owned = [
      ...entities.map((entity) => ({
        ...entity,
        attributes: entity.attributes.map((attribute) => attribute.data),
      })),
      ...associations,
    ];
    return owned
      .filter((element) => !shown.has(element.id))
      .flatMap((element) =>
        element.attributes.map((id) => ({ name: names.get(id) ?? '', owner: element.name })),
      );
  });

  // Dernier dessin de la vue ouverte qui reste à enregistrer.
  private unsaved: Diagram | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => this.load(Number(this.projectId())));
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  // Une vue se crée par son nom, puis s'ouvre aussitôt dans l'éditeur.
  protected async addView(): Promise<void> {
    const name = await this.dialog.prompt({
      title: 'Nouvelle vue',
      label: 'Nom',
      initialValue: '',
    });
    if (!name?.trim()) {
      return;
    }
    const known = new Set(this.model().views.map((view) => view.id));
    this.apply([{ op: 'add_view', view: { name: name.trim() } as ModelView }], () => {
      const created = this.model().views.find((view) => !known.has(view.id));
      if (created) {
        this.open(created);
      }
    });
  }

  protected open(view: ModelView): void {
    this.errors.set([]);
    this.unsaved = null;
    this.saveState.set('idle');
    this.edited.set({ id: view.id, name: view.name, diagram: viewDiagram(this.model(), view) });
  }

  // Chaque modification repousse l'enregistrement : il part quand le dessin se pose.
  protected onChanged(diagram: Diagram): void {
    this.unsaved = diagram;
    if (this.saveState() !== 'saving') {
      this.saveState.set('pending');
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY);
  }

  // À la fermeture, ce qui reste à enregistrer part tout de suite.
  protected onClosed(diagram: Diagram): void {
    const viewId = this.edited()?.id;
    this.unsaved = diagram;
    clearTimeout(this.timer);
    this.edited.set(null);
    this.flush(viewId);
  }

  protected async renameView(view: ModelView): Promise<void> {
    const name = await this.dialog.prompt({
      title: 'Renommer la vue',
      label: 'Nom',
      initialValue: view.name,
    });
    if (name?.trim() && name.trim() !== view.name) {
      this.apply([{ op: 'update_view', id: view.id, changes: { name: name.trim() } }]);
    }
  }

  protected async removeView(view: ModelView): Promise<void> {
    const confirmed = await this.dialog.confirmDeletion(
      'Supprimer la vue',
      `La vue « ${view.name} » sera supprimée. Les entités et les associations qu’elle montre restent dans le modèle.`,
    );
    if (confirmed) {
      this.apply([{ op: 'remove_view', id: view.id }]);
    }
  }

  // Pose un élément du modèle dans une vue, sous ce qu'elle montre déjà.
  protected place(element: ModelElement, view: ModelView): void {
    const { entities, associations, data } = this.model();
    const names = new Map(data.map((item) => [item.id, item.name]));
    const entity = entities.find((entry) => entry.id === element.id);
    const association = associations.find((entry) => entry.id === element.id);
    const size = entity
      ? entitySize(
          entity.name,
          entity.attributes.map((attribute) => ({
            id: attribute.data,
            name: names.get(attribute.data) ?? '',
          })),
        )
      : associationSize(
          element.name,
          (association?.attributes ?? []).map((id) => ({ id, name: names.get(id) ?? '' })),
        );
    const left = Math.min(0, ...view.nodes.map((node) => node.x));
    const bottom = Math.max(0, ...view.nodes.map((node) => node.y + node.height));
    const nodes = [
      ...view.nodes,
      { id: element.id, x: left, y: view.nodes.length > 0 ? bottom + PLACE_GAP : 0, ...size },
    ];
    this.apply([{ op: 'update_view', id: view.id, changes: { nodes } }]);
  }

  protected async removeElement(element: ModelElement): Promise<void> {
    const confirmed = await this.dialog.confirmDeletion(
      element.kind === 'Entité' ? 'Supprimer l’entité' : 'Supprimer l’association',
      `« ${element.name} » sera retirée du modèle et de toutes les vues, avec ses liens. Ses données restent au dictionnaire.`,
    );
    if (confirmed) {
      this.apply([
        element.kind === 'Entité'
          ? { op: 'remove_entity', id: element.id }
          : { op: 'remove_association', id: element.id },
      ]);
    }
  }

  // Mène à ce qu'une alerte désigne : une donnée au dictionnaire, un élément du MCD dans
  // la première vue qui le montre.
  protected show(alert: ModelAlert): void {
    const { kind, id } = alert.target;
    if (kind === 'data') {
      void this.router.navigate(['/modelisation', this.projectId(), 'dictionnaire']);
      return;
    }
    const link = this.model().links.find((entry) => entry.id === id);
    const shown = link ? [link.entity, link.association] : [id];
    const view = this.model().views.find((entry) =>
      shown.every((element) => entry.nodes.some((node) => node.id === element)),
    );
    if (view) {
      this.open(view);
    } else {
      this.errors.set(['Cet élément n’est dans aucune vue : placez-le d’abord dans une vue.']);
    }
  }

  // Envoie l'écart entre le dernier dessin et le modèle. Un enregistrement à la fois : ce
  // qui arrive pendant un envoi part à sa suite, comparé au modèle qu'il a rendu.
  private flush(viewId = this.edited()?.id): void {
    const diagram = this.unsaved;
    const view = this.model().views.find((entry) => entry.id === viewId);
    if (!diagram || !view || this.saveState() === 'saving') {
      return;
    }
    this.unsaved = null;
    const operations = viewOperations(this.model(), view, diagram);
    if (operations.length === 0) {
      this.saveState.set('saved');
      return;
    }
    this.saveState.set('saving');
    this.apply(
      operations,
      () => {
        this.saveState.set('saved');
        this.flush(viewId);
      },
      () => {
        // Le dessin refusé reste à enregistrer : une modification suivante le renverra.
        this.unsaved ??= diagram;
        this.saveState.set('failed');
      },
    );
  }

  private apply(operations: DataModelOperation[], then?: () => void, failed?: () => void): void {
    this.errors.set([]);
    this.modelService.edit(Number(this.projectId()), this.revision, operations).subscribe({
      next: ({ model, revision, alerts }) => {
        this.model.set(model);
        this.revision = revision;
        this.alerts.set(alerts);
        then?.();
      },
      error: (error: ApiError) => {
        this.errors.set(error.messages);
        failed?.();
      },
    });
  }

  private load(projectId: number): void {
    this.projectService.get(projectId).subscribe({
      next: (project) => {
        this.project.set(project);
        this.title.setTitle(`MCD – ${project.name}`);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
    this.modelService.get(projectId).subscribe({
      next: ({ model, revision, alerts }) => {
        this.model.set(model);
        this.revision = revision;
        this.alerts.set(alerts);
        this.isLoading.set(false);
      },
      error: (error: ApiError) => {
        this.errors.set(error.messages);
        this.isLoading.set(false);
      },
    });
  }
}
