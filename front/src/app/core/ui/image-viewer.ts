import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { BackdropClick } from './backdrop-click';
import { ImageViewerService } from './image-viewer.service';

// Fenêtre qui montre une image en grand, sans rien autour ; elle se ferme par un clic sur
// l'image, par Échap ou par un clic en dehors.
@Component({
  selector: 'app-image-viewer',
  imports: [BackdropClick],
  template: `
    <dialog
      #dialog
      class="modal"
      [attr.aria-label]="viewer.image()?.caption || viewer.image()?.alt || 'Image'"
      appBackdropClick
      (backdropClick)="viewer.close()"
      (close)="viewer.close()"
    >
      @if (viewer.image(); as image) {
        <button type="button" class="image" title="Fermer" (click)="viewer.close()">
          @if (image.drawing) {
            <span #drawing class="drawing" role="img" [attr.aria-label]="image.alt"></span>
          } @else {
            <img [src]="image.src" [alt]="image.alt" />
          }
        </button>
        @if (image.actions; as actions) {
          <div class="actions">
            @for (action of actions; track action.label) {
              <button type="button" class="button" [title]="action.title" (click)="action.run()">
                {{ action.label }}
              </button>
            }
          </div>
        }
      }
    </dialog>
  `,
  styleUrl: './image-viewer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImageViewer {
  protected readonly viewer = inject(ImageViewerService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly drawing = viewChild<ElementRef<HTMLElement>>('drawing');

  constructor() {
    afterRenderEffect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.viewer.image() === null) {
        dialog.close();
      } else if (!dialog.open) {
        dialog.showModal();
      }
    });
    // Le dessin d'un schéma est un élément déjà construit : il est posé tel quel.
    afterRenderEffect(() => {
      const drawing = this.viewer.image()?.drawing;
      if (drawing) {
        this.drawing()?.nativeElement.replaceChildren(drawing);
      }
    });
  }
}
