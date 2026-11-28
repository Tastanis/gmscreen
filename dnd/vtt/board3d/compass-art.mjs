// The compass's picture (Brandon, November 28, 2026: "a little more dnd like. Make it like gold, a little fancy, with
// like a something dnd like on it", then: "I want it to only have north. That way it can be small."). A gold bezel
// round a dark face, and one thing on it: a sword whose point is north, with north's letter on a bead that rides the
// bezel at its tip. Nothing marks east, south or west.
//
// The sword and the bead (class vtt3d-compass__needle) are what turn; the bezel stays. Drawn in a 48 x 48 box around
// (24, 24), so the layer turns it as it always has. Plain text, no page needed: the layer puts it on the board
// (layers/compass.mjs) and a test can read it.

/** Where north's bead sits on the bezel (the letter in it is turned back upright about this point). */
export const NORTH_MARK_Y = 2.8;

// The sword, point up: a blade in two facets (the left lit, the right in shade), a crossguard, a grip and a garnet pommel.
const SWORD = ''
  + '<path class="vtt3d-compass__blade vtt3d-compass__blade--lit" d="M24 7.4 L21.3 12.2 L21.3 28 L24 28 Z"/>'
  + '<path class="vtt3d-compass__blade vtt3d-compass__blade--shade" d="M24 7.4 L26.7 12.2 L26.7 28 L24 28 Z"/>'
  + '<path class="vtt3d-compass__fuller" d="M24 12.6 L24 26.4"/>'
  + '<rect class="vtt3d-compass__grip" x="22.5" y="30" width="3" height="7"/>'
  + '<path class="vtt3d-compass__wrap" d="M22.5 32.2 L25.5 31.4 M22.5 34.6 L25.5 33.8 M22.5 36.6 L25.5 35.8"/>'
  + '<path class="vtt3d-compass__guard" d="M15.6 27.6 Q15.6 26.4 16.9 26.6 L31.1 26.6 Q32.4 26.4 32.4 27.6 Q32.4 30.4 30.4 30.2 L17.6 30.2 Q15.6 30.4 15.6 27.6 Z"/>'
  + '<circle class="vtt3d-compass__pommel" cx="24" cy="39.1" r="2.5"/>'
  + '<circle class="vtt3d-compass__glint" cx="23.2" cy="38.3" r=".7"/>';

export function compassMarkup() {
  return '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">'
    + '<defs>'
    + '<linearGradient id="vtt3dCompassGold" x1="0" y1="0" x2="1" y2="1">'
    + '<stop offset="0" stop-color="#fff4bf"/><stop offset=".3" stop-color="#e9c35c"/><stop offset=".62" stop-color="#a9761d"/><stop offset="1" stop-color="#f1d37a"/></linearGradient>'
    + '<radialGradient id="vtt3dCompassFace" cx=".5" cy=".42" r=".62">'
    + '<stop offset="0" stop-color="#3a2c1b"/><stop offset=".7" stop-color="#1c150d"/><stop offset="1" stop-color="#0d0a06"/></radialGradient>'
    + '</defs>'
    + '<circle class="vtt3d-compass__edge" cx="24" cy="24" r="23.4"/>'
    + '<circle class="vtt3d-compass__face" cx="24" cy="24" r="21.6"/>'
    + '<circle class="vtt3d-compass__bezel" cx="24" cy="24" r="21.7"/>'
    + '<circle class="vtt3d-compass__inner" cx="24" cy="24" r="20.2"/>'
    + '<g class="vtt3d-compass__needle">'
    + SWORD
    // North's own mark: a dark bead with a gold rim and the letter, which the layer keeps upright.
    + `<g class="vtt3d-compass__mark"><circle class="vtt3d-compass__bead" cx="24" cy="${NORTH_MARK_Y}" r="4.6"/>`
    + `<text class="vtt3d-compass__n" x="24" y="${NORTH_MARK_Y + 2.25}" text-anchor="middle">N</text></g>`
    + '</g>'
    + '</svg>';
}
