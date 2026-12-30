import { showHeroTokenConfirmation } from './hero-token-confirmation.js';

const isPool = value => Array.isArray(value) && value.length === 2 && value.every(v => typeof v === 'boolean');

// One confirmed pair for the top bar and open character card. Other devices arrive
// via sync.php. Sheet tabs also announce successful writes on the existing channel.
export function mountPartyHeroTokens(root, {
  endpoint = '/dnd/character_sheet/handler.php', character,
  write = fetch, confirm = showHeroTokenConfirmation, view = window,
} = {}) {
  if (!root || !character || !endpoint) return null;
  const buttons = Array.from(root.querySelectorAll('button'));
  const status = root.querySelector('[role="status"]');
  let tokens = null, saving = false, generation = 0, messageTimer;
  let channel;
  try { channel = new view.BroadcastChannel('vtt-hero-token-sync'); } catch { /* The board still syncs. */ }

  function notice(message) {
    view.clearTimeout(messageTimer);
    status.textContent = message;
    status.hidden = !message;
    if (message) messageTimer = view.setTimeout(() => { status.hidden = true; }, 5000);
  }
  function paint() {
    root.hidden = false;
    root.setAttribute('aria-busy', String(saving));
    buttons.forEach((button, i) => {
      button.disabled = saving || !tokens;
      const action = !tokens ? 'Unavailable' : tokens[i] ? 'Spent · Restore' : 'Ready · Spend';
      button.classList.toggle('is-spent', !!tokens?.[i]);
      button.title = `Hero Token ${i + 1} · ${action}`;
      button.setAttribute('aria-label', button.title);
    });
  }
  function receive(next) {
    if (next !== null && !isPool(next)) return;
    generation++;
    if (tokens && next && next.every((v, i) => v === tokens[i])) return;
    tokens = next?.slice() ?? null;
    paint();
    if (tokens) view.dispatchEvent(new view.CustomEvent('vtt:party-tokens', { detail: tokens.slice() }));
  }
  channel?.addEventListener('message', ({ data }) => {
    if (data?.type === 'hero-token-sync' && isPool(data.heroTokens)) receive(data.heroTokens);
  });
  async function change(index, button) {
    if (saving || !tokens) return;
    const wasSpent = tokens[index];
    if (!await confirm(button, wasSpent)) return;
    if (saving || tokens?.[index] !== wasSpent) return notice('This Hero Token already changed.');
    saving = true;
    generation++;
    paint();
    notice('');
    try {
      const response = await write(endpoint, {
        method: 'POST', credentials: 'same-origin',
        body: new URLSearchParams({ action: 'sync-hero-tokens', source: 'vtt',
          character: String(character).toLowerCase(), tokenIndex: String(index), tokenState: wasSpent ? '0' : '1' }),
      });
      const result = await response.json();
      if (!response.ok || !result?.success || !isPool(result.heroTokens)) throw new Error('Unconfirmed');
      receive(result.heroTokens);
      if (result.alreadySet) notice('This Hero Token already changed.');
      channel?.postMessage({ type: 'hero-token-sync', heroTokens: result.heroTokens });
    } catch {
      notice('Hero Token save unconfirmed. Check the pool before trying again.');
    } finally {
      generation++;
      saving = false;
      paint();
    }
  }
  // Reserve the space before start/end turn controls are positioned.
  paint();
  buttons.forEach((button, i) => button.addEventListener('click', () => change(i, button)));
  return {
    getTokens: () => tokens?.slice(),
    change,
    receive,
    // A poll in flight before a sheet broadcast or a spend may have read the old file.
    beginRead() {
      const started = generation;
      return pair => { if (!saving && started === generation) receive(pair); };
    },
  };
}
