import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SuggestInput } from './suggest-input';

@Component({
  imports: [SuggestInput],
  template: `
    <app-suggest-input
      label="Type"
      [suggestions]="suggestions"
      [value]="value"
      (change)="record($event)"
    />
  `,
})
class Host {
  readonly suggestions = ['String', 'Integer', 'Date', 'Décimal'];
  value = '';
  readonly changes: string[] = [];

  record(event: Event): void {
    this.changes.push((event.target as HTMLInputElement).value);
  }
}

describe('SuggestInput', () => {
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  function field(): HTMLInputElement {
    return host.querySelector('input') as HTMLInputElement;
  }

  function options(): string[] {
    return Array.from(host.querySelectorAll<HTMLElement>('.option')).map((option) =>
      option.textContent.trim(),
    );
  }

  function focus(): void {
    field().dispatchEvent(new Event('focus'));
    fixture.detectChanges();
  }

  function type(text: string): void {
    field().value = text;
    field().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function press(key: string): void {
    field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    fixture.detectChanges();
  }

  it('propose tout à l’ouverture, puis filtre à la frappe sans tenir compte des accents', () => {
    expect(options()).toEqual([]);

    focus();
    expect(options()).toEqual(['String', 'Integer', 'Date', 'Décimal']);

    type('de');
    expect(options()).toEqual(['Décimal']);

    type('zzz');
    expect(host.querySelector('.panel')).toBeNull();
  });

  it('annonce la proposition cliquée et referme la liste', () => {
    focus();
    host.querySelectorAll<HTMLElement>('.option')[2].click();
    fixture.detectChanges();

    expect(field().value).toBe('Date');
    expect(fixture.componentInstance.changes).toEqual(['Date']);
    expect(options()).toEqual([]);
  });

  it('choisit au clavier la proposition désignée par les flèches', () => {
    focus();
    type('in');
    press('ArrowDown');
    press('ArrowDown');
    press('Enter');

    expect(fixture.componentInstance.changes).toEqual(['Integer']);
  });

  it('laisse la saisie libre : Entrée sans proposition désignée ne choisit rien', () => {
    focus();
    type('Article');
    press('Enter');
    field().dispatchEvent(new Event('change', { bubbles: true }));

    expect(field().value).toBe('Article');
    expect(fixture.componentInstance.changes).toEqual(['Article']);
  });

  it('se ferme à Échap sans rien changer', () => {
    focus();
    press('ArrowDown');
    press('Escape');

    expect(options()).toEqual([]);
    expect(fixture.componentInstance.changes).toEqual([]);
  });
});
