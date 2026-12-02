import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import { Diagram } from './diagram';

// Vignette d'un schéma : son dessin en lecture, réduit à la place disponible. La
// bibliothèque de dessin n'est chargée qu'à l'affichage.
@Component({
  selector: 'app-diagram-preview',
  template: '',
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    /* Le dessin est créé hors du gabarit : la règle doit l'atteindre quand même. */
    :host ::ng-deep svg {
      max-width: 100%;
      max-height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagramPreview {
  readonly diagram = input.required<Diagram>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    effect(() => void this.draw(this.diagram()));
  }

  private async draw(diagram: Diagram): Promise<void> {
    if (diagram.nodes.length === 0) {
      this.host.replaceChildren();
      return;
    }
    const { renderDiagram } = await import('./diagram-renderer');
    // Le schéma a pu changer pendant le chargement : seul le dernier est dessiné.
    if (diagram === this.diagram()) {
      this.host.replaceChildren(renderDiagram(diagram));
    }
  }
}
