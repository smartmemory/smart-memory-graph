// UX-GRAPH-HIDE-EXTRACTED-BY-DEFAULT-1 fix r1 (L1): the toolbar's "N shown, M hidden, K links"
// line is read from what the canvas draws, so it agrees with the picture: the cascade filter's
// dropped loose nodes, streamed and expanded elements, and bridge links all count exactly once.

const realNode = (n) => !n.data('_isPulse') && !n.hasClass('lod-cluster');
const realEdge = (e) => !e.data('_isPulse');

/**
 * @param {import('cytoscape').Core} cy
 * @returns {{shown:number, hidden:number, links:number, bridges:number}|null}
 */
export function drawnCounts(cy) {
  if (!cy || (typeof cy.destroyed === 'function' && cy.destroyed())) return null;
  let shown = 0;
  let total = 0;
  cy.nodes().forEach((n) => {
    if (!realNode(n)) return;
    total += 1;
    if (!n.hasClass('dimmed')) shown += 1;
  });
  let links = 0;
  let bridges = 0;
  cy.edges().forEach((e) => {
    if (!realEdge(e) || e.hasClass('dimmed')) return;
    if (e.source().hasClass('dimmed') || e.target().hasClass('dimmed')) return;
    links += 1;
    if (e.hasClass('bridge')) bridges += 1;
  });
  return { shown, hidden: total - shown, links, bridges };
}
