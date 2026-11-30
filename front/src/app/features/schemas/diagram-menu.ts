import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { Icon, IconName } from '../../core/ui/icon';
import { shortcut } from '../../core/ui/platform';
import { focusMenuItem, menuItems } from '../cours/editor/menu-keys';
import { DiagramAction, isAvailable, SelectionState } from './diagram-actions';

interface MenuEntry {
  action: DiagramAction;
  label: string;
  icon: IconName;
  keys?: string;
  danger?: true;
}

const EDIT: MenuEntry[] = [
  { action: 'cut', label: 'Couper', icon: 'cut', keys: shortcut('X') },
  { action: 'copy', label: 'Copier', icon: 'copy', keys: shortcut('C') },
  { action: 'paste', label: 'Coller', icon: 'paste', keys: shortcut('V') },
  { action: 'duplicate', label: 'Dupliquer', icon: 'duplicate', keys: shortcut('D') },
];

const ARRANGE: MenuEntry[] = [
  { action: 'group', label: 'Grouper', icon: 'group', keys: shortcut('G') },
  { action: 'ungroup', label: 'Dégrouper', icon: 'ungroup', keys: shortcut('⇧G') },
  { action: 'front', label: 'Mettre au premier plan', icon: 'arrow-up' },
  { action: 'back', label: 'Mettre à l’arrière-plan', icon: 'arrow-down' },
];

// Alignement et répartition : une rangée de boutons, l'icône suffit à les distinguer.
const ALIGN: MenuEntry[] = [
  { action: 'align-left', label: 'Aligner à gauche', icon: 'align-left' },
  { action: 'align-center', label: 'Centrer horizontalement', icon: 'align-center' },
  { action: 'align-right', label: 'Aligner à droite', icon: 'align-right' },
  { action: 'align-top', label: 'Aligner en haut', icon: 'valign-top' },
  { action: 'align-middle', label: 'Centrer verticalement', icon: 'valign-middle' },
  { action: 'align-bottom', label: 'Aligner en bas', icon: 'valign-bottom' },
  { action: 'distribute-horizontal', label: 'Répartir horizontalement', icon: 'distribute-h' },
  { action: 'distribute-vertical', label: 'Répartir verticalement', icon: 'distribute-v' },
];

const REMOVE: MenuEntry = {
  action: 'delete',
  label: 'Supprimer',
  icon: 'trash',
  keys: 'Suppr',
  danger: true,
};

// Menu de l'éditeur de schémas, ouvert par un clic droit ou par le bouton de l'en-tête : il
// agit sur la sélection.
@Component({
  selector: 'app-diagram-menu',
  imports: [Icon],
  templateUrl: './diagram-menu.html',
  styleUrl: './diagram-menu.css',
  host: {
    role: 'menu',
    'aria-label': 'Actions sur la sélection',
    '(keydown.escape)': 'close($event)',
    '(keydown.arrowdown)': 'focusNext($event, 1)',
    '(keydown.arrowup)': 'focusNext($event, -1)',
    '(document:mousedown)': 'closeIfOutside($event)',
    '(contextmenu)': '$event.preventDefault()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagramMenu {
  readonly selection = input.required<SelectionState>();

  readonly picked = output<DiagramAction>();
  readonly closed = output();

  protected readonly edit = EDIT;
  protected readonly arrange = ARRANGE;
  protected readonly align = ALIGN;
  protected readonly remove = REMOVE;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => menuItems(this.host.nativeElement)[0]?.focus());
  }

  protected canRun(action: DiagramAction): boolean {
    return isAvailable(action, this.selection());
  }

  // Échap ferme le menu, pas la fenêtre de l'éditeur.
  protected close(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.closed.emit();
  }

  protected focusNext(event: Event, step: -1 | 1): void {
    event.preventDefault();
    focusMenuItem(this.host.nativeElement, step);
  }

  protected closeIfOutside(event: Event): void {
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.closed.emit();
    }
  }
}
