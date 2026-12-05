import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiError } from '../../core/http/api-error';
import { Icon } from '../../core/ui/icon';
import { StepState, updateSteps } from './update-steps';
import { isNewer, UpdateOverview, UpdateService } from './update.service';

// Délai entre deux lectures de l'état tant qu'une demande est en cours.
export const POLL_DELAY_MS = 3000;

const FAILURES: Record<string, string> = {
  check: 'La vérification a échoué : le serveur n’a pas pu lire les versions publiées.',
  refused: 'Le serveur a refusé cette mise à jour.',
  backup: 'La sauvegarde a échoué : la mise à jour n’a pas été lancée.',
  deploy:
    'La mise à jour a échoué pendant l’installation. Rien n’est réparé automatiquement : voir la procédure de déploiement.',
};

// Avancement d'une étape, dit aux lecteurs d'écran à la place de sa coche.
const STATE_LABELS: Record<StepState, string> = {
  done: '(terminée)',
  running: '(en cours)',
  failed: '(échec)',
  todo: '(à venir)',
};

// Mise à jour de l'application : version en service, vérification, installation.
@Component({
  selector: 'app-update-panel',
  imports: [DatePipe, Icon, ReactiveFormsModule],
  templateUrl: './update-panel.html',
  styleUrl: './update-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdatePanel {
  private readonly updates = inject(UpdateService);

  protected readonly form = inject(NonNullableFormBuilder).group({
    password: ['', Validators.required],
  });
  protected readonly stateLabels = STATE_LABELS;
  protected readonly overview = signal<UpdateOverview | null>(null);
  protected readonly isSubmitting = signal(false);
  protected readonly errors = signal<string[]>([]);
  // Vrai quand l'état n'a pas pu être relu pendant une demande : l'application redémarre.
  protected readonly isUnreachable = signal(false);

  protected readonly status = computed(() => this.overview()?.status ?? null);
  // Une demande attend le serveur, ou une mise à jour tourne.
  protected readonly isBusy = computed(() => {
    const overview = this.overview();
    return !!overview && (overview.pending !== null || overview.status?.state === 'running');
  });
  protected readonly progress = computed(() => this.progressOf(this.overview()));
  // Étapes de la mise à jour en cours, réussie ou interrompue ; null hors mise à jour.
  protected readonly steps = computed(() => updateSteps(this.overview()));
  // Version à proposer : la dernière publiée, si elle est plus récente que celle en service.
  protected readonly newVersion = computed(() => {
    const status = this.status();
    return status?.current && status.latest && isNewer(status.latest, status.current)
      ? status.latest
      : null;
  });
  protected readonly failure = computed(() => {
    const status = this.status();
    return status?.state === 'failed' ? FAILURES[status.step] : null;
  });

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    this.load();
  }

  protected check(): void {
    this.send(this.updates.check());
  }

  protected update(version: string): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.send(this.updates.update(this.form.getRawValue().password, version));
    this.form.reset();
  }

  private send(request: ReturnType<UpdateService['check']>): void {
    if (this.isSubmitting()) {
      return;
    }
    this.isSubmitting.set(true);
    this.errors.set([]);
    request.subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.load();
      },
      error: (error: ApiError) => {
        this.isSubmitting.set(false);
        this.errors.set(error.messages);
      },
    });
  }

  // Relit l'état, puis de nouveau un peu plus tard tant qu'une demande est en cours.
  // Pendant l'installation l'application redémarre : un échec de lecture est attendu.
  private load(): void {
    clearTimeout(this.timer);
    this.updates.overview().subscribe({
      next: (overview) => {
        this.overview.set(overview);
        this.isUnreachable.set(false);
        this.pollWhileBusy();
      },
      error: (error: ApiError) => {
        if (this.isBusy()) {
          this.isUnreachable.set(true);
          this.pollWhileBusy();
        } else {
          this.errors.set(error.messages);
        }
      },
    });
  }

  private pollWhileBusy(): void {
    if (this.isBusy()) {
      this.timer = setTimeout(() => this.load(), POLL_DELAY_MS);
    }
  }

  // Une vérification n'a qu'une étape : une phrase suffit. Une mise à jour montre les siennes.
  private progressOf(overview: UpdateOverview | null): string | null {
    return overview?.pending === 'check' ? 'Vérification en cours…' : null;
  }
}
