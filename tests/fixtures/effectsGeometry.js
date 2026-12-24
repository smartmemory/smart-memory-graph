// What a person sees of the Effects graph, measured on the rendered page. Runs inside the browser (page.evaluate), so it
// must not use anything from outside its own body. Every number is in screen pixels.
export function measureEffects() {
  const svg = document.querySelector('.de-canvas');
  const canvas = svg.getBoundingClientRect();
  const plain = r => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  const scale = svg.getScreenCTM().a;

  // 1. Boxes, folds and words
  const boxes = [...svg.querySelectorAll('[data-node]')].map(el => {
    const button = el.querySelector('.de-node');
    const title = button.querySelector('strong');
    const size = node => parseFloat(getComputedStyle(node).fontSize) * scale;
    const words = title.innerText.trim();
    const texts = [title, ...button.querySelectorAll('.de-meta, .de-tags span')].filter(t => t.innerText.trim() && t.clientHeight > 1);
    return { id: el.dataset.node, ...plain(button.getBoundingClientRect()), textPx: Math.min(...texts.map(size)), words,
      full: button.title, cut: title.scrollHeight > title.clientHeight + 1 || button.scrollHeight > button.clientHeight + 1 };
  });
  const folds = [...svg.querySelectorAll('.de-pill')].map(el => ({ id: 'fold: ' + el.innerText.trim(), ...plain(el.getBoundingClientRect()),
    textPx: parseFloat(getComputedStyle(el).fontSize) * scale }));
  const groups = [...svg.querySelectorAll('[data-fold]')].map(el => {
    const button = el.querySelector('.de-group');
    const texts = [...button.children];
    return { id: el.dataset.fold, says: button.innerText, full: button.title, ...plain(button.getBoundingClientRect()), textPx: Math.min(...texts.map(t => parseFloat(getComputedStyle(t).fontSize) * scale)),
      cut: button.scrollHeight > button.clientHeight + 1 || texts.some(t => t.scrollWidth > button.clientWidth) };
  });
  const labels = [...svg.querySelectorAll('.de-edge-label, .de-link-button, .de-column-title, .de-area-title')].filter(el => el.textContent.trim())
    .map(el => ({ id: 'label: ' + el.textContent.trim(), ...plain(el.getBoundingClientRect()) }));

  // 2. Overlaps
  const meet = (a, b, slack = 1) => a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack;
  const overlaps = [];
  const solid = [...boxes, ...groups, ...folds];
  solid.forEach((a, i) => solid.slice(i + 1).forEach(b => { if (meet(a, b, 2)) overlaps.push(a.id + ' on ' + b.id); }));
  labels.forEach((a, i) => {
    for (const b of [...solid, ...labels.slice(i + 1)]) if (meet(a, b)) overlaps.push(a.id + ' on ' + b.id);
  });

  // 3. Lines: walked every 2 pixels
  const through = new Set();
  const lines = [...svg.querySelectorAll('.de-edge path'), ...svg.querySelectorAll('.de-dotted')];
  for (const line of lines) {
    const ends = line.closest('[data-edge]')?.dataset || {};
    const matrix = line.getScreenCTM();
    const length = line.getTotalLength();
    const steps = Math.max(2, Math.ceil(length * scale / 2));
    for (let i = 0; i <= steps; i++) {
      const p = line.getPointAtLength(length * i / steps).matrixTransform(matrix);
      for (const box of solid) {
        if (box.id === ends.source || box.id === ends.target) continue;
        if (p.x > box.left + 1 && p.x < box.right - 1 && p.y > box.top + 1 && p.y < box.bottom - 1) through.add(ends.source + '>' + ends.target + ' through ' + box.id);
      }
    }
  }

  // 4. Framing
  const seen = solid.filter(b => meet(b, plain(canvas), 0));
  const inside = b => b.left >= canvas.left - 1 && b.right <= canvas.right + 1 && b.top >= canvas.top - 1 && b.bottom <= canvas.bottom + 1;
  const left = Math.max(canvas.left, Math.min(...seen.map(b => b.left)));
  const right = Math.min(canvas.right, Math.max(...seen.map(b => b.right)));
  return { canvas: { width: canvas.width, height: canvas.height }, scale, boxes, folds, groups, labels, overlaps, through: [...through], lines: lines.length,
    hints: [...document.querySelectorAll('.de-more')].map(h => h.textContent), wholeGroups: groups.filter(inside).length, whole: boxes.filter(inside).map(b => b.id), wide: (right - left) / canvas.width };
}
