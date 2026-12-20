// Points à la française : « 1 point », « 2,5 points ».
export function pointsLabel(points: number): string {
  return `${String(points).replace('.', ',')} ${points >= 2 ? 'points' : 'point'}`;
}
