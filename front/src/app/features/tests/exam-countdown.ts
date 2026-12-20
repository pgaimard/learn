import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { countdownLabel, END_MARGIN_MS } from './exam-clock';

const TICK_MS = 500;
// En dessous, le temps qui reste se signale.
const LOW_MS = 10 * 60_000;

// Compte à rebours d'un examen. Il suit l'heure, pas le nombre de ses battements : un onglet
// en arrière-plan ou un ordinateur en veille ne le retarde pas.
@Component({
  selector: 'app-exam-countdown',
  template: `<span
    class="countdown"
    [class.is-low]="isLow()"
    role="timer"
    aria-label="Temps restant"
  >
    {{ label() }}
  </span>`,
  styleUrl: './exam-countdown.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExamCountdown {
  // Heure de l'échéance, en millisecondes, à l'horloge de ce navigateur.
  readonly endsAt = input.required<number>();
  // Émis une fois, juste avant l'échéance.
  readonly timeUp = output();

  private readonly now = signal(Date.now());
  private readonly remaining = computed(() => this.endsAt() - this.now());
  private hasEnded = false;

  protected readonly label = computed(() => countdownLabel(this.remaining()));
  protected readonly isLow = computed(() => this.remaining() <= LOW_MS);

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect(() => {
      if (this.remaining() <= END_MARGIN_MS && !this.hasEnded) {
        this.hasEnded = true;
        this.timeUp.emit();
      }
    });
  }
}
