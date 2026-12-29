// A form only changes presentation. Never copy the library token's monster,
// profile, folder, size, movement or other identity onto a player character.
const plain = value => String(value || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function matchingFormArt(items, actor, form) {
  if (!form || !Array.isArray(items)) return '';
  const variants = [form.animal, form.kit].filter(Boolean).map(plain).filter(Boolean);
  const labels = form.type === 'hybrid'
    ? variants.flatMap(v => [v + ' hybrid', 'hybrid ' + v]) : variants;
  const owner = plain(actor?.name);
  const candidates = owner ? labels.map(l => owner + ' ' + l) : [];
  if (owner && form.type === 'hybrid') candidates.push(owner + ' hybrid');
  for (const wanted of [...candidates, ...labels]) {
    const matches = items.filter(t => t?.imageUrl && plain(t.name) === wanted);
    if (matches.length === 1) return matches[0].imageUrl;
    if (matches.length > 1) return '';
  }
  return '';
}

export function paintFormMarker(node, form) {
  let mark = node.querySelector('[data-token-form]');
  if (!form?.label || form.imageUrl) { mark?.remove(); return; }
  if (!mark) {
    mark = node.ownerDocument.createElement('span');
    mark.dataset.tokenForm = '';
    node.append(mark);
  }
  if (mark.textContent !== form.label) mark.textContent = form.label;
}
