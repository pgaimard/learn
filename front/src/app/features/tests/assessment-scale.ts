import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AssessmentPart, PaperPart } from './assessment.service';
import { pointsLabel, scoreLabel } from './points-label';

// Barème d'un test : les points de chaque partie et, pour une copie rendue, ceux obtenus.
@Component({
  selector: 'app-assessment-scale',
  templateUrl: './assessment-scale.html',
  styleUrl: './assessment-scale.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssessmentScale {
  readonly parts = input.required<AssessmentPart[] | PaperPart[]>();
  // Vrai pour une copie rendue : les points obtenus s'affichent.
  readonly scored = input(false);

  protected readonly totalLabel = computed(() =>
    pointsLabel(this.parts().reduce((total, part) => total + part.points, 0)),
  );

  protected partLabel(part: AssessmentPart | PaperPart): string {
    if (!this.scored()) {
      return pointsLabel(part.points);
    }
    const score = 'score' in part ? part.score : null;
    return score === null
      ? `à corriger, sur ${pointsLabel(part.points)}`
      : scoreLabel(score, part.points);
  }
}
