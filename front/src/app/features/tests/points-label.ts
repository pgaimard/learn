// Nombre à la française : « 2,5 ».
function numberLabel(value: number): string {
  return String(value).replace('.', ',');
}

// « 1 point », « 2,5 points ».
export function pointsLabel(points: number): string {
  return `${numberLabel(points)} ${points >= 2 ? 'points' : 'point'}`;
}

// Points obtenus sur ceux d'une partie : « 2,67 / 4 points ».
export function scoreLabel(score: number, points: number): string {
  return `${numberLabel(score)} / ${pointsLabel(points)}`;
}

// Note d'une copie : « 14,5 / 20 ».
export function gradeLabel(grade: number): string {
  return `${numberLabel(grade)} / 20`;
}
