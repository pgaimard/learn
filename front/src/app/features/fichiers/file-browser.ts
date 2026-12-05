import { CdkDrag } from '@angular/cdk/drag-drop';
import { DatePipe, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, concatMap, from, map, Observable, of, switchMap, toArray } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { Modal } from '../../core/ui/modal';
import { FileOwner, FileService, Folder, MAX_FILE_SIZE, StoredFile } from './file.service';
import { FolderPicker } from './folder-picker';
import { childrenOf, isInside, pathTo, visibleFolders } from './folder-tree';
import { formatSize } from './format-size';
import { NameForm } from './name-form';

// Formulaire ouvert : création d'un dossier ici, ou renommage du dossier ou du fichier désigné.
type Editing =
  | { kind: 'new-folder' }
  | { kind: 'rename-folder'; id: number }
  | { kind: 'rename-file'; id: number }
  | null;

// Fichier ou dossier en cours de glissement.
type Dragged =
  | { kind: 'file'; id: number; name: string; parentId: number | null }
  | { kind: 'folder'; id: number; name: string; parentId: number | null };

// Compte rendu d'un envoi ou d'un déplacement.
interface UploadReport {
  name: string;
  succeeded: boolean;
  message: string;
}

// Fichiers et dossiers d'une UE, d'un cours ou d'un projet : parcours, gestion des dossiers,
// envoi et téléchargement. Les fichiers d'un cours sont ceux de son dossier, qui appartient
// à l'UE mais ne se montre que dans le cours.
@Component({
  selector: 'app-file-browser',
  imports: [CdkDrag, DatePipe, FolderPicker, Icon, Modal, NameForm, RouterLink],
  templateUrl: './file-browser.html',
  styleUrl: './file-browser.css',
  host: {
    '[class.is-dragging]': 'isDragging()',
    // Dans un projet, dossiers et fichiers s'affichent en cartes, comme ses autres rubriques.
    '[class.as-cards]': 'projectId() !== undefined',
    '(dragover)': 'allowDrop($event)',
    '(dragleave)': 'isDragging.set(false)',
    '(drop)': 'receiveDrop($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileBrowser {
  // Propriétaire des fichiers : une UE, ou un projet quand projectId est donné.
  readonly ueCode = input<string>();
  readonly projectId = input<number>();
  // Avec ueCode : n'affiche que les fichiers de ce cours, dont le dossier fait la racine.
  readonly courseId = input<number>();
  // Dossier affiché ; null pour la racine.
  readonly folderId = input<number | null>(null);

  private readonly fileService = inject(FileService);
  private readonly dialog = inject(DialogService);
  private readonly document = inject(DOCUMENT);

  // Tous les dossiers du propriétaire, tels que l'API les rend.
  private readonly allFolders = signal<Folder[]>([]);
  // Dossier du cours affiché : la racine de l'explorateur dans un cours, null ailleurs.
  private readonly base = computed(
    () =>
      this.allFolders().find(
        (folder) => folder.courseId !== null && folder.courseId === this.courseId(),
      )?.id ?? null,
  );
  // Dossiers montrés, où la racine vaut toujours null.
  protected readonly folders = computed(() => visibleFolders(this.allFolders(), this.courseId()));
  // Destinations de « Déplacer vers… » : toute l'UE sous ses vrais numéros, ses dossiers
  // d'abord, puis ceux de ses cours.
  protected readonly destinations = computed(() => {
    const folders = this.allFolders();
    return [
      ...folders.filter((folder) => folder.courseId === null),
      ...folders
        .filter((folder) => folder.courseId !== null)
        .map((folder) => ({ ...folder, name: `Cours : ${folder.name}` })),
    ];
  });
  protected readonly files = signal<StoredFile[]>([]);
  protected readonly isLoading = signal(true);
  protected readonly errors = signal<string[]>([]);
  protected readonly editing = signal<Editing>(null);
  protected readonly formErrors = signal<string[]>([]);
  protected readonly isSaving = signal(false);
  protected readonly isUploading = signal(false);
  protected readonly isDragging = signal(false);
  protected readonly reports = signal<UploadReport[]>([]);
  // Fichier dont on choisit la destination dans la boîte « Déplacer vers… ».
  protected readonly moving = signal<StoredFile | null>(null);
  // Glisser-déposer d'un fichier ou d'un dossier dans un dossier : l'élément glissé, et
  // la destination survolée (null pour la racine, undefined s'il n'y en a pas).
  protected readonly dragged = signal<Dragged | null>(null);
  protected readonly dropTarget = signal<number | null | undefined>(undefined);

  private readonly owner = computed<FileOwner>(() => {
    const projectId = this.projectId();
    return projectId === undefined ? { ueCode: this.ueCode() ?? '' } : { projectId };
  });
  // Nom de la racine : le code de l'UE, les fichiers du cours, ou la rubrique du projet.
  protected readonly rootName = computed(() =>
    this.courseId() === undefined ? (this.ueCode() ?? 'Pièces jointes') : 'Fichiers du cours',
  );
  // Nom de la racine du propriétaire dans « Déplacer vers… ».
  protected readonly ownerRootName = computed(() => {
    const code = this.ueCode();
    return code === undefined ? this.rootName() : `Fichiers de l’UE ${code}`;
  });
  // Cours sans dossier de fichiers : il n'y a rien à montrer ni où déposer.
  protected readonly isMissing = computed(
    () => this.courseId() !== undefined && this.base() === null && !this.isLoading(),
  );

  protected readonly path = computed(() => pathTo(this.folders(), this.folderId()));
  protected readonly subfolders = computed(() => childrenOf(this.folders(), this.folderId()));
  protected readonly isEmpty = computed(
    () => this.subfolders().length === 0 && this.files().length === 0,
  );

  protected readonly formatSize = formatSize;
  // Titre de la fenêtre selon le formulaire ouvert.
  protected readonly headings = {
    'new-folder': 'Nouveau dossier',
    'rename-folder': 'Renommer le dossier',
    'rename-file': 'Renommer le fichier',
  } as const;
  protected readonly renamedFolder = computed(() => {
    const editing = this.editing();
    return editing?.kind === 'rename-folder'
      ? this.folders().find((folder) => folder.id === editing.id)
      : undefined;
  });
  protected readonly renamedFile = computed(() => {
    const editing = this.editing();
    return editing?.kind === 'rename-file'
      ? this.files().find((file) => file.id === editing.id)
      : undefined;
  });
  // Nom du dossier affiché, celui de la racine à défaut.
  protected readonly currentName = computed(() => this.path()?.at(-1)?.name ?? this.rootName());

  constructor() {
    effect(() => {
      this.owner();
      this.courseId();
      this.folderId();
      this.editing.set(null);
      this.reports.set([]);
      this.moving.set(null);
      this.load();
    });
  }

  protected queryFor(folderId: number | null): Record<string, string | number> {
    // Les pages d'une UE et d'un cours rangent leurs fichiers sous un onglet ; celle d'un
    // projet n'en a pas.
    const tab: Record<string, string | number> =
      this.courseId() !== undefined
        ? { vue: 'fichiers' }
        : this.projectId() === undefined
          ? { onglet: 'fichiers' }
          : {};
    return folderId === null ? tab : { ...tab, dossier: folderId };
  }

  protected downloadUrl(file: StoredFile): string {
    return this.fileService.downloadUrl(file.id);
  }

  protected open(editing: Editing): void {
    this.formErrors.set([]);
    this.editing.set(editing);
  }

  protected renameFile(file: StoredFile, name: string): void {
    this.save(this.fileService.updateFile(file.id, { name }));
  }

  protected moveTo(folderId: number | null): void {
    const file = this.moving();
    if (!file) {
      return;
    }
    this.moving.set(null);
    this.move({ kind: 'file', id: file.id, name: file.name, parentId: file.folderId }, folderId);
  }

  // Numéro que l'API donne au dossier : la racine d'un cours est le dossier du cours.
  private toApi(folderId: number | null): number | null {
    return folderId ?? this.base();
  }

  protected startDrag(entry: Dragged): void {
    // Un fichier posé à la racine d'un cours est, pour l'explorateur, à la racine.
    this.dragged.set(entry.parentId === this.base() ? { ...entry, parentId: null } : entry);
  }

  // Un dossier accepte l'élément glissé s'il ne s'y trouve pas déjà, et s'il n'est ni
  // ce dossier lui-même ni l'un de ses sous-dossiers.
  protected canDropOn(folderId: number | null): boolean {
    const entry = this.dragged();
    if (!entry || entry.parentId === folderId) {
      return false;
    }
    return (
      entry.kind === 'file' || folderId === null || !isInside(this.folders(), folderId, entry.id)
    );
  }

  // Pendant le glisser : le dossier (ou le niveau du chemin) sous la souris se signale
  // s'il accepte l'élément.
  protected aimAt(pointer: { x: number; y: number }): void {
    const folderId = dropFolderAt(this.document, pointer);
    this.dropTarget.set(folderId !== undefined && this.canDropOn(folderId) ? folderId : undefined);
  }

  // Fin du glisser : l'élément retourne à sa place, puis est déplacé s'il a été lâché
  // sur un dossier qui l'accepte.
  protected release(source: { reset(): void }): void {
    const entry = this.dragged();
    const folderId = this.dropTarget();
    this.dragged.set(null);
    this.dropTarget.set(undefined);
    source.reset();
    if (entry && folderId !== undefined) {
      this.move(entry, this.toApi(folderId));
    }
  }

  // folderId : numéro du dossier pour l'API ; null pour la racine de l'UE ou du projet.
  private move(entry: Dragged, folderId: number | null): void {
    const request: Observable<{ name: string }> =
      entry.kind === 'file'
        ? this.fileService.updateFile(entry.id, { folderId })
        : this.fileService.moveFolder(entry.id, folderId);
    request.subscribe({
      next: (moved) => {
        const destination =
          folderId === this.base()
            ? this.rootName()
            : (this.destinations().find((folder) => folder.id === folderId)?.name ??
              this.ownerRootName());
        const renamed = moved.name === entry.name ? '' : `, sous le nom « ${moved.name} »`;
        this.reports.set([
          {
            name: entry.name,
            succeeded: true,
            message: `Déplacé vers « ${destination} »${renamed}.`,
          },
        ]);
        this.errors.set([]);
        this.load();
      },
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  protected async removeFile(file: StoredFile): Promise<void> {
    const confirmed = await this.dialog.confirmDeletion(
      'Supprimer le fichier',
      `« ${file.name} » sera supprimé définitivement.`,
    );
    if (!confirmed) {
      return;
    }
    this.fileService.removeFile(file.id).subscribe({
      next: () => this.load(),
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  protected createFolder(name: string): void {
    this.save(this.fileService.createFolder(this.owner(), name, this.toApi(this.folderId())));
  }

  protected renameFolder(folder: Folder, name: string): void {
    this.save(this.fileService.renameFolder(folder.id, name));
  }

  protected async removeFolder(folder: Folder): Promise<void> {
    const confirmed = await this.dialog.confirmDeletion(
      'Supprimer le dossier',
      `Le dossier « ${folder.name} » sera supprimé. Il doit être vide.`,
    );
    if (!confirmed) {
      return;
    }
    this.fileService.removeFolder(folder.id).subscribe({
      next: () => this.load(),
      error: (error: ApiError) => this.errors.set(error.messages),
    });
  }

  protected pickFiles(event: Event): void {
    const field = event.target as HTMLInputElement;
    this.upload(Array.from(field.files ?? []));
    // Vidé pour que choisir à nouveau les mêmes fichiers relance un envoi.
    field.value = '';
  }

  protected allowDrop(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      this.isDragging.set(true);
    }
  }

  protected receiveDrop(event: DragEvent): void {
    this.isDragging.set(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length > 0) {
      event.preventDefault();
      this.upload(files);
    }
  }

  // Envoie les fichiers un par un : chacun a son propre compte rendu.
  private upload(files: File[]): void {
    if (files.length === 0 || this.isUploading()) {
      return;
    }
    this.isUploading.set(true);
    this.reports.set([]);
    from(files)
      .pipe(
        concatMap((file) => this.send(file)),
        toArray(),
      )
      .subscribe((reports) => {
        this.reports.set(reports);
        this.isUploading.set(false);
        this.load();
      });
  }

  private send(file: File) {
    if (file.size > MAX_FILE_SIZE) {
      return of(failure(file.name, 'Le fichier dépasse la taille maximale de 50 Mo.'));
    }
    return this.fileService.upload(this.owner(), this.toApi(this.folderId()), file).pipe(
      map((stored): UploadReport => ({
        name: file.name,
        succeeded: true,
        message: stored.name === file.name ? 'Envoyé.' : `Enregistré sous « ${stored.name} ».`,
      })),
      catchError((error: ApiError) => of(failure(file.name, error.messages.join(' ')))),
    );
  }

  // Enregistre le formulaire de nom ouvert, puis le ferme et recharge la liste.
  private save(request: Observable<unknown>): void {
    if (this.isSaving()) {
      return;
    }
    this.isSaving.set(true);
    request.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.editing.set(null);
        this.load();
      },
      error: (error: ApiError) => {
        this.isSaving.set(false);
        this.formErrors.set(error.messages);
      },
    });
  }

  private load(): void {
    // Les dossiers d'abord : dans un cours, ils disent quel dossier en est la racine.
    this.fileService
      .listFolders(this.owner())
      .pipe(
        switchMap((folders) => {
          this.allFolders.set(folders);
          // Un cours sans dossier n'a pas de fichiers : ceux de l'UE ne sont pas les siens.
          const files =
            this.courseId() !== undefined && this.base() === null
              ? of([])
              : this.fileService.listFiles(this.owner(), this.toApi(this.folderId()));
          return files;
        }),
      )
      .subscribe({
        next: (files) => {
          this.files.set(files);
          this.errors.set([]);
          this.isLoading.set(false);
        },
        error: (error: ApiError) => {
          this.files.set([]);
          this.errors.set(error.messages);
          this.isLoading.set(false);
        },
      });
  }
}

function failure(name: string, message: string): UploadReport {
  return { name, succeeded: false, message };
}

// Dossier désigné par l'élément de la page situé sous la souris : son numéro, null pour la
// racine de l'UE, undefined quand la souris n'est sur aucun dossier.
function dropFolderAt(
  document: Document,
  { x, y }: { x: number; y: number },
): number | null | undefined {
  const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-folder]')
    ?.dataset['dropFolder'];
  if (target === undefined) {
    return undefined;
  }
  return target === 'root' ? null : Number(target);
}
