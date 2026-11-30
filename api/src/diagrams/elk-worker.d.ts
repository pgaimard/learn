// Le moteur de la bibliothèque de mise en page est publié sans types. Ce qu'on en utilise
// est décrit dans layout-diagram.ts.
declare module 'elkjs/lib/elk-worker.min.js' {
  const worker: unknown;
  export default worker;
}
