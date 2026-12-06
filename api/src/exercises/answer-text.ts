import { ContentNode } from '../courses/content/content-node.js';

// Texte d'une réponse, sans celui de ses blocs de correction : ce qu'une correction ne
// doit pas changer. Les morceaux se suivent sans séparateur : une marque d'erreur coupe un
// texte en deux sans le changer.
export function answerText(node: ContentNode): string {
  if (node.type === 'correction') {
    return '';
  }
  if (node.type === 'text') {
    return node.text ?? '';
  }
  return (node.content ?? []).map(answerText).join('');
}
