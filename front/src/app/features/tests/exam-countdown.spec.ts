import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ExamCountdown } from './exam-countdown';

describe('ExamCountdown', () => {
  let fixture: ComponentFixture<ExamCountdown>;
  let ended: number;

  function text(): string | undefined {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent.trim();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(ExamCountdown);
    fixture.componentRef.setInput('endsAt', Date.now() + 7_200_000);
    ended = 0;
    fixture.componentInstance.timeUp.subscribe(() => ended++);
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('suit l’heure, même après une longue veille', () => {
    expect(text()).toBe('2:00:00');

    vi.setSystemTime(Date.now() + 3_600_000);
    vi.advanceTimersByTime(500);

    expect(text()).toBe('1:00:00');
    expect(ended).toBe(0);
  });

  it('prévient une seule fois, juste avant l’échéance', () => {
    vi.advanceTimersByTime(7_200_000 - 4000);
    text();
    expect(ended).toBe(0);

    for (let tick = 0; tick < 10; tick++) {
      vi.advanceTimersByTime(500);
      text();
    }

    expect(ended).toBe(1);
  });
});
