import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Dropdown, DropdownOption } from '../../core/ui/dropdown';
import {
  DATA_TYPE_LABELS,
  DATA_TYPES,
  DataItem,
  DataItemInput,
  DataType,
  takesLength,
} from './data-model';

const TYPE_OPTIONS: DropdownOption[] = DATA_TYPES.map((type) => ({
  value: type,
  label: DATA_TYPE_LABELS[type],
}));

// Texte saisi, ou rien quand le champ est vide.
function optional(text: string): string | undefined {
  return text.trim() === '' ? undefined : text.trim();
}

// Formulaire d'une donnée du dictionnaire. Il rend ce qui a été saisi ; la page enregistre.
@Component({
  selector: 'app-data-item-form',
  imports: [Dropdown, ReactiveFormsModule],
  templateUrl: './data-item-form.html',
  styles: `
    .check {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      font-size: 0.8125rem;
      margin: 0.125rem 0 0.375rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DataItemForm implements OnInit {
  readonly item = input<DataItem | null>(null);
  readonly errors = input<string[]>([]);
  readonly isSaving = input(false);

  readonly saved = output<DataItemInput>();
  readonly cancelled = output();

  private readonly formBuilder = inject(NonNullableFormBuilder);

  protected readonly typeOptions = TYPE_OPTIONS;
  protected readonly form = this.formBuilder.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    type: ['text' as DataType],
    length: [null as number | null, [Validators.min(1), Validators.max(65535)]],
    scale: [null as number | null, [Validators.min(0), Validators.max(30)]],
    required: [false],
    description: ['', Validators.maxLength(1000)],
    rule: ['', Validators.maxLength(1000)],
    computed: [false],
    formula: ['', Validators.maxLength(1000)],
    note: ['', Validators.maxLength(1000)],
  });

  private readonly type = toSignal(this.form.controls.type.valueChanges, {
    initialValue: this.form.controls.type.value,
  });
  // La longueur ne se saisit que pour un texte ou un décimal ; les chiffres après la
  // virgule, que pour un décimal.
  protected readonly hasLength = computed(() => takesLength(this.type()));
  protected readonly hasScale = computed(() => this.type() === 'decimal');
  protected readonly isComputed = toSignal(this.form.controls.computed.valueChanges, {
    initialValue: false,
  });

  ngOnInit(): void {
    const item = this.item();
    if (item) {
      this.form.setValue({
        name: item.name,
        // Une donnée à qualifier s'ouvre sur le type le plus courant.
        type: item.type ?? 'text',
        length: item.length ?? null,
        scale: item.scale ?? null,
        required: item.required === true,
        description: item.description ?? '',
        rule: item.rule ?? '',
        computed: item.computed === true,
        formula: item.formula ?? '',
        note: item.note ?? '',
      });
    }
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    this.saved.emit({
      name: value.name.trim(),
      type: value.type,
      // Une longueur laissée d'un autre type n'est pas gardée.
      length: this.hasLength() ? (value.length ?? undefined) : undefined,
      scale: this.hasScale() ? (value.scale ?? undefined) : undefined,
      required: value.required || undefined,
      description: optional(value.description),
      rule: optional(value.rule),
      computed: value.computed || undefined,
      formula: value.computed ? optional(value.formula) : undefined,
      note: optional(value.note),
    });
  }

  protected isInvalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.touched && control.invalid;
  }
}
