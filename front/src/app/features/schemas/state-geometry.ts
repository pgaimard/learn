import { StateActivities, TextSize } from './diagram';
import { textWidth } from './text-width';

// Mesures et textes d'un état du diagramme d'états-transitions : son nom, puis, s'il en a,
// le compartiment de ses activités internes.

export const STATE_TITLE_HEIGHT = 30;
export const STATE_ACTIVITY_HEIGHT = 20;
// Marge au-dessus et au-dessous des activités.
export const STATE_ACTIVITIES_PADDING = 6;
const TEXT_PADDING = 32;
const GRID = 10;
const MINIMUM_SIZE = { width: 120, height: 50 };
const FONT_SIZES: Record<TextSize, number> = { small: 11, medium: 13, large: 16 };

// Activités internes, dans l'ordre où elles s'écrivent.
export const STATE_ACTIVITIES = ['entry', 'do', 'exit'] as const;

// Les activités telles que la notation les écrit : « entry / réserver le stock ».
export function activityLines(activities: StateActivities = {}): string[] {
  return STATE_ACTIVITIES.filter((kind) => activities[kind]).map(
    (kind) => `${kind} / ${activities[kind]}`,
  );
}

function snapUp(value: number): number {
  return Math.ceil(value / GRID) * GRID;
}

// Taille qui montre le nom de l'état et toutes ses activités.
export function stateSize(
  name: string,
  activities: StateActivities = {},
  textSize: TextSize = 'medium',
): { width: number; height: number } {
  const lines = activityLines(activities);
  const widest = Math.max(textWidth(name), ...lines.map((line) => textWidth(line)));
  const body =
    lines.length === 0 ? 0 : lines.length * STATE_ACTIVITY_HEIGHT + 2 * STATE_ACTIVITIES_PADDING;
  return {
    width: snapUp(Math.max(widest * FONT_SIZES[textSize] + TEXT_PADDING, MINIMUM_SIZE.width)),
    height: snapUp(Math.max(STATE_TITLE_HEIGHT + body, MINIMUM_SIZE.height)),
  };
}
