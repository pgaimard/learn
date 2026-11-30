import { ChangeDetectionStrategy, Component, inject, input, OnInit, output } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Project, ProjectInput } from './project.service';

@Component({
  selector: 'app-project-form',
  imports: [ReactiveFormsModule],
  templateUrl: './project-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectForm implements OnInit {
  readonly project = input<Project | null>(null);
  readonly errors = input<string[]>([]);
  readonly isSaving = input(false);

  readonly saved = output<ProjectInput>();
  readonly cancelled = output();

  private readonly formBuilder = inject(NonNullableFormBuilder);

  protected readonly form = this.formBuilder.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)]],
    description: ['', Validators.maxLength(2000)],
  });

  ngOnInit(): void {
    const project = this.project();
    if (project) {
      this.form.setValue({ name: project.name, description: project.description });
    }
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, description } = this.form.getRawValue();
    this.saved.emit({ name: name.trim(), description: description.trim() });
  }

  protected isInvalid(name: 'name' | 'description'): boolean {
    const control = this.form.controls[name];
    return control.touched && control.invalid;
  }
}
