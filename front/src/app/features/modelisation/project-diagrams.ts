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
import { RouterLink } from '@angular/router';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { Diagram, DiagramMode } from '../schemas/diagram';
import { DIAGRAM_MODES } from '../schemas/diagram-modes';
import { DiagramEditor } from '../schemas/diagram-editor';
import { DiagramPreview } from '../schemas/diagram-preview';
import { ProjectDiagram, ProjectDiagramService } from './project-diagram.service';

// Délai sans modification avant d'enregistrer le dessin.
const SAVE_DELAY = 800;

type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'failed';

const STATUS: Record<SaveState, string> = {
  idle: '',
  pending: 'Modifications en attente…',
  saving: 'Enregistrement…',
  saved: 'Enregistré',
  failed: 'Enregistrement impossible',
};

// Diagrammes UML proposés, dans l'ordre où la rubrique les range.
const UML_MODES: DiagramMode[] = ['use-case', 'class', 'state'];

// Ce qui change entre les deux rubriques qui montrent des schémas d'un projet.
const KINDS = {
  schemas: {
    id: 'diagrams-title',
    title: 'Schémas',
    add: 'Nouveau schéma',
    empty: 'Aucun schéma pour l’instant.',
    one: 'schéma',
  },
  uml: {
    id: 'uml-title',
    title: 'UML',
    add: 'Nouveau diagramme',
    empty: 'Aucun diagramme UML pour l’instant.',
    one: 'diagramme',
  },
} as const;

// Rubrique « Schémas » d'un projet : ses schémas libres, dessinés avec l'éditeur des cours
// et enregistrés au fil de l'eau. La rubrique « UML » est la même, pour ses diagrammes UML,
// créés avec leur type et rangés par type.
@Component({
  selector: 'app-project-diagrams',
  imports: [DiagramEditor, DiagramPreview, Icon, RouterLink],
  templateUrl: './project-diagrams.html',
  styleUrl: './project-diagrams.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectDiagrams {
  readonly projectId = input.required<number>();
  readonly kind = input<keyof typeof KINDS>('schemas');

  protected readonly texts = computed(() => KINDS[this.kind()]);
  // Ce qui se crée dans la rubrique : un schéma libre, ou un diagramme UML de chaque type.
  protected readonly creations = computed(() =>
    this.kind() === 'uml'
      ? UML_MODES.map((mode) => ({ mode, label: DIAGRAM_MODES[mode].label }))
      : [{ mode: undefined, label: this.texts().add }],
  );

  private readonly diagramService = inject(ProjectDiagramService);
  private readonly dialog = inject(DialogService);

  private readonly all = signal<ProjectDiagram[]>([]);
  // Schémas de la rubrique : les diagrammes UML d'un côté, par type puis par nom, tous les
  // autres schémas de l'autre.
  protected readonly diagrams = computed(() => {
    const isUml = this.kind() === 'uml';
    const rank = (diagram: ProjectDiagram): number => UML_MODES.indexOf(diagram.diagram.mode);
    return this.all()
      .filter((diagram) => rank(diagram) >= 0 === isUml)
      .sort((a, b) => rank(a) - rank(b));
  });
  protected readonly errors = signal<string[]>([]);
  // Schéma ouvert dans l'éditeur, tel qu'il a été lu ; null si l'éditeur est fermé.
  protected readonly edited = signal<ProjectDiagram | null>(null);
  private readonly saveState = signal<SaveState>('idle');
  protected readonly status = computed(() => STATUS[this.saveState()]);

  // Dessin modifié qui reste à enregistrer, et révision du schéma en base.
  private unsaved: Diagram | null = null;
  private revision = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => this.load(this.projectId()));
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  // Un schéma se crée par son nom, puis s'ouvre aussitôt dans l'éditeur. Un diagramme UML
  // se crée avec son type.
  protected async add(mode?: DiagramMode): Promise<void> {
    const type = mode === undefined ? '' : ` : ${DIAGRAM_MODES[mode].label.toLowerCase()}`;
    const name = await this.dialog.prompt({
      title: this.texts().add + type,
      label: 'Nom',
      initialValue: '',
    });
    if (!name?.trim()) {
      return;
    }
    this.diagramService.create(this.projectId(), name.trim(), mode).subscribe({
      next: (created) => {
        this.all.update((diagrams) => [...diagrams, created]);
        this.open(created);
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  protected open(diagram: ProjectDiagram): void {
    this.errors.set([]);
    this.unsaved = null;
    this.revision = diagram.revision;
    this.saveState.set('idle');
    this.edited.set(diagram);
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
    const edited = this.edited();
    if (this.unsaved || JSON.stringify(diagram) !== JSON.stringify(edited?.diagram)) {
      this.unsaved = diagram;
    }
    clearTimeout(this.timer);
    this.edited.set(null);
    if (edited) {
      this.flush(edited.id);
    }
  }

  protected async rename(diagram: ProjectDiagram): Promise<void> {
    const name = await this.dialog.prompt({
      title: `Renommer le ${this.texts().one}`,
      label: 'Nom',
      initialValue: diagram.name,
    });
    if (!name?.trim() || name.trim() === diagram.name) {
      return;
    }
    this.diagramService.rename(diagram.id, name.trim()).subscribe({
      next: () => this.load(this.projectId()),
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  protected async remove(diagram: ProjectDiagram): Promise<void> {
    const confirmed = await this.dialog.confirmDeletion(
      `Supprimer le ${this.texts().one}`,
      `Le ${this.texts().one} « ${diagram.name} » sera supprimé définitivement.`,
    );
    if (!confirmed) {
      return;
    }
    this.diagramService.remove(diagram.id).subscribe({
      next: () => this.load(this.projectId()),
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  // Envoie le dernier dessin en attente. Un enregistrement à la fois : ce qui arrive
  // pendant un envoi part à sa suite, avec la révision qu'il a rendue.
  private flush(id = this.edited()?.id): void {
    const diagram = this.unsaved;
    if (id === undefined || !diagram || this.saveState() === 'saving') {
      return;
    }
    this.unsaved = null;
    this.saveState.set('saving');
    this.diagramService.save(id, diagram, this.revision).subscribe({
      next: (saved) => {
        this.revision = saved.revision;
        this.saveState.set('saved');
        this.all.update((diagrams) =>
          diagrams.map((entry) => (entry.id === saved.id ? saved : entry)),
        );
        this.flush(id);
      },
      error: (error: ApiError) => {
        // Le dessin refusé reste à enregistrer : une modification suivante le renverra.
        this.unsaved ??= diagram;
        this.saveState.set('failed');
        this.errors.set(error.messages);
      },
    });
  }

  // Type d'un diagramme UML, écrit sur sa carte.
  protected typeOf(diagram: ProjectDiagram): string {
    return DIAGRAM_MODES[diagram.diagram.mode].label;
  }

  private load(projectId: number): void {
    this.diagramService.list(projectId).subscribe({
      next: (diagrams) => this.all.set(diagrams),
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }
}
