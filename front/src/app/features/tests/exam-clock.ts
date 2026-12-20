import { PaperClock } from './assessment.service';

// La page rend la copie un peu avant l'échéance, pour que les dernières réponses aient le
// temps d'arriver : à l'échéance, le serveur la rend de lui-même et n'accepte plus rien.
export const END_MARGIN_MS = 3000;

// Temps qui reste à un examen, en millisecondes.
export function remainingMs({ durationMinutes, elapsedSeconds }: PaperClock): number {
  return Math.max(durationMinutes * 60_000 - elapsedSeconds * 1000, 0);
}

// « 1:59:05 ».
export function countdownLabel(ms: number): string {
  const seconds = Math.ceil(Math.max(ms, 0) / 1000);
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}

// « 2 h », « 1 h 30 », « 45 min ».
export function durationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`;
}
