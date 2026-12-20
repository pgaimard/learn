import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ContentNode } from '../cours/content/content-node';
import { CourseContent } from '../cours/content/course-content';

// Texte de Claude dans un encadré : le commentaire d'une copie, ou le bilan d'une UE.
@Component({
  selector: 'app-claude-note',
  imports: [CourseContent, DatePipe],
  templateUrl: './claude-note.html',
  styleUrl: './claude-note.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClaudeNote {
  readonly label = input.required<string>();
  readonly content = input.required<ContentNode>();
  // Date du texte ; absente, elle ne s'affiche pas.
  readonly date = input<string>();
}
