import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../core/ui/icon';
import { AssessmentSummary } from './assessment.service';
import { durationLabel } from './exam-clock';
import { gradeLabel, pointsLabel } from './points-label';

function countLabel({ quizCount, exerciseCount }: AssessmentSummary): string {
  const counts = [
    ...(quizCount > 0 ? [`${quizCount} QCM`] : []),
    ...(exerciseCount > 0
      ? [`${exerciseCount} ${exerciseCount > 1 ? 'exercices' : 'exercice'}`]
      : []),
  ];
  return counts.join(' · ');
}

// Où en est un test : sa dernière note reste en vue quand on le refait. Vide s'il n'a pas été
// commencé.
function statusLabel({ isStarted, lastPaper }: AssessmentSummary): string {
  const states = [
    ...(isStarted ? ['En cours'] : []),
    ...(lastPaper ? [lastPaper.grade === null ? 'À corriger' : gradeLabel(lastPaper.grade)] : []),
  ];
  return states.join(' · ');
}

// Tests d'une UE, dans leur onglet : les plus récents d'abord.
@Component({
  selector: 'app-assessment-list',
  imports: [DatePipe, Icon, RouterLink],
  templateUrl: './assessment-list.html',
  styleUrl: './assessment-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssessmentList {
  readonly ueCode = input.required<string>();
  readonly assessments = input.required<AssessmentSummary[]>();
  // Émis quand on demande la suppression d'un test ; la page la confirme et la fait.
  readonly removed = output<AssessmentSummary>();

  protected readonly countLabel = countLabel;
  protected readonly durationLabel = durationLabel;
  protected readonly pointsLabel = pointsLabel;
  protected readonly statusLabel = statusLabel;
}
