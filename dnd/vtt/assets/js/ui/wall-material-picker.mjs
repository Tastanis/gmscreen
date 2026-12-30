import { WALL_MATERIALS, wallTexture } from './wall-cubes.js';
import { MAX_WALL_STAMINA, wallRubble, wallStamina } from './wall-break.mjs';

// Manual templates only. An ability's own wall rules still come from its cards.
export function createWallMaterialPicker(doc) {
  const element = doc.createElement('div');
  element.className = 'vtt-template-menu__field vtt-wall-material';
  element.innerHTML = `
    <label for="vtt-wall-material">Material</label>
    <div class="vtt-wall-material__choice">
      <span aria-hidden="true"></span>
      <select id="vtt-wall-material" name="material"></select>
    </div>
    <label for="vtt-wall-stamina">Stamina per square</label>
    <input id="vtt-wall-stamina" name="wallStamina" type="number" inputmode="numeric"
      min="1" max="${MAX_WALL_STAMINA}" step="1">`;
  const [sample, select, input] = element.querySelectorAll('span,select,input');
  for (const material of WALL_MATERIALS) {
    const option = doc.createElement('option');
    option.value = material;
    const strength = wallStamina({ wallColor: material });
    option.textContent = material[0].toUpperCase() + material.slice(1) + ' · ' + (strength ?? 'No Stamina');
    select.append(option);
  }
  function refresh() {
    const wallColor = select.value;
    const normal = wallStamina({ wallColor });
    sample.style.backgroundImage = 'url("' + wallTexture(wallColor) + '")';
    sample.classList.toggle('is-glass', wallColor === 'glass');
    input.disabled = normal === null;
    input.value = '';
    input.placeholder = String(normal ?? 'Passable');
  }
  select.addEventListener('change', refresh);
  refresh();
  return { element, value() {
    const wallColor = select.value;
    const normal = wallStamina({ wallColor });
    if (normal === null) return { wallColor };
    const value = { wallColor, wallType: wallRubble({ wallColor }) };
    if (input.value && input.valueAsNumber !== normal) value.wallStamina = input.valueAsNumber;
    return value;
  }};
}
