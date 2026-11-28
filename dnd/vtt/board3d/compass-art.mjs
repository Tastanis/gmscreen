// The compass's picture (Brandon, November 28, 2026: "a little more dnd like. Make it like gold, a little fancy, with
// like a something dnd like on it"). A gold bezel, a dark face, an eight-pointed rose whose north point is garnet,
// and a d20 at its hub. The rose (class vtt3d-compass__needle) is what turns to point north; the bezel and the d20
// stay as they are. Drawn in a 48 x 48 box around (24, 24), so the layer turns the rose as it always has.
//
// Plain text, no page needed: the layer puts it on the board (layers/compass.mjs) and a test can read it.

const C = 24;
/** Where north's bead sits on the bezel (the letter in it is turned back upright about this point). */
export const NORTH_MARK_Y = 2.2;
const n = (value) => (Math.round(value * 100) / 100).toString();
// A point `radius` from the middle, `degrees` clockwise from straight up.
const at = (radius, degrees) => {
  const turn = (degrees * Math.PI) / 180;
  return `${n(C + radius * Math.sin(turn))} ${n(C - radius * Math.cos(turn))}`;
};

// One point of the rose: two facets from the middle to the tip, the left one lit and the right one in shade.
function rosePoint(degrees, tip, shoulder, kind) {
  const left = `M${C} ${C} L${at(shoulder, degrees - 45)} L${at(tip, degrees)} Z`;
  const right = `M${C} ${C} L${at(shoulder, degrees + 45)} L${at(tip, degrees)} Z`;
  return `<path class="vtt3d-compass__point vtt3d-compass__point--${kind} vtt3d-compass__point--lit" d="${left}"/>`
    + `<path class="vtt3d-compass__point vtt3d-compass__point--${kind} vtt3d-compass__point--shade" d="${right}"/>`;
}

// The ring of marks just inside the bezel: sixteen, the four cardinal ones longer.
function ticks() {
  let path = '';
  for (let index = 0; index < 16; index += 1) {
    const degrees = index * 22.5;
    path += `M${at(index % 4 === 0 ? 18.6 : 19.5, degrees)} L${at(20.5, degrees)} `;
  }
  return `<path class="vtt3d-compass__ticks" d="${path.trim()}"/>`;
}

// A d20 seen face on: a six-sided outline, the triangle of the face turned to the eye, and the edges between them.
function d20(radius) {
  const corner = (index) => at(radius, index * 60);
  const face = [0, 120, 240].map((degrees) => at(radius * 0.52, degrees));
  const outline = `M${[0, 1, 2, 3, 4, 5].map(corner).join(' L')} Z`;
  const edges = [
    `M${face[0]} L${face[1]} L${face[2]} Z`,
    `M${face[0]} L${corner(0)}`, `M${face[1]} L${corner(2)}`, `M${face[2]} L${corner(4)}`,
    `M${face[0]} L${corner(1)}`, `M${face[1]} L${corner(1)}`, `M${face[1]} L${corner(3)}`,
    `M${face[2]} L${corner(3)}`, `M${face[2]} L${corner(5)}`, `M${face[0]} L${corner(5)}`,
  ].join(' ');
  return `<g class="vtt3d-compass__d20"><path class="vtt3d-compass__d20-body" d="${outline}"/><path class="vtt3d-compass__d20-edges" d="${edges}"/></g>`;
}

export function compassMarkup() {
  const rose = [45, 135, 225, 315].map((degrees) => rosePoint(degrees, 11.4, 3.3, 'lesser')).join('')
    + [90, 180, 270].map((degrees) => rosePoint(degrees, 17.4, 4.5, 'cardinal')).join('')
    + rosePoint(0, 17.4, 4.5, 'north');
  return '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">'
    + '<defs>'
    + '<linearGradient id="vtt3dCompassGold" x1="0" y1="0" x2="1" y2="1">'
    + '<stop offset="0" stop-color="#fff4bf"/><stop offset=".3" stop-color="#e9c35c"/><stop offset=".62" stop-color="#a9761d"/><stop offset="1" stop-color="#f1d37a"/></linearGradient>'
    + '<radialGradient id="vtt3dCompassFace" cx=".5" cy=".42" r=".62">'
    + '<stop offset="0" stop-color="#3a2c1b"/><stop offset=".7" stop-color="#1c150d"/><stop offset="1" stop-color="#0d0a06"/></radialGradient>'
    + '</defs>'
    + '<circle class="vtt3d-compass__edge" cx="24" cy="24" r="23.4"/>'
    + '<circle class="vtt3d-compass__face" cx="24" cy="24" r="21.6"/>'
    + '<circle class="vtt3d-compass__bezel" cx="24" cy="24" r="21.9"/>'
    + '<circle class="vtt3d-compass__inner" cx="24" cy="24" r="20.75"/>'
    + '<g class="vtt3d-compass__needle">'
    + ticks()
    + rose
    // North's own mark rides the bezel: a dark bead with a gold rim and the letter, which the layer keeps upright.
    + `<g class="vtt3d-compass__mark"><circle class="vtt3d-compass__bead" cx="24" cy="${NORTH_MARK_Y}" r="3.3"/>`
    + `<text class="vtt3d-compass__n" x="24" y="${NORTH_MARK_Y + 1.55}" text-anchor="middle">N</text></g>`
    + '</g>'
    + d20(4.6)
    + '</svg>';
}
