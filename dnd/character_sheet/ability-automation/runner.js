// Ability Automation — v3 Runtime.
//
// Walks `automation.cards` in order. For each block:
//   target     → asks the VTT board to select tokens or place an area template
//   powerRoll  → rolls 2d10 + attribute, pauses for tier confirm, applies tier effects
//   effect     → applies a list of effects without a roll
//   trigger    → registers a passive listener when match config is present
//   persistent → posts a chat reminder (no zone tracking this pass)
//
// Effects dispatch through context callbacks (applyDamage, applyCondition, forceMove,
// checkPotency). Effect kinds that the runtime can't apply on the board produce chat
// reminders so the GM can apply them manually.

(function (global) {
  "use strict";

  const RUNNER_ID = "ability-automation-runner";
  const schema = global.AbilityAutomationSchema;
  const P = global.AbilityAutomationPrimitives;

  if (!schema || !P) {
    console.error("AbilityAutomationRunner requires schema.js and primitives.js to load first.");
    return;
  }

  // ---------- DOM helpers ----------

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function plainText(value) {
    const div = document.createElement("div");
    div.innerHTML = String(value ?? "");
    return div.textContent || div.innerText || String(value ?? "");
  }

  // Hosts whose close has already been handled, so the UIKit onClose hook
  // doesn't re-dispatch a cancel for programmatic closes.
  const closedRunnerHosts = new WeakSet();

  function removeRunnerHost(host) {
    if (!host) return;
    closedRunnerHosts.add(host);
    const modal = host.querySelector(".power-roll-runner__modal");
    host.remove();
    if (global.UIKit && modal) global.UIKit.closeModal(modal);
  }

  function closeRunner() {
    removeRunnerHost(document.getElementById(RUNNER_ID));
  }

  function isVttAutomationContext() {
    return Boolean(
      document.body?.classList?.contains("vtt-body")
        || document.querySelector(".vtt-workspace")
        || document.querySelector(".vtt-character-summary")
    );
  }

  function getVttAutomationInitialPosition(modal) {
    // On the board: the one spot every window that asks something opens at (vtt/assets/js/ui/popup-spot.js).
    if (window.vttPopupSpot?.spot) return window.vttPopupSpot.spot(modal);
    const styles = document.body ? window.getComputedStyle(document.body) : null;
    const panelWidth = parseFloat(styles?.getPropertyValue("--vtt-character-panel-width")) || 380;
    const panelOffset = parseFloat(styles?.getPropertyValue("--vtt-character-panel-offset")) || 16;
    const effectiveWidth = Math.min(panelWidth, Math.max(0, window.innerWidth - panelOffset * 2));
    const left = effectiveWidth + panelOffset;
    const top = Math.max(96, Math.round(window.innerHeight * 0.25));
    return constrainRunnerPosition(left, top, modal);
  }

  function getRunnerDefaultPosition(modal, variant, anchor = null) {
    if (isVttAutomationContext()) {
      return getVttAutomationInitialPosition(modal);
    }
    if (anchor && typeof anchor === "object") {
      const left = Number.isFinite(anchor.right) ? anchor.right + 12 : Number(anchor.left) || 24;
      const top = Number.isFinite(anchor.top) ? anchor.top : 72;
      return constrainRunnerPosition(left, top, modal);
    }
    const panel = document.querySelector(".vtt-character-summary--open, .vtt-character-summary");
    const panelRect = panel instanceof HTMLElement ? panel.getBoundingClientRect() : null;
    const panelRight =
      panelRect && panelRect.width > 40 && panelRect.left < window.innerWidth ? panelRect.right : 0;
    const left = Math.max(16, panelRight ? panelRight + 16 : 24);
    const top = variant === "target" ? 76 : 72;
    return constrainRunnerPosition(left, top, modal);
  }

  // When the right-side chat panel is open it overlays the right edge of the
  // viewport (see layout.css / character-summary.css). Reserve that width so
  // the runner window never slides underneath the chat. Returns 0 outside the
  // VTT (or when chat is closed), where the body class is never set.
  function getChatPanelReservedWidth() {
    if (typeof document === "undefined" || !document.body) return 0;
    if (!document.body.classList.contains("chat-panel-is-open")) return 0;
    const styles = window.getComputedStyle(document.body);
    const width = parseFloat(styles.getPropertyValue("--chat-panel-width")) || 360;
    const offset = parseFloat(styles.getPropertyValue("--chat-panel-offset")) || 20;
    return width + offset + 8;
  }

  function constrainRunnerPosition(left, top, modal) {
    if (window.vttPopupSpot?.clamp && isVttAutomationContext()) return window.vttPopupSpot.clamp(left, top, modal);
    const rect = modal?.getBoundingClientRect();
    const width = rect?.width || 360;
    const height = rect?.height || 220;
    const padding = 12;
    const reservedRight = getChatPanelReservedWidth();
    const maxLeft = Math.max(padding, window.innerWidth - reservedRight - width - padding);
    const maxTop = Math.max(padding, window.innerHeight - height - padding);
    return {
      left: Math.min(Math.max(padding, left), maxLeft),
      top: Math.min(Math.max(padding, top), maxTop),
    };
  }

  function positionRunnerWindow(host, variant, anchor = null) {
    const modal = host.querySelector(".power-roll-runner__modal");
    if (!(modal instanceof HTMLElement)) return;
    // On the board the window is put on the spot at once and follows it until it is dragged (a drawer sliding out
    // moves the question out with it). It used to wait a frame, and was seen in the corner of the page first.
    if (window.vttPopupSpot?.place && isVttAutomationContext()) {
      window.vttPopupSpot.place(modal);
      return;
    }
    requestAnimationFrame(() => {
      const position = getRunnerDefaultPosition(modal, variant, anchor);
      modal.style.left = `${position.left}px`;
      modal.style.top = `${position.top}px`;
    });
  }

  function makeRunnerDraggable(host) {
    const modal = host.querySelector(".power-roll-runner__modal");
    const header = host.querySelector(".power-roll-runner__header");
    if (!(modal instanceof HTMLElement) || !(header instanceof HTMLElement)) return;

    let dragState = null;
    const stopDrag = () => {
      if (!dragState) return;
      dragState = null;
      modal.classList.remove("power-roll-runner__modal--dragging");
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", stopDrag);
      document.removeEventListener("pointercancel", stopDrag);
    };
    const onMove = (event) => {
      if (!dragState) return;
      const position = constrainRunnerPosition(
        event.clientX - dragState.offsetX,
        event.clientY - dragState.offsetY,
        modal
      );
      modal.style.left = `${position.left}px`;
      modal.style.top = `${position.top}px`;
    };

    header.addEventListener("pointerdown", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.button !== 0 || target?.closest("[data-close-power-roll]")) return;
      const rect = modal.getBoundingClientRect();
      dragState = { offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
      modal.classList.add("power-roll-runner__modal--dragging");
      document.addEventListener("pointermove", onMove);
      document.addEventListener("pointerup", stopDrag);
      document.addEventListener("pointercancel", stopDrag);
      event.preventDefault();
    });
  }

  function makeHost(title, eyebrow, variant = "power", anchor = null) {
    closeRunner();
    const host = document.createElement("div");
    host.id = RUNNER_ID;
    host.className = `power-roll-runner power-roll-runner--${variant}`;
    host.innerHTML = `
      <div class="dice-modal dice-modal--vtt power-roll-runner__modal" role="dialog" aria-modal="false" aria-labelledby="power-roll-title">
        <header class="dice-modal-header power-roll-runner__header">
          <div class="dice-modal-heading-group power-roll-runner__heading">
            <h2 class="dice-modal-title" id="power-roll-title">${escapeHtml(title || "Ability Automation")}</h2>
            <span class="dice-modal-project-label">${escapeHtml(eyebrow || "Automation")}</span>
          </div>
          <button class="dice-modal-close" type="button" data-close-power-roll aria-label="Close automation">&times;</button>
        </header>
        <div class="dice-modal-content power-roll-runner__body" data-power-roll-body></div>
      </div>
    `;
    document.body.appendChild(host);
    host.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("[data-close-power-roll]")) {
        closedRunnerHosts.add(host);
        host.dispatchEvent(new CustomEvent("automation-cancel"));
        closeRunner();
      }
    });
    const modal = host.querySelector(".power-roll-runner__modal");
    if (global.UIKit && modal instanceof HTMLElement) {
      modal.tabIndex = -1;
      global.UIKit.openModal(modal, {
        initialFocus: modal,
        onClose: () => {
          // Esc through UIKit behaves like the close button.
          if (closedRunnerHosts.has(host)) return;
          closedRunnerHosts.add(host);
          host.dispatchEvent(new CustomEvent("automation-cancel"));
          host.remove();
        },
      });
    }
    makeRunnerDraggable(host);
    positionRunnerWindow(host, variant, anchor);
    return host;
  }

  // ---------- numeric helpers ----------

  function asInt(value, fallback = 0) {
    const parsed = parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function rollFormula(formula) {
    const clean = String(formula || "2d10").replace(/\s+/g, "").toLowerCase();
    const match = clean.match(/^(\d*)d(\d+)$/);
    const count = match ? asInt(match[1] || "1", 1) : 2;
    const sides = match ? asInt(match[2], 10) : 10;
    const rolls = [];
    for (let index = 0; index < Math.max(1, count); index += 1) {
      rolls.push(Math.floor(Math.random() * Math.max(1, sides)) + 1);
    }
    return {
      notation: match ? `${count}d${sides}` : "2d10",
      rolls,
      total: rolls.reduce((sum, roll) => sum + roll, 0),
    };
  }

  // "Roll three dice and keep the best two" (or the worst two): one more die than the roll has, and the lowest
  // (or highest) is set aside. `keep` > 0 keeps the high ones, < 0 the low ones.
  function rollFormulaKeeping(formula, keep) {
    const plain = rollFormula(formula);
    if (!keep) return plain;
    const sides = asInt(String(plain.notation).split("d")[1], 10) || 10;
    const all = [...plain.rolls, Math.floor(Math.random() * Math.max(1, sides)) + 1];
    const sorted = [...all].sort((a, b) => a - b);
    const dropped = keep > 0 ? sorted[0] : sorted[sorted.length - 1];
    const kept = [...all];
    kept.splice(kept.indexOf(dropped), 1);
    return { notation: plain.notation, rolls: kept, total: kept.reduce((sum, roll) => sum + roll, 0), dropped, keep: keep > 0 ? "high" : "low", rolled: all };
  }

  function formatModifier(value) {
    const number = asInt(value);
    return `${number >= 0 ? "+" : "-"}${Math.abs(number)}`;
  }

  function getEdgeState(edgeCount, baneCount) {
    const edge = Math.max(0, Math.min(2, asInt(edgeCount)));
    const bane = Math.max(0, Math.min(2, asInt(baneCount)));
    const net = edge - bane;
    if (net === 0) return { edge, bane, net, bonus: 0, tierShift: 0, label: "Normal roll" };
    if (net > 0) {
      return {
        edge,
        bane,
        net,
        bonus: net >= 2 ? 0 : 2,
        tierShift: net >= 2 ? 1 : 0,
        label: net >= 2 ? "Double Edge (tier up)" : "Edge (+2)",
      };
    }
    return {
      edge,
      bane,
      net,
      bonus: net <= -2 ? 0 : -2,
      tierShift: net <= -2 ? -1 : 0,
      label: net <= -2 ? "Double Bane (tier down)" : "Bane (-2)",
    };
  }

  function getActiveEdgeControl(edgeState) {
    const net = asInt(edgeState?.net);
    if (net >= 2) return { kind: "edge", count: 2 };
    if (net === 1) return { kind: "edge", count: 1 };
    if (net === -1) return { kind: "bane", count: 1 };
    if (net <= -2) return { kind: "bane", count: 2 };
    return null;
  }

  function getManualEdgeBaneCounts(state) {
    return {
      edge: Math.max(0, Math.min(2, asInt(state?.edgeCount))),
      bane: Math.max(0, Math.min(2, asInt(state?.baneCount))),
    };
  }

  function setManualEdgeBaneSelection(state, kind, count) {
    const normalizedKind = kind === "bane" ? "bane" : "edge";
    const normalizedCount = Math.max(1, Math.min(2, asInt(count, 1)));
    const manual = getManualEdgeBaneCounts(state);
    const isActive = manual[normalizedKind] === normalizedCount && manual[normalizedKind === "edge" ? "bane" : "edge"] === 0;
    state.edgeCount = isActive || normalizedKind === "bane" ? 0 : normalizedCount;
    state.baneCount = isActive || normalizedKind === "edge" ? 0 : normalizedCount;
    return { kind: normalizedKind, count: normalizedCount, active: !isActive };
  }

  function edgeControlIsActive(edgeState, kind, count) {
    const active = getActiveEdgeControl(edgeState);
    return Boolean(active && active.kind === kind && active.count === count);
  }

  function renderEdgeControlButton(manualEdgeState, kind, count, label, title) {
    const active = edgeControlIsActive(manualEdgeState, kind, count);
    const adjustAttribute = kind === "edge" ? "data-power-roll-edge-adjust" : "data-power-roll-bane-adjust";
    const kindClass = kind === "edge" ? "dice-btn--edge" : "dice-btn--bane";
    return `
      <button
        class="dice-btn ${kindClass} power-roll-runner__edge-btn ${active ? "power-roll-runner__edge-btn--active" : ""}"
        type="button"
        ${adjustAttribute}="${count}"
        title="${escapeHtml(title)}"
        aria-pressed="${active ? "true" : "false"}"
      >${escapeHtml(label)}</button>
    `;
  }

  // ---------- winded detection (universal) ----------
  //
  // Any actor (PC or monster) is "winded" at half HP rounded down. The runner
  // uses this to apply optional `whenWinded` overrides on blocks. Sources, in
  // priority order:
  //   1. state.context.isWinded() if the host supplies it
  //   2. state.hero.currentStamina / state.hero.maxStamina (PCs)
  //   3. state.hero.hp / state.hero.maxHp (monsters)
  //   4. state.sourceToken.hp / maxHp (board fallback)
  function isActorWinded(state) {
    if (state?.context && typeof state.context.isWinded === "function") {
      try {
        const result = state.context.isWinded();
        if (typeof result === "boolean") return result;
      } catch (_err) { /* fall through */ }
    }
    const sourceToken = state?.sourcePlacement || state?.sourceToken;
    const livePlacement = sourceToken?.id && typeof state?.context?.getPlacementById === "function"
      ? state.context.getPlacementById(sourceToken.id)
      : null;
    const candidates = [
      { cur: livePlacement?.hp?.current, max: livePlacement?.hp?.max },
      { cur: sourceToken?.hp?.current, max: sourceToken?.hp?.max },
      { cur: state?.hero?.vitals?.currentStamina, max: state?.hero?.vitals?.staminaMax },
      { cur: state?.hero?.currentStamina, max: state?.hero?.maxStamina },
      { cur: state?.hero?.hp, max: state?.hero?.maxHp },
      { cur: state?.hero?.stamina, max: state?.hero?.maxStaminaTotal },
      { cur: state?.sourceToken?.hp, max: state?.sourceToken?.maxHp },
    ];
    for (const c of candidates) {
      if (c.cur == null || c.max == null || String(c.cur).trim() === "" || String(c.max).trim() === "") continue;
      const cur = Number(c.cur);
      const max = Number(c.max);
      if (Number.isFinite(cur) && Number.isFinite(max) && max > 0) {
        return cur <= Math.floor(max / 2);
      }
    }
    return false;
  }

  // If the block carries a `whenWinded` override and the actor is winded,
  // produce a shallow-merged block with the override fields applied. Does NOT
  // mutate the original block. Returns the original block if no override or
  // not winded.
  function applyWhenWindedToBlock(state, block) {
    if (!block || typeof block !== "object" || !block.whenWinded) return block;
    if (!isActorWinded(state)) return block;
    const w = block.whenWinded;
    if (block.type === "powerRoll") {
      const merged = { ...block };
      if (w.bonus !== undefined) merged.bonus = w.bonus;
      if (w.flatBonus !== undefined) merged.flatBonus = w.flatBonus;
      if (w.attribute !== undefined) merged.attribute = w.attribute;
      if (w.target !== undefined) merged.target = w.target;
      if (w.tiers && typeof w.tiers === "object") {
        merged.tiers = { ...(block.tiers || {}) };
        for (const key of Object.keys(w.tiers)) {
          merged.tiers[key] = w.tiers[key];
        }
      }
      return merged;
    }
    if (block.type === "effect") {
      const merged = { ...block };
      if (Array.isArray(w.effects)) merged.effects = w.effects;
      if (w.target !== undefined) merged.target = w.target;
      return merged;
    }
    return block;
  }

  function resolveAttribute(state, attribute) {
    // Array form means "highest bonus among these specific attributes" — e.g.
    // ["M", "A"] = highest of Might or Agility only (free strike rule).
    if (Array.isArray(attribute)) {
      if (!attribute.length) return { attribute: "Strongest", bonus: 0 };
      let best = { attribute: attribute[0], bonus: Number.NEGATIVE_INFINITY };
      for (const attr of attribute) {
        const bonus = asInt(state.context.getAttributeBonus?.(attr), 0);
        if (bonus > best.bonus) best = { attribute: attr, bonus };
      }
      if (best.bonus === Number.NEGATIVE_INFINITY) best.bonus = 0;
      return best;
    }
    const requested = String(attribute || "Strongest").trim();
    if (!requested || requested.toLowerCase() === "strongest") {
      const strongest = state.context.getStrongestAttribute?.();
      if (strongest && typeof strongest === "object") {
        return { attribute: strongest.attribute || "Strongest", bonus: asInt(strongest.bonus) };
      }
      return { attribute: "Strongest", bonus: 0 };
    }
    return { attribute: requested, bonus: asInt(state.context.getAttributeBonus?.(requested)) };
  }

  function resolveAbilityTestSkill(state, block) {
    if (block?.rollEvent !== "abilityTest") {
      return { skill: "", bonus: 0 };
    }
    const requested = block.noSkill ? "" : String(block.skill || state.action?.skill || state.action?.name || "").trim();
    if (!requested || typeof state.context.getSkillBonus !== "function") {
      return { skill: requested, bonus: 0 };
    }
    const result = state.context.getSkillBonus(requested);
    if (result && typeof result === "object") {
      return {
        skill: String(result.skill || requested).trim(),
        bonus: asInt(result.bonus, 0),
      };
    }
    return { skill: requested, bonus: asInt(result, 0) };
  }

  // Build a resolution context that primitives.describeEffectResolved can use
  // to convert "9 + Intuition" into "11" and "A<weak" into "A<2".
  function buildResolveCtx(state) {
    const stats = state.hero?.stats && typeof state.hero.stats === "object" ? state.hero.stats : {};
    return {
      getAttributeBonus(attr) {
        // Array means "highest among these" (e.g. free strike's M or A).
        if (Array.isArray(attr)) {
          if (!attr.length) return 0;
          const bonuses = attr.map((a) => asInt(state.context.getAttributeBonus?.(a), 0));
          return bonuses.length ? Math.max(...bonuses) : 0;
        }
        if (typeof state.context.getAttributeBonus === "function") {
          return asInt(state.context.getAttributeBonus(attr), 0);
        }
        return 0;
      },
      getPotencyThreshold(level) {
        const values = ["might", "agility", "reason", "intuition", "presence"]
          .map((key) => asInt(stats[key], 0));
        const highest = values.length ? Math.max(...values) : 0;
        const normalized = String(level || "weak").trim().toLowerCase();
        if (normalized === "strong") return highest;
        if (normalized === "average") return highest - 1;
        return highest - 2;
      },
    };
  }

  function describeEffectFor(effect, state) {
    return P.describeEffectResolved
      ? P.describeEffectResolved(effect, buildResolveCtx(state))
      : P.describeEffect(effect);
  }

  // Resolve a damage effect's attribute to a numeric bonus, supporting either
  // a single attribute string ("Might", "Strongest") or an array of attributes
  // ["M", "A"] meaning "highest of M or A only".
  function resolveAttributeBonusForDamage(state, attribute) {
    if (Array.isArray(attribute)) {
      if (!attribute.length) return 0;
      const bonuses = attribute.map((a) => asInt(state.context.getAttributeBonus?.(a), 0));
      return Math.max(...bonuses);
    }
    return asInt(state.context.getAttributeBonus?.(attribute), 0);
  }

  // Resolve an `amountFrom` rider to an integer using the captured trigger
  // payload. `state.triggerPayload` is set when a ready trigger is resolved
  // (see runner.open `options.triggerPayload`); without it (e.g. a normal,
  // non-reactive ability), this contributes 0. The raw captured value is
  // scaled by multiplier × fraction, then rounded — default DOWN, matching the
  // Draw Steel "round down when you halve" convention. The result is added on
  // top of the effect's own amount/attribute/dice by the caller.
  function resolveTriggerValue(state, amountFrom) {
    if (!amountFrom || typeof amountFrom !== "object") return 0;
    if (amountFrom.source === "damageDealt") return scaleTriggerValue(asInt(state.damageDealt, 0), amountFrom);
    if (amountFrom.source === "count") return asInt(state.countValue, 0);
    // The squares this ability force moved the creature (Impart Force: "for each square you push the target, they
    // take 1 psychic damage"): the last forced movement's, or the target's when the caller says which.
    // The squares the user moved with this ability's own move ("damage equal to the squares you moved").
    if (amountFrom.source === "movedSquares") return scaleTriggerValue(asInt(state.lastMovedSquares, 0), amountFrom);
    // The number the table gave an askNumber effect around this one.
    if (amountFrom.source === "asked") return scaleTriggerValue(asInt(state.askedNumber, 0), amountFrom);
    if (amountFrom.source === "pushedSquares") {
      const moved = state.currentEffectTargetId && state.forcedMoved ? state.forcedMoved[state.currentEffectTargetId] : state.lastForcedMoved;
      return scaleTriggerValue(asInt(moved, 0), amountFrom);
    }
    const payload = state.triggerPayload?.payload && typeof state.triggerPayload.payload === "object"
      ? state.triggerPayload.payload
      : state.triggerPayload || null;
    if (!payload) return 0;
    let raw;
    switch (amountFrom.source) {
      case "triggeringForcedMovement":
        raw = asInt(payload.distance ?? payload.movedDistance, 0);
        break;
      case "triggeringDamage":
      default:
        raw = asInt(payload.amount, 0);
        break;
    }
    return scaleTriggerValue(raw, amountFrom);
  }

  function scaleTriggerValue(raw, amountFrom) {
    if (!raw) return 0;
    const multiplier = Number.isFinite(amountFrom.multiplier) ? amountFrom.multiplier : 1;
    const fraction = Number.isFinite(amountFrom.fraction) ? amountFrom.fraction : 1;
    const scaled = raw * multiplier * fraction;
    return amountFrom.rounding === "up" ? Math.ceil(scaled) : Math.floor(scaled);
  }

  // ---------- chat ----------

  // A line is handed to the chat and the ability goes on. It is not waited for: the chat shows it at once and sends
  // its lines in the order they were written (js/chat-panel.js). Brandon, December 2, 2026: "the calculations were
  // taking so long. I want these calculations for abilities and damage and stuff to be basically instant". Every
  // line used to hold the ability up until the server had answered, several times in one ability.
  async function postChat(context, entry) {
    if (context && typeof context.postChat === "function") {
      try {
        const sent = context.postChat(entry);
        if (sent && typeof sent.catch === "function") sent.catch((error) => console.warn("[AbilityAutomationRunner] a chat line was not sent", error));
      } catch (error) {
        console.warn("[AbilityAutomationRunner] a chat line was not sent", error);
      }
      return true;
    }
    if (global.dashboardChat && typeof global.dashboardChat.sendMessage === "function") {
      return global.dashboardChat.sendMessage({
        message: entry.message || "",
        type: entry.type || "text",
        payload: entry.payload || null,
      });
    }
    return false;
  }

  // ---------- target group resolution ----------

  function getTargetGroup(state, name) {
    if (Array.isArray(name)) {
      const seen = new Set();
      const merged = [];
      name.forEach((groupName) => {
        getTargetGroup(state, groupName).forEach((target) => {
          const key = target?.id || target?.name || JSON.stringify(target);
          if (!key || seen.has(key)) return;
          seen.add(key);
          merged.push(target);
        });
      });
      return merged;
    }
    const groupName = name || state.currentGroup || "primary";
    if (String(groupName || "").toLowerCase() === "self") {
      return state.sourcePlacement?.id ? [state.sourcePlacement] : [];
    }
    // "grabbed": every creature the user has grabbed (the grabbed condition with the user as its source).
    if (String(groupName || "").toLowerCase() === "grabbed" && !state.groups.grabbed) {
      const placements = typeof state.context.getActiveScenePlacements === "function" ? state.context.getActiveScenePlacements() : [];
      const casterId = state.sourcePlacement?.id || "";
      return (Array.isArray(placements) ? placements : []).filter((token) => token?.id && token.id !== casterId
        && (Array.isArray(token.conditions) ? token.conditions : token.condition ? [token.condition] : [])
          .some((c) => String(c?.name || c || "").trim().toLowerCase() === "grabbed" && c?.sourceId === casterId))
        .map((token) => ({ id: token.id, name: token.name || "" }));
    }
    const eventTarget = resolveTriggerPlacementGroup(state, groupName);
    if (eventTarget) return eventTarget;
    // "target" means the ability's target: a group of that name, or else the targets picked last.
    if (String(groupName).toLowerCase() === "target" && !state.groups[groupName]) {
      return state.groups[state.currentGroup || "primary"] || [];
    }
    return state.groups[groupName] || [];
  }

  function normalizeRollSuggestion(input) {
    if (!input || typeof input !== "object") return null;
    const kind = String(input.kind || "").trim().toLowerCase();
    // "tiercap": the outcome is at most this tier. "dice": one more die, keeping the best two (+1) or the worst (-1).
    if (kind !== "edge" && kind !== "bane" && kind !== "damage" && kind !== "potency" && kind !== "tier" && kind !== "tiercap" && kind !== "tiershift" && kind !== "dice") return null;
    const id = String(input.id || `${kind}-${input.label || ""}`).trim();
    const label = String(input.label || id).trim();
    if (!id || !label) return null;
    return {
      id,
      kind,
      label,
      reason: typeof input.reason === 'string' ? input.reason : '',
      active: input.active !== false,
      count: Math.max(1, Math.min(2, asInt(input.count, 1))),
      // +damage / +potency suggestions (timed buffs): the bonus they add.
      // "tier": the outcome is at least this tier (1-3).
      amount: kind === "damage" || kind === "potency" ? asInt(input.amount, 0) : kind === "tier" ? Math.max(1, Math.min(3, asInt(input.amount, 3)))
        : kind === "tiercap" ? Math.max(1, Math.min(3, asInt(input.amount, 2))) : kind === "tiershift" ? Math.max(-2, Math.min(2, asInt(input.amount, 1))) : kind === "dice" ? (asInt(input.amount, 1) < 0 ? -1 : 1) : 0,
      conditionRef: input.conditionRef && typeof input.conditionRef === "object"
        ? {
            placementId: String(input.conditionRef.placementId || ""),
            conditionIndex: asInt(input.conditionRef.conditionIndex, -1),
          }
        : null,
      consume: String(input.consume || "").trim(),
    };
  }

  // "The next ability roll automatically obtains a tier 3 outcome": the highest tier an active suggestion gives, or "".
  function suggestedMinimumTier(state) {
    let best = 0;
    let label = "";
    (Array.isArray(state?.rollSuggestions) ? state.rollSuggestions : []).forEach((suggestion) => {
      if (!suggestion?.active || suggestion.kind !== "tier") return;
      const tier = Math.max(1, Math.min(3, asInt(suggestion.amount, 0)));
      if (tier > best) { best = tier; label = suggestion.label || ""; }
    });
    return best ? { key: `tier${best}`, rank: best, label } : null;
  }
  function tierRank(key) {
    return Math.max(0, P.TIER_KEYS.indexOf(key) + 1);
  }
  // "Can't be better than tier 2": the lowest cap an active suggestion gives, or null.
  function suggestedMaximumTier(state) {
    let least = 0;
    let label = "";
    (Array.isArray(state?.rollSuggestions) ? state.rollSuggestions : []).forEach((suggestion) => {
      if (!suggestion?.active || suggestion.kind !== "tiercap") return;
      const tier = Math.max(1, Math.min(3, asInt(suggestion.amount, 0)));
      if (!least || tier < least) { least = tier; label = suggestion.label || ""; }
    });
    return least ? { key: `tier${least}`, rank: least, label } : null;
  }
  // "The outcome is one tier higher" (or lower): what the active chips move the tier by, taken before any floor or cap.
  function suggestedTierShift(holder) {
    let shift = 0;
    (Array.isArray(holder?.rollSuggestions) ? holder.rollSuggestions : []).forEach((suggestion) => {
      if (suggestion?.active && suggestion.kind === "tiershift") shift += asInt(suggestion.amount, 0);
    });
    return shift;
  }
  function withTierShift(holder, key) {
    const shift = suggestedTierShift(holder);
    return shift ? P.shiftTierKey(key, shift) : key;
  }
  // The tier of the roll on the table, worked out from the dice and every chip that is on. Run when the dice are
  // rolled, and again when a chip arrives afterwards (somebody reacted to the roll before it was accepted).
  function settleRolledTier(state, block) {
    const info = getPowerRollTotal(state, block);
    state.baseTier = P.tierFromTotal(info.total);
    const rolledTier = withTierShift(state, P.shiftTierKey(state.baseTier, info.edgeState.tierShift));
    state.selectedTier = withMinimumTier(state, rolledTier);
    return { ...info, rolledTier };
  }

  // The tier after what holds it up and what holds it down. A cap is taken last: it wins over a floor.
  function withMinimumTier(state, key) {
    const minimum = suggestedMinimumTier(state);
    const raised = minimum && minimum.rank > tierRank(key) ? minimum.key : key;
    const maximum = suggestedMaximumTier(state);
    return maximum && maximum.rank < tierRank(raised) ? maximum.key : raised;
  }
  // One more die for this roll: +1 keeps the best two, -1 the worst two; one of each is an ordinary roll.
  function suggestedExtraDie(state) {
    let net = 0;
    (Array.isArray(state?.rollSuggestions) ? state.rollSuggestions : []).forEach((suggestion) => {
      if (suggestion?.active && suggestion.kind === "dice") net += asInt(suggestion.amount, 1) < 0 ? -1 : 1;
    });
    return Math.sign(net);
  }

  function getActiveRollSuggestionCounts(state) {
    const counts = { edge: 0, bane: 0 };
    const suggestions = Array.isArray(state.rollSuggestions) ? state.rollSuggestions : [];
    suggestions.forEach((suggestion) => {
      if (!suggestion?.active) return;
      const count = Math.max(1, Math.min(2, asInt(suggestion.count, 1)));
      if (suggestion.kind === "edge") counts.edge = Math.min(2, counts.edge + count);
      if (suggestion.kind === "bane") counts.bane = Math.min(2, counts.bane + count);
    });
    return counts;
  }

  function getTotalEdgeBaneCounts(state) {
    const suggested = getActiveRollSuggestionCounts(state);
    const manual = getManualEdgeBaneCounts(state);
    return {
      edge: Math.max(manual.edge, suggested.edge),
      bane: Math.max(manual.bane, suggested.bane),
    };
  }

  function getRollSuggestionLabel(state) {
    const active = (Array.isArray(state.rollSuggestions) ? state.rollSuggestions : [])
      .filter((suggestion) => suggestion?.active)
      .map((suggestion) => suggestion.label);
    // One buff can give an edge and +damage: its name once.
    const names = [...new Set(active)];
    return names.length ? `Suggested: ${names.join(", ")}` : "Suggested: none";
  }

  function resolveTriggerPlacementGroup(state, name) {
    const key = String(name || "").trim().toLowerCase();
    if (!key) return null;
    const payload = state.triggerPayload?.payload && typeof state.triggerPayload.payload === "object"
      ? state.triggerPayload.payload
      : state.triggerPayload || null;
    if (!payload) return null;
    const idsByKey = {
      eventactor: [payload.actorId || payload.placementId || payload.sourceId || payload.targetId || ""],
      triggeractor: [payload.actorId || payload.placementId || payload.sourceId || payload.targetId || ""],
      eventsource: [payload.sourceId || payload.actorId || payload.placementId || ""],
      triggersource: [payload.sourceId || payload.actorId || payload.placementId || ""],
      eventtarget: Array.isArray(payload.targetIds) && payload.targetIds.length
        ? payload.targetIds
        : [payload.targetId || payload.placementId || ""],
      triggertarget: Array.isArray(payload.targetIds) && payload.targetIds.length
        ? payload.targetIds
        : [payload.targetId || payload.placementId || ""],
    };
    if (!Object.prototype.hasOwnProperty.call(idsByKey, key)) return null;
    const ids = idsByKey[key].filter(Boolean);
    if (!ids.length) return [];
    return ids.map((id) => {
      const placement = state.context.getPlacementById?.(id);
      if (placement && typeof placement === "object") return placement;
      const name =
        payload.actorId === id ? payload.actorName :
        payload.sourceId === id ? payload.sourceName :
        payload.targetId === id ? payload.targetName :
        "";
      return { id, name: name || id };
    });
  }

  function setTargetGroup(state, name, tokens) {
    const groupName = name || "primary";
    state.groups[groupName] = Array.isArray(tokens) ? tokens : [];
    state.currentGroup = groupName;
  }

  // ---------- target block ----------

  function titleCaseWord(value) {
    const text = String(value || "").trim();
    if (!text) return "Target";
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function describeTargetCount(block) {
    const count = block?.count;
    const value = count && typeof count === "object" ? asInt(count.value, 1) : asInt(count, 1);
    const upTo = count && typeof count === "object" && count.mode === "upTo";
    if (value > 1) return `${upTo ? "up to " : ""}${value}`;
    return upTo ? "up to one" : "one";
  }

  function effectListContainsKind(effects, kind) {
    if (!Array.isArray(effects)) return false;
    for (const effect of effects) {
      if (!effect || typeof effect !== "object") continue;
      if (effect.kind === kind) return true;
      if (effect.kind === "potency" && (effectListContainsKind(effect.onFail, kind) || effectListContainsKind(effect.onResist, kind))) return true;
      if (effect.kind === "spend" && effectListContainsKind(effect.effects, kind)) return true;
      if (effect.kind === "ifKeyword" || effect.kind === "ifPrompt" || effect.kind === "ifMark" || effect.kind === "ifScopedFlag" || effect.kind === "ifDistance" || effect.kind === "ifZone" || effect.kind === "ifStrained" || effect.kind === "ifTarget" || effect.kind === "ifRoll" || effect.kind === "ifCounter") {
        if (effectListContainsKind(effect.then, kind) || effectListContainsKind(effect.else, kind)) return true;
      }
      if (effect.kind === "aura" && effectListContainsKind(effect.effects, kind)) return true;
    }
    return false;
  }

  function inferTargetPrompt(block, nextBlocks = [], startIndex = -1) {
    // Splash targets ("near") have their own confirm wording.
    if (!block || block.mode !== "token" || block.near) return {};
    const groupName = block.name || "primary";
    for (let index = startIndex + 1; index < nextBlocks.length; index += 1) {
      const candidate = nextBlocks[index];
      if (!candidate || candidate.type !== "effect") continue;
      const targetName = candidate.target || "";
      if ((targetName || "primary") !== groupName) continue;
      if (effectListContainsKind(candidate.effects, "damage")) {
        // A predicate whose name is not a word ("creatureOrObject") is shown in words; the others as they always were.
        const many = block.count?.mode === "all" ? 2 : asInt(block.count && typeof block.count === "object" ? block.count.value : block.count, 1);
        const predicate = titleCaseWord(P.targetPredicateWords(block.predicate || "target", 1));
        const count = describeTargetCount(block);
        return {
          promptTitle: `Pick ${predicate} to Damage`,
          promptText: `Choose ${count} ${P.targetPredicateWords(block.predicate || "target", many)} to damage.`,
        };
      }
      break;
    }
    return {};
  }

  function withTargetPromptDefaults(block, inferred = {}) {
    if (!block || block.type !== "target") return block;
    return {
      ...block,
      promptTitle: block.promptTitle || inferred.promptTitle || "",
      promptText: block.promptText || inferred.promptText || "",
    };
  }

  function showTargetPrompt(state, block) {
    const title = block.promptTitle || "Pick Target";
    const instruction = block.promptText || (
      block.mode === "area"
        ? "Place the area template on the map."
        : "Click a token on the map."
    );
    const host = makeHost(title, state.action.name || "Ability Automation", "target", state.context?.automationAnchor || null);
    host.querySelector("[data-power-roll-body]").innerHTML = `
      <section class="power-roll-runner__section power-roll-runner__section--compact">
        <div class="power-roll-runner__ability">
          <h3>${escapeHtml(state.action.name || "Unnamed Ability")}</h3>
          <p>${escapeHtml(schema.summarizeBlock(block))}</p>
        </div>
      </section>
      <div class="power-roll-runner__inline-actions">
        <p class="power-roll-runner__instruction">${escapeHtml(instruction)}</p>
        ${block.optional ? '<button class="dice-clear-btn" type="button" data-skip-target>Skip</button>' : ""}
        <button class="dice-clear-btn" type="button" data-cancel-automation>Cancel</button>
      </div>
    `;
    return host;
  }

  function getTokenTargetCount(block) {
    const count = block.count;
    if (!count) return 1;
    if (count.mode === "all") return Infinity;
    return Math.max(1, asInt(count.value, 1));
  }

  // The board words its own pick prompt from the predicate's name ("Pick 2 creatureOrObject within range 10.").
  // For a name that is not a word, the same sentence is sent to it in words ("Pick 2 creatures or objects within
  // 10 (1/2)."). Empty for every other predicate: the board's wording for those is left as it was.
  function plainPickPromptText(block, pickNumber, pickTotal) {
    if (!P.hasTargetPredicateWords(block?.predicate)) return "";
    const count = block.count && typeof block.count === "object" ? block.count : null;
    const value = Math.max(1, asInt(count ? count.value : block.count, 1));
    const upTo = count?.mode === "upTo";
    const every = count?.mode === "all";
    const countLabel = every ? "any number of" : value > 1 ? `${upTo ? "up to " : ""}${value}` : upTo ? "up to 1" : "one";
    const distance = block.distance && typeof block.distance === "object" ? block.distance : null;
    const form = String(distance?.form || "").toLowerCase();
    const reach = asInt(distance?.value, 0);
    let rangeText = "";
    if (form === "melee" && reach > 0) rangeText = ` within reach (${reach})`;
    else if (form === "ranged" && reach > 0) rangeText = ` within ${reach}`;
    else if (form === "meleeorranged") rangeText = ` (melee ${reach} or ranged ${asInt(distance.secondary, 0)})`;
    else if (form === "self") rangeText = " (self)";
    else if (form === "burst" && reach > 0) rangeText = ` in ${reach}-burst`;
    else if (form === "aura" && reach > 0) rangeText = ` in ${reach}-aura`;
    const progress = pickTotal > 1 ? ` (${pickNumber}/${pickTotal})` : "";
    return `Pick ${countLabel} ${P.targetPredicateWords(block.predicate, every ? 2 : value)}${rangeText}${progress}.`;
  }

  function getRangeOriginPlacement(state, block) {
    const originName = String(block?.rangeOrigin || "self").trim();
    if (!originName || originName.toLowerCase() === "self") {
      return state.sourcePlacement || null;
    }

    // Area target blocks preserve their selected map footprint separately
    // from the creatures caught in it. Prefer that location when the named
    // group is an area so follow-up ranges start at the chosen space.
    const area = state.areas?.[originName];
    const template = area?.template;
    if (template && typeof template === "object") {
      return {
        id: `automation-area:${originName}`,
        name: originName,
        ...(template.levelId ? { levelId: template.levelId } : {}),
        ...(Number.isFinite(template.flightHeight) ? { flightHeight: template.flightHeight } : {}),
        column: asInt(template.column, 0),
        row: asInt(template.row, 0),
        width: Math.max(1, asInt(template.width, 1)),
        height: Math.max(1, asInt(template.height, 1)),
      };
    }

    // Token picks retain both a lightweight id/name and (on the VTT) a
    // placement snapshot. The first selected member is the deterministic
    // origin when a group contains more than one token.
    const originTarget = getTargetGroup(state, originName)[0];
    if (originTarget) {
      const live = liveTokenFor(state, originTarget);
      if (Number.isFinite(live?.column) && Number.isFinite(live?.row)) return live;
      return originTarget.placement && typeof originTarget.placement === "object"
        ? originTarget.placement
        : originTarget;
    }

    // Old/malformed automations should remain usable. The documented default
    // is the caster, so an unresolved reference degrades to that same default.
    return state.sourcePlacement || null;
  }

  // `oncePer` on a token target block: "the first time on a turn..." (Burning Ash). Already used this turn (round,
  // encounter): no pick and a chat line. Picking anyone uses it. `per: "user"` (default) is once for the user;
  // `per: "target"` once for each creature, and one already hit is left out.
  async function oncePerUsed(state, block, targetId = "") {
    const once = block.oncePer;
    if (!once || typeof state.context.checkScopedFlag !== "function") return false;
    const sourceId = state.sourcePlacement?.id || "";
    const flagTarget = once.per === "target" ? targetId : sourceId;
    if (!sourceId || !flagTarget) return false;
    const result = await state.context.checkScopedFlag({ scope: once.scope || "turn", key: once.key || block.name || "oncePer", sourceId, targetId: flagTarget });
    return Boolean(result?.set);
  }

  async function settleOncePer(state, block) {
    const once = block.oncePer;
    if (!once || typeof state.context.setScopedFlag !== "function") return;
    const sourceId = state.sourcePlacement?.id || "";
    let picked = getTargetGroup(state, block.name).filter((target) => target?.id);
    if (once.per === "target") {
      const fresh = [];
      for (const target of picked) {
        if (await oncePerUsed(state, block, target.id)) {
          await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${target.name || "that creature"} already took it this ${once.scope || "turn"}.` });
        } else fresh.push(target);
      }
      if (fresh.length !== picked.length) setTargetGroup(state, block.name, fresh);
      picked = fresh;
    }
    if (!sourceId || !picked.length) return;
    const flagTargets = once.per === "target" ? picked.map((target) => target.id) : [sourceId];
    for (const targetId of flagTargets) {
      await state.context.setScopedFlag({ scope: once.scope || "turn", key: once.key || block.name || "oncePer", sourceId, targetId });
    }
  }

  async function readActionNumber(state, ref, field) {
    if (!ref || typeof ref !== "object") return { value: asInt(ref, 0), label: "" };
    let ability = ref.source === "abilityRange" ? await state.context.getAbility?.({ placementId: state.sourcePlacement?.id, name: ref.name }) : null;
    if (ability?.name && ability.name.trim().toLowerCase() !== ref.name.trim().toLowerCase()) ability = null;
    if (ability?.automation?.cards?.length) {
      const copy = schema.normalizeAutomation(ability.automation);
      const scope = { ...state, action: ability, automation: copy, executionKeywords: null };
      const modifiers = collectMatchingModifiers(copy, ability, state.context.features, scope);
      if (modifiers.length) applyModifiersInPlace(copy, modifiers, scope);
      const range = copy.cards.find(card => card.type === "target" && card.distance?.form === "ranged")?.distance.value;
      if (Number.isFinite(range)) ability = { ...ability, range: "Ranged " + range };
    }
    const { raw, source } = P.actionNumberSource(ref, { stats: { ...state.sourceTraits, ...state.hero?.stats }, victories: state.hero?.victories,
      level: state.hero?.level, currentResource: state.hero?.resource?.value,
      strongest: ref.name?.toLowerCase() === "strongest" ? state.context.getStrongestAttribute?.() : null,
      ability, roll: state.lastPowerRoll, trigger: state.triggerPayload?.payload || state.triggerPayload });
    const key = JSON.stringify([ref.source, ref.name || ""]);
    state.numberRulings ??= new Map();
    let number = raw == null || String(raw).trim() === "" ? (state.numberRulings.get(key) ?? NaN) : Number(raw);
    while (!Number.isSafeInteger(number)) {
      const question = field + " needs " + source + ". Enter a whole number for this use.";
      const answer = state.context.askActionNumber ? await state.context.askActionNumber(question) : window.prompt(question);
      if (answer == null) { state.aborted = true; return { value: 0, label: "" }; }
      number = String(answer).trim() ? Number(answer) : NaN;
      if (Number.isSafeInteger(number)) state.numberRulings.set(key, number);
    }
    const value = P.adjustActionNumber(ref, number);
    return { value, label: field + " " + value + " from " + source + " (" + number + ")" };
  }

  async function eligibleTarget(state, block, target, manuallyPicked) {
    if (!block.eligible?.length) return true;
    const token = liveTokenFor(state, target) || {};
    const caster = liveTokenFor(state, state.sourcePlacement) || {};
    const facts = await state.context.getTargetFacts?.(target.id) || {};
    const team = token.combatTeam || token.team;
    const casterTeam = caster.combatTeam || caster.team;
    const kind = facts.kind || token.entityKind || (token.monster || token.characterId ? "creature" : null);
    const results = block.eligible.map(rule => {
      const tests = [];
      if (rule.kind) tests.push(kind ? kind === rule.kind : null);
      if (rule.grounded) tests.push(!["fly", "hover"].includes(token.movementMode) && !(token.flightHeight > 0));
      if (rule.relation === "self") tests.push(token.id === caster.id);
      else if (rule.relation) tests.push(team && casterTeam ? (rule.relation === "enemy" ? team !== casterTeam : team === casterTeam) : null);
      if (rule.maxSizeFrom) {
        const raw = state.hero?.stats?.[rule.maxSizeFrom.attribute.toLowerCase()];
        const size = tokenSizeRank(token);
        const rank = sizeRank(raw, "max");
        tests.push(raw == null || rank == null || size == null ? null : Number(raw) >= rule.maxSizeFrom.minimum && size <= rank);
      }
      if (rule.casterSizeOrSmaller) tests.push(checkTargetFacts(state, { sizeVsSelf: "sameOrSmaller" }, token));
      if (rule.condition) tests.push(token.conditions || token.condition ? checkTargetFacts(state, { condition: [rule.condition] }, token) : null);
      if (rule.role) {
        const role = token.monster?.role || token.role;
        tests.push(role ? String(role).toLowerCase() === rule.role : null);
      }
      return tests.includes(false) ? false : tests.includes(null) ? null : true;
    });
    if (results.includes(true)) return true;
    const unknown = results.includes(null);
    if (!unknown && !manuallyPicked) return false;
    return askAutomationPrompt(state, { question: (target.name || "This target") + (unknown
      ? " has incomplete targeting information. Include it for this use?" : " falls outside this ability’s targeting rules. Include it anyway?"),
      yesLabel: "Include", noLabel: "Skip" }, [target]);
  }

  async function runTargetBlock(state, blockAsWritten) {
    // "Tier 1: one target; tier 2: two; tier 3: three": a target card after the roll, its count set by the tier.
    let block = blockAsWritten;
    const byTier = Array.isArray(block.count?.byTier) ? block.count.byTier : null;
    if (byTier) {
      const rank = Math.max(1, P.TIER_KEYS.indexOf(state.lastPowerRoll?.tier || state.selectedTier || "") + 1);
      const value = asInt(byTier[rank - 1], 0);
      if (value <= 0) { setTargetGroup(state, block.name || "primary", []); return; }
      block = { ...block, count: { ...block.count, value } };
    }
    const labels = [];
    for (const [section, key, title] of [["distance", "value", "Range"], ["distance", "within", "Within"], ["count", "value", "Target count"]]) {
      const ref = block[section]?.[key];
      if (!ref || typeof ref !== "object") continue;
      const result = await readActionNumber(state, ref, title);
      if (state.aborted) return;
      block = { ...block, [section]: { ...block[section], [key]: result.value } };
      labels.push(result.label);
      if (section === "count" && result.value === 0 && block.count.mode !== "all") {
        // Said in chat, never in silence: the cards after this one still run (a roll still opens its window).
        await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${result.label}, so no targets were picked.` });
        setTargetGroup(state, block.name, []);
        return;
      }
    }
    if (labels.length) block = { ...block, promptText: [block.promptText, ...labels].filter(Boolean).join(" · ") };
    if (block.oncePer && block.oncePer.per !== "target" && await oncePerUsed(state, block)) {
      await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${block.promptTitle || block.name || "this"} was already used this ${block.oncePer.scope || "turn"}.` });
      setTargetGroup(state, block.name, []);
      return;
    }
    await pickTargetBlock(state, block);
    if (block.oncePer && !state.aborted) await settleOncePer(state, block);
  }

  async function pickTargetBlock(state, block) {
    const maintainedTargets = state.action?._maintainRerun && state.automation?.maintenance?.mode === "targets" && !state.presetTargetsUsed && block.mode === "token" ? state.presetTargetIds : null;
    const desired = maintainedTargets?.length || getTokenTargetCount(block);
    const upTo = block.count?.mode === "upTo";
    // The board already owns the multi-pick/Done prompt and its cancellation.
    const useBoardOnlyPrompt = block.mode === "token" && Boolean(block.near || block.promptTitle || block.promptText || block.optional || upTo || desired > 1);
    const host = useBoardOnlyPrompt ? null : showTargetPrompt(state, block);
    const finish = () => removeRunnerHost(host);

    const cancelPromise = new Promise((resolve) => {
      if (!host) return;
      const onCancel = (event) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("[data-cancel-automation]")) {
          host.removeEventListener("click", onCancel);
          resolve({ canceled: true });
        }
      };
      host.addEventListener("click", onCancel);
      host.addEventListener("automation-cancel", () => resolve({ canceled: true }));
    });

    const skipPromise = block.optional
      ? new Promise((resolve) => {
          if (!host) return;
          const onSkip = (event) => {
            const target = event.target instanceof Element ? event.target : null;
            if (target?.closest("[data-skip-target]")) {
              host.removeEventListener("click", onSkip);
              resolve({ skipped: true });
            }
          };
          host.addEventListener("click", onSkip);
        })
      : new Promise(() => {});

    try {
      if (block.mode === "area") {
        if (typeof state.context.selectAreaTarget !== "function") {
          throw new Error("Area targeting is not available.");
        }
        const result = await Promise.race([
          state.context.selectAreaTarget({
            ...block,
            // The board's existing filter reads `creature` (legacy v2 field). Send
            // both shapes so v3 `predicate` and v2 `creature` both work.
            creature: block.predicate,
            affects: block.predicate,
            sourcePlacement: getRangeOriginPlacement(state, block),
            ...(block.wallRule ? { wallCasterId: state.sourcePlacement?.id, wallAbilityName: state.action?.name } : {}),
          }),
          skipPromise,
          cancelPromise,
        ]);
        if (result?.canceled) {
          state.context.cancelAreaSelection?.();
          state.aborted = true;
          return;
        }
        if (result?.skipped) {
          state.context.cancelAreaSelection?.();
          if (state.followUp || state.context.actionPayer) state.aborted = true;
          setTargetGroup(state, block.name, []);
          return;
        }
        const tokens = [];
        for (const candidate of result?.targets || []) {
          if (await eligibleTarget(state, block, candidate, false)) tokens.push(candidate);
          if (state.aborted) return;
        }
        if (!state.followUp && !state.copyStrike && !block.preparesChoice) markCommitted(state);
        setTargetGroup(state, block.name, tokens);
        fireTargetedEvents(state, tokens);
        // Persist the placed template area so a later `persistent` block in
        // the same automation can reuse the same cells when registering the
        // zone with the board. Schema's target block carries the shape
        // metadata (shape, size, length, etc.); the result.template carries
        // the placed position.
        if (result?.template && typeof result.template === "object") {
          if (!state.areas) state.areas = {};
          const areaKey = block.name || "primary";
          state.areas[areaKey] = {
            template: { ...result.template },
            shape: block.shape || "cube",
            size: block.size || 0,
            width: block.width || 0,
            height: block.height || 0,
            length: block.length || 0,
            predicate: block.predicate || block.creature || block.affects || "creature",
            blockName: areaKey,
            blockId: block.id || "",
          };
          state.currentArea = areaKey;
        }
        return;
      }

      if (typeof state.context.selectTarget !== "function") {
        throw new Error("Target selection is not available.");
      }

      if (block.near) {
        await runNearTargetPick(state, block, cancelPromise);
        return;
      }

      const rangeOriginPlacement = getRangeOriginPlacement(state, block);
      // A maintained persistent ability used again goes to the creatures carrying its marking (November 11, 2026):
      // the first creature-picking card of the run is handed them, and the board picks them with its usual range
      // warning (never a refusal). Later cards, and picks past them, are made by hand.
      const autoPickTargetIds = Array.isArray(state.presetTargetIds) && state.presetTargetIds.length && !state.presetTargetsUsed
        ? state.presetTargetIds.slice()
        : [];
      if (autoPickTargetIds.length) state.presetTargetsUsed = true;
      const selected = [];
      const seen = new Set();
      const excludedIds = new Set(
        (block.excludeGroups || [])
          .flatMap((groupName) => getTargetGroup(state, groupName))
          .map((target) => target?.id)
          .filter(Boolean)
      );

      for (let pickIndex = 0; pickIndex < desired; pickIndex += 1) {
        const showPrompt = Boolean(block.promptTitle || block.promptText || block.optional || upTo || desired > 1);
        const pickTotal = Number.isFinite(desired) ? desired : 0;
        // Only where the board's prompt is already shown and the card has no wording of its own.
        const plainText = showPrompt && !block.promptText ? plainPickPromptText(block, pickIndex + 1, pickTotal) : "";
        const promptConfig = {
          ...block,
          ...(plainText ? { promptText: plainText } : {}),
          // Send predicate under the v2 field name the board still reads.
          creature: block.predicate,
          affects: block.predicate,
          pickIndex: pickIndex + 1,
          pickTotal,
          // Multi-pick flows need the board prompt even when authors did not
          // provide custom wording; that prompt owns the early Done button.
          showPrompt,
          // "Done" finishes early with the targets picked so far without
          // cancelling the ability. Always offer it once at least one target
          // is locked in, so a multi-target ability can hit a single target.
          allowDone: upTo || selected.length > 0,
          // Pre-suggested target (e.g. the mover that triggered an
          // opp-attack). Picker pulses this token red but the player can
          // still click anyone.
          suggestedTargetId: state.suggestedTargetId || "",
          ...(autoPickTargetIds.length ? { autoPickTargetIds } : {}),
          // Source token/location used only by the advisory reach/range box.
          // It defaults to the caster, but rangeOrigin can reference an
          // earlier token target group or placed area.
          sourcePlacement: rangeOriginPlacement,
          excludeTargetIds: [...excludedIds, ...seen],
        };
        const result = await Promise.race([
          state.context.selectTarget(promptConfig),
          skipPromise,
          cancelPromise,
        ]);
        if (result?.canceled) {
          state.context.cancelTargetSelection?.();
          state.aborted = true;
          return;
        }
        if (result?.skipped || result?.done) {
          state.context.cancelTargetSelection?.();
          break;
        }
        if (result?.id && !seen.has(result.id) && !excludedIds.has(result.id)) {
          if (!await eligibleTarget(state, block, result, true)) {
            if (state.aborted) return;
            if (autoPickTargetIds[pickIndex] === result.id) autoPickTargetIds[pickIndex] = null;
            pickIndex -= 1;
            continue;
          }
          seen.add(result.id);
          selected.push(result);
          if (!state.followUp && !state.copyStrike && !block.preparesChoice && !block.extraCost) markCommitted(state);
        }
        // Count "all"/"each": picking goes on until Done.
      }
      if ((state.followUp || state.context.actionPayer) && !block.optional && !selected.length) { state.aborted = true; return; }
      if (block.extraCost && selected.length > block.extraCost.after) {
        const count = selected.length - block.extraCost.after;
        const payment = await payOptionCost(state, { ...block.extraCost, amount: count * block.extraCost.amount }, count + " extra target(s)");
        if (!payment) return;
      }
      setTargetGroup(state, block.name, selected);
      // The creatures picked one by one (not those caught in an area): a maintained persistent ability is marked on them.
      state.pickedTokenTargetIds = [...new Set([...(state.pickedTokenTargetIds || []), ...selected.map((target) => target?.id).filter(Boolean)])];
      fireTargetedEvents(state, selected);
    } catch (error) {
      if (block.mode === "area") state.context.cancelAreaSelection?.();
      else state.context.cancelTargetSelection?.();
      throw error;
    } finally {
      finish();
    }
  }

  // ---------- splash targets (target block "near") ----------
  //
  // "Each enemy adjacent to the target also takes 3 damage": every creature that fits is pre-picked and pulses on
  // the board; the user clicks a token to add or remove it, then Done. Nobody fits: nothing to confirm.

  function tokenTeam(token) {
    const raw = String(token?.combatTeam ?? token?.team ?? token?.tags?.team ?? token?.faction ?? "").trim().toLowerCase();
    return raw === "enemy" ? "enemy" : "ally";
  }

  function nearPredicateFits(predicate, candidate, casterTeam, casterId) {
    const team = tokenTeam(candidate);
    switch (predicate) {
      case "enemy": return team !== casterTeam;
      case "ally": return team === casterTeam && candidate.id !== casterId;
      case "selfOrAlly":
      case "selfAndAlly": return team === casterTeam;
      default: return true;
    }
  }

  // `near: { teleport: true }`: the creatures within `within` squares of the square this ability's last teleport
  // left OR the square it landed in (Burning Ash: "teleport away from or into a space adjacent to an enemy"). Where
  // it landed is measured by the board (floor heights count); where it left, square by square on that floor.
  // No teleport made: nobody.
  async function teleportNearCandidates(state, block) {
    const near = block.near || {};
    const hop = state.lastTeleport;
    if (!hop || typeof state.context.getActiveScenePlacements !== "function") return { anchors: [], candidates: [] };
    const anchors = [{ id: hop.id, name: hop.name || "" }];
    const casterId = state.sourcePlacement?.id || "";
    const casterTeam = tokenTeam(liveTokenFor(state, state.sourcePlacement));
    const within = Math.max(0, asInt(near.within, 1));
    const placements = (await state.context.getActiveScenePlacements()) || [];
    const candidates = [];
    for (const placement of placements) {
      if (!placement?.id || placement.hidden || placement.id === hop.id) continue;
      if (placement.id === casterId && !near.includeSelf) continue;
      if (!nearPredicateFits(block.predicate || "creature", placement, casterTeam, casterId)) continue;
      const column = Number(placement.column);
      const row = Number(placement.row);
      if (!Number.isFinite(column) || !Number.isFinite(row)) continue;
      const spot = { column, row, width: Math.max(1, Number(placement.width) || 1), height: Math.max(1, Number(placement.height) || 1), levelId: placement.levelId || "level-0" };
      const landed = typeof state.context.getDistanceBetween === "function"
        ? await state.context.getDistanceBetween(hop.id, placement.id)
        : planarSquaresBetween(hop.to, spot);
      const leftNearby = near.teleport === true && planarSquaresBetween(hop.from, spot) <= within;
      if (leftNearby || (Number.isFinite(landed) && landed <= within)) {
        candidates.push({ id: placement.id, name: placement.name || placement.label || "Creature", placement });
      }
    }
    return { anchors, candidates };
  }

  async function nearCandidates(state, block) {
    const near = block.near || {};
    if (near.teleport) return teleportNearCandidates(state, block);
    const anchors = getTargetGroup(state, near.group || "primary").filter((item) => item && item.id);
    if (!anchors.length || typeof state.context.getActiveScenePlacements !== "function" || typeof state.context.getDistanceBetween !== "function") {
      return { anchors, candidates: [] };
    }
    const anchorIds = new Set(anchors.map((item) => item.id));
    const casterId = state.sourcePlacement?.id || "";
    const casterTeam = tokenTeam(liveTokenFor(state, state.sourcePlacement));
    const within = Math.max(0, asInt(near.within, 1));
    const placements = (await state.context.getActiveScenePlacements()) || [];
    const candidates = [];
    for (const placement of placements) {
      if (!placement?.id || anchorIds.has(placement.id) || placement.hidden) continue;
      if (placement.id === casterId && !near.includeSelf) continue;
      if (!nearPredicateFits(block.predicate || "creature", placement, casterTeam, casterId)) continue;
      let close = false;
      for (const anchor of anchors) {
        const squares = await state.context.getDistanceBetween(anchor.id, placement.id);
        if (Number.isFinite(squares) && squares <= within) { close = true; break; }
      }
      if (close) candidates.push({ id: placement.id, name: placement.name || placement.label || "Creature", placement });
    }
    return { anchors, candidates };
  }

  // How many creatures fit `spec` around `center` (or among the ability's targets). Returns null when the board
  // can't tell (no scene list or distances). `report.unmeasured` is set when the board could not say how far one
  // that fits is: it is not counted, and a check that asks the user when unsure (ifTarget `nearby`) then asks.
  async function countCreatures(state, spec, center, targets = [], report = {}) {
    const casterId = state.sourcePlacement?.id || "";
    const casterTeam = tokenTeam(liveTokenFor(state, state.sourcePlacement));
    const sided = spec.predicate === "ally" || spec.predicate === "enemy";
    const fits = (token) => {
      if (!token?.id || token.hidden) return false;
      if (!nearPredicateFits(spec.predicate || "creature", token, casterTeam, casterId)) return false;
      // An object is nobody's ally and nobody's enemy (Brandon, November 27, 2026: "Crates are counting as allies?").
      if (sided && typeof state.context.getTargetFacts === "function" && state.context.getTargetFacts(token.id)?.kind === "object") return false;
      if (spec.keyword && spec.keyword.length) {
        const words = tokenKindWords(token);
        if (!spec.keyword.some((word) => word.split(/\s+/).every((part) => words.has(part)))) return false;
      }
      const facts = {};
      if (spec.condition) facts.condition = spec.condition;
      if (spec.stamina) facts.stamina = spec.stamina;
      if (Object.keys(facts).length && checkTargetFacts(state, facts, token) !== true) return false;
      return true;
    };
    let count = 0;
    if (spec.in === "targets") {
      count = (targets || []).map((target) => liveTokenFor(state, target)).filter(fits).length;
    } else {
      if (!center?.id || typeof state.context.getActiveScenePlacements !== "function" || typeof state.context.getDistanceBetween !== "function") return null;
      const placements = (await state.context.getActiveScenePlacements()) || [];
      for (const token of placements) {
        if (token?.id === center.id) continue;
        if (token?.id === casterId && !spec.includeSelf) continue;
        if (!fits(token)) continue;
        const measured = await state.context.getDistanceBetween(center.id, token.id);
        // No answer is not "0 squares away".
        if (measured === null || measured === undefined || measured === "") { report.unmeasured = true; continue; }
        const squares = Number(measured);
        if (Number.isFinite(squares) && squares <= Math.max(0, asInt(spec.within, 1))) count += 1;
      }
    }
    if (spec.max !== undefined) count = Math.min(count, spec.max);
    return count;
  }

  async function countAmountFor(state, amountFrom, target, targets) {
    const center = amountFrom.around === "self" ? state.sourcePlacement : target;
    const count = await countCreatures(state, amountFrom, center, targets);
    return { count: count ?? 0, extra: scaleTriggerValue(count ?? 0, amountFrom) };
  }

  async function runNearTargetPick(state, block, cancelPromise) {
    const found = await nearCandidates(state, block);
    const anchors = found.anchors;
    const candidates = [];
    for (const candidate of found.candidates) {
      if (!(await oncePerUsed(state, block, candidate.id)) && await eligibleTarget(state, block, candidate, false)) candidates.push(candidate);
      if (state.aborted) return;
    }
    const label = state.action.name || "Ability";
    if (!candidates.length) {
      const where = anchors.map((item) => item.name || "the target").join(", ") || "the target";
      const message = !block.near?.teleport
        ? `nobody fits near ${where}.`
        : state.lastTeleport
          ? `nobody fits next to where ${where} teleported from or to.`
          : "no teleport was made, so nobody is next to one.";
      await postChat(state.context, { message: `${state.heroName} - ${label}: ${message}` });
      setTargetGroup(state, block.name, []);
      return;
    }
    // `near.max`: at most that many. No more fit than that: all pre-picked. More fit: none pre-picked, the user picks;
    // a click past the limit replaces the first pick. Burning Ash is max 1 (Brandon, November 11, 2026: "read the
    // ability and do what it says": "that enemy", one).
    const max = Number.isFinite(block.near?.max) && block.near.max > 0 ? block.near.max : Infinity;
    const tooMany = candidates.length > max;
    const selected = new Map(tooMany ? [] : candidates.map((item) => [item.id, item]));
    // Nothing to choose and the block says not to ask (near.confirm false): they are the targets. The effect that
    // follows shows on the board and in chat, so the user still sees what happened (Burning Ash with one enemy next
    // to the teleport: "that enemy takes fire damage", no choice to make).
    if (!tooMany && block.near?.confirm === false) {
      setTargetGroup(state, block.name, [...selected.values()]);
      return;
    }
    const choose = tooMany ? ` ${candidates.length} fit: pick ${max}.` : "";
    for (;;) {
      const result = await Promise.race([
        state.context.selectTarget({
          ...block,
          creature: block.predicate,
          affects: block.predicate,
          showPrompt: true,
          allowDone: true,
          preselectedIds: [...selected.keys()],
          promptTitle: block.promptTitle || "Confirm the targets",
          promptText: `${block.promptText || `${selected.size} picked. Click a token to add or remove it, then Done.`}${choose}`,
        }),
        cancelPromise,
      ]);
      if (result?.canceled) {
        state.context.cancelTargetSelection?.();
        state.aborted = true;
        return;
      }
      if (result?.skipped || result?.done || !result?.id) {
        state.context.cancelTargetSelection?.();
        break;
      }
      if (selected.has(result.id)) selected.delete(result.id);
      else {
        if (!await eligibleTarget(state, block, result, true)) {
          if (state.aborted) return;
          continue;
        }
        if (selected.size >= max) selected.delete(selected.keys().next().value);
        selected.set(result.id, result);
      }
    }
    setTargetGroup(state, block.name, [...selected.values()]);
  }

  // ---------- power roll block ----------

  function renderTierCards(block, selectedTier, hasRolled, state) {
    const tiers = block.tiers || {};
    const ctx = state ? buildResolveCtx(state) : null;
    return P.TIER_KEYS.map((key) => {
      const tier = tiers[key] || { effects: [] };
      const text = (tier.effects || [])
        .map((eff) => (ctx && P.describeEffectResolved ? P.describeEffectResolved(eff, ctx) : P.describeEffect(eff)))
        .filter(Boolean)
        .join(" | ") || "No effects";
      return `
        <button
          class="power-roll-runner__tier ${selectedTier === key ? "power-roll-runner__tier--selected" : ""}"
          type="button"
          data-select-tier="${key}"
          ${hasRolled ? "" : "disabled"}
        >
          <span class="power-roll-runner__tier-range">${P.tierLabel(key)}</span>
          <span class="power-roll-runner__tier-body">${escapeHtml(text)}</span>
        </button>
      `;
    }).join("");
  }

  // A power roll card's own `bonuses`: each one whose `when` holds for a target of this roll (or for the user, with
  // "who": "self") becomes a lit chip like the board's own suggestions. When the board cannot tell, the chip is there
  // unlit, for the user to switch on. A "nearby" count is asked of the board in the background and used once known.
  function cardRollBonusSuggestions(state, block, targetGroup) {
    const list = Array.isArray(block?.bonuses) ? block.bonuses : [];
    if (!list.length) return [];
    if (!state.cardBonusNearby) state.cardBonusNearby = new Map();
    const out = [];
    list.forEach((bonus, index) => {
      const test = bonus.when || null;
      let verdict = true;
      if (test) {
        const subjects = test.who === "self"
          ? [state.sourcePlacement].filter((item) => item && item.id)
          : (targetGroup || []).filter((item) => item && item.id);
        verdict = false;
        for (const subject of subjects) {
          let result = checkTargetFacts(state, test, subject);
          if (result !== false && test.nearby) {
            const key = `${block.id}|${index}|${subject.id}`;
            Promise.resolve(checkNearbyFacts(state, test, subject))
              .then((near) => { state.cardBonusNearby.set(key, near); }, () => {});
            const near = state.cardBonusNearby.has(key) ? state.cardBonusNearby.get(key) : null;
            result = near === false ? false : near === null || result === null ? null : true;
          }
          if (result === true) { verdict = true; break; }
          if (result === null) verdict = null;
        }
      }
      if (verdict === false) return;
      const base = { label: bonus.label || "Bonus", active: verdict === true, reason: test ? P.describeTargetTest(test, state.heroName) : "" };
      const id = `card-bonus-${block.id || "roll"}-${index}`;
      if (bonus.modifier) {
        out.push({ ...base, id: `${id}-roll`, kind: /bane/i.test(bonus.modifier) ? "bane" : "edge", count: /^double/i.test(bonus.modifier) ? 2 : 1 });
      }
      if (bonus.tier) out.push({ ...base, id: `${id}-tier`, kind: "tier", amount: bonus.tier });
      if (bonus.damage) out.push({ ...base, id: `${id}-damage`, kind: "damage", amount: bonus.damage });
      if (bonus.potency) out.push({ ...base, id: `${id}-potency`, kind: "potency", amount: bonus.potency });
    });
    return out;
  }

  function refreshPowerRollSuggestions(state, block, targetGroup = getTargetGroup(state, block.target)) {
    const boardCallback = state?.context?.getPowerRollSuggestions;
    const hasCardBonuses = Array.isArray(block?.bonuses) && block.bonuses.length > 0;
    if (typeof boardCallback !== "function" && !hasCardBonuses) {
      state.rollSuggestions = [];
      return;
    }
    const callback = (payload) => [
      ...(typeof boardCallback === "function" ? (boardCallback(payload) || []) : []),
      ...cardRollBonusSuggestions(state, block, targetGroup),
      ...strikeBaneSuggestions(state, targetGroup),
    ];
    const payload = {
      actorId: state.sourcePlacement?.id || "",
      sourceId: state.sourcePlacement?.id || "",
      action: state.action || {},
      actionId: state.action?.id || "",
      actionName: state.action?.name || "",
      actionKind: getActionKind(state),
      keywords: getAbilityKeywords(state),
      range: state.action?.range || "",
      attribute: block.attribute || "",
      skill: block.skill || "",
      resistanceTest: block.resistanceTest === true,
      rollEvent: block.rollEvent === "abilityTest" ? "abilityTest" : "powerRoll",
      targets: targetGroup.map((target) => ({ id: target?.id || "", name: target?.name || "" })).filter((target) => target.id),
      targetIds: targetGroup.map((target) => target?.id).filter(Boolean),
      dealsDamage: Object.values(block.tiers || {}).some((tier) => (tier?.effects || []).some((effect) => effect?.kind === "damage")),
    };
    try {
      const contextKey = JSON.stringify([payload.actorId, payload.actionId, block.id,
        payload.rollEvent, payload.attribute, payload.skill, [...payload.targetIds].sort()]);
      if (state.rollSuggestionContext !== contextKey) {
        state.rollSuggestionContext = contextKey;
        state.rollSuggestionOverrides = new Map();
      }
      const next = callback(payload);
      state.rollSuggestions = (Array.isArray(next) ? next : [])
        .map(normalizeRollSuggestion)
        .filter(Boolean)
        .map((suggestion) => {
          if (state.rollSuggestionOverrides.has(suggestion.id)) {
            suggestion.active = state.rollSuggestionOverrides.get(suggestion.id);
          }
          return suggestion;
        });
    } catch (err) {
      console.warn("[AbilityAutomationRunner] roll suggestions failed", err);
      state.rollSuggestions = [];
    }
  }

  function setRollSuggestionActive(state, suggestion, active) {
    suggestion.active = active;
    if (!state.rollSuggestionOverrides) state.rollSuggestionOverrides = new Map();
    state.rollSuggestionOverrides.set(suggestion.id, active);
  }

  function watchPowerRollSuggestions(host, state, block, render) {
    let stopped = false;
    let timer;
    const tick = () => {
      if (stopped) return;
      if (!host.isConnected) { stopped = true; return; }
      if (!state.roll) {
        const snapshot = () => JSON.stringify([state.rollSuggestions, ...(state.rollTargets || []).map(row => row.rollSuggestions)]);
        const previous = snapshot();
        refreshRollTargets(state, block);
        if (previous !== snapshot()) render(host, state, block);
      } else {
        // The dice are on the table and not accepted yet: somebody may react to the roll ("rollMade"). A chip that
        // was not there when the dice were rolled is taken in, and the tier is worked out again.
        // The chips the roll was made with stay as they are; only one that was not there is added.
        const arrived = [state, ...(state.rollTargets || [])].flatMap((holder, index) => {
          const known = new Set((holder.rollSuggestions || []).map((suggestion) => `${suggestion.kind}|${suggestion.label}`));
          const probe = { ...holder };
          if (index === 0) refreshPowerRollSuggestions(probe, block); else refreshPowerRollSuggestions(probe, block, [holder.target]);
          const fresh = (probe.rollSuggestions || []).filter((suggestion) => suggestion.active && !known.has(`${suggestion.kind}|${suggestion.label}`));
          if (fresh.length) holder.rollSuggestions = [...(holder.rollSuggestions || []), ...fresh];
          return fresh;
        });
        if (arrived.length) {
          const was = state.selectedTier;
          (state.rollTargets || []).forEach((row) => { row.tierOverride = null; });
          const settled = settleRolledTier(state, block);
          const names = Array.from(new Set(arrived.map((suggestion) => suggestion.label))).join(", ");
          state.resultText = `${names} changed the roll: ${settled.total}, ${P.tierLabel(state.selectedTier)}${was && was !== state.selectedTier ? ` (it was ${P.tierLabel(was)})` : ""}.`;
          postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${state.resultText}` });
          render(host, state, block);
        }
      }
      timer = window.setTimeout(tick, 1000);
    };
    timer = window.setTimeout(tick, 1000);
    return () => { stopped = true; window.clearTimeout(timer); };
  }

  function renderRollSuggestionButtons(state, manualEdgeState = null) {
    const suggestions = Array.isArray(state.rollSuggestions) ? state.rollSuggestions : [];
    const chips = suggestions.map((suggestion) => {
      const count = Math.max(1, Math.min(2, asInt(suggestion.count, 1)));
      const icon = suggestion.kind === "tier"
        ? `Tier ${asInt(suggestion.amount, 3)}`
        : suggestion.kind === "tiercap"
        ? `Tier ${asInt(suggestion.amount, 2)} at most`
        : suggestion.kind === "tiershift"
        ? `Tier ${asInt(suggestion.amount, 1) < 0 ? "−" : "+"}${Math.abs(asInt(suggestion.amount, 1))}`
        : suggestion.kind === "dice"
        ? (asInt(suggestion.amount, 1) < 0 ? "3 dice, worst 2" : "3 dice, best 2")
        : suggestion.kind === "damage"
        ? `${asInt(suggestion.amount, 0) < 0 ? "-" : "+"}${Math.abs(asInt(suggestion.amount, 0))} dmg`
        : suggestion.kind === "potency"
          ? `${asInt(suggestion.amount, 0) < 0 ? "-" : "+"}${Math.abs(asInt(suggestion.amount, 0))} potency`
          : suggestion.kind === "edge"
            ? (count > 1 ? "▲▲" : "▲")
            : (count > 1 ? "▼▼" : "▼");
      const tone = suggestion.kind === "bane" ? "b" : "e";
      return `
        <button
          class="power-roll-runner__suggestion pr5-chip pr5-chip--${tone} ${suggestion.active ? "power-roll-runner__suggestion--active is-on" : ""}"
          type="button"
          data-power-roll-suggestion-toggle="${escapeHtml(suggestion.id)}"
          data-suggestion-kind="${escapeHtml(suggestion.kind)}"
          aria-pressed="${suggestion.active ? "true" : "false"}"
          title="${escapeHtml(suggestion.reason || suggestion.label)}"
        >${escapeHtml(icon)} ${escapeHtml(suggestion.label)}</button>
      `;
    }).join("");
    const manual = manualEdgeState || getEdgeState(state.edgeCount, state.baneCount);
    const manualChip = (kind, count, label) => {
      const active = edgeControlIsActive(manual, kind, count);
      const attribute = kind === "edge" ? "data-power-roll-edge-adjust" : "data-power-roll-bane-adjust";
      return `<button class="pr5-chip pr5-chip--${kind === "edge" ? "e" : "b"} ${active ? "is-on" : ""}" type="button" ${attribute}="${count}" aria-pressed="${active ? "true" : "false"}">${label}</button>`;
    };
    const manualOpen = Boolean(state.showManualEdges) || manual.edge > 0 || manual.bane > 0;
    return `
      <div class="power-roll-runner__suggestions pr5-chips">
        ${chips}
        <button class="pr5-chip pr5-chip--add ${manualOpen ? "is-open" : ""}" type="button" data-power-roll-manual-toggle aria-expanded="${manualOpen ? "true" : "false"}" title="Add an edge or bane yourself">+</button>
      </div>
      <div class="pr5-chips pr5-chips--manual" ${manualOpen ? "" : "hidden"}>
        ${manualChip("edge", 1, "▲ Edge")}${manualChip("edge", 2, "▲▲ Double edge")}${manualChip("bane", 1, "▼ Bane")}${manualChip("bane", 2, "▼▼ Double bane")}
      </div>`;
  }

  function getPowerRollTotal(state, block) {
    // flatBonus (monster-style literal) takes priority over attribute lookup.
    // When flatBonus is set, attribute is only a label for display.
    const hasFlat = block && typeof block.flatBonus === "number" && Number.isFinite(block.flatBonus);
    const resolved = hasFlat
      ? { attribute: typeof block.attribute === "string" ? block.attribute : "Flat", bonus: asInt(block.flatBonus, 0) }
      : resolveAttribute(state, block.attribute);
    const attributeBonus = resolved.bonus;
    const skillState = resolveAbilityTestSkill(state, block);
    const skillBonus = asInt(skillState.bonus, 0);
    const bonus = asInt(block.bonus);
    const manualBonus = asInt(state.manualBonus);
    const edgeBaneCounts = getTotalEdgeBaneCounts(state);
    const edgeState = getEdgeState(edgeBaneCounts.edge, edgeBaneCounts.bane);
    const total = state.roll
      ? state.roll.total + attributeBonus + skillBonus + bonus + manualBonus + edgeState.bonus
      : null;
    return {
      total,
      attribute: resolved.attribute,
      attributeBonus,
      skill: skillState.skill,
      skillBonus,
      bonus,
      manualBonus,
      edgeState,
    };
  }

  function getAvailableSurges(state) {
    if (state?.hero && Object.prototype.hasOwnProperty.call(state.hero, "surges")) {
      return Math.max(0, asInt(state.hero.surges, 0));
    }
    return Math.max(0, asInt(state?.sourceTraits?.surges, 0));
  }

  async function refreshPowerRollSurges(state) {
    if (typeof state?.context?.getSurges !== "function") return getAvailableSurges(state);
    try {
      const result = await state.context.getSurges({
        placementId: state.sourcePlacement?.id || "",
        abilityName: state.action?.name || "Ability",
      });
      const current = Number.isFinite(result)
        ? result
        : Number.isFinite(result?.current)
          ? result.current
          : Number.isFinite(result?.surges)
            ? result.surges
            : null;
      if (current !== null && state.hero && typeof state.hero === "object") {
        state.hero.surges = Math.max(0, asInt(current, 0));
      }
    } catch (error) {
      console.warn("[AbilityAutomationRunner] failed to refresh surges", error);
    }
    return getAvailableSurges(state);
  }

  function surgeDamagePerSpend(state) {
    const bonus = state.context?.getStrongestAttribute?.()?.bonus;
    if (Number.isFinite(Number(bonus))) return Math.max(0, asInt(bonus, 0));
    return Math.max(0, ...["might", "agility", "reason", "intuition", "presence"].map(key => asInt(state.hero?.stats?.[key], 0)));
  }

  function canUsePowerRollSurges(block) {
    return block?.rollEvent !== "abilityTest";
  }

  function clampPowerRollSurges(state, block) {
    if (!canUsePowerRollSurges(block)) {
      state.powerRollSurges = 0;
      return 0;
    }
    const available = getAvailableSurges(state);
    state.powerRollSurges = Math.max(0, Math.min(3, available, asInt(state.powerRollSurges, 0)));
    return state.powerRollSurges;
  }

  // Surges: a small pill (they are not used often). Hidden when the roller has none to spend.
  function renderPowerRollSurgeControls(state, block) {
    if (!canUsePowerRollSurges(block)) return "";
    const available = getAvailableSurges(state);
    const count = clampPowerRollSurges(state, block);
    const hasAvailableSurges = available > 0;
    const hasArmedSurges = count > 0;
    if (!hasAvailableSurges && !hasArmedSurges) return "";
    const per = surgeDamagePerSpend(state);
    const disabledMinus = count <= 0 ? "disabled" : "";
    const disabledPlus = count >= Math.min(3, available) ? "disabled" : "";
    return `
      <span class="pr5-pill pr5-surge power-roll-runner__surges ${hasAvailableSurges ? "power-roll-runner__surges--available" : ""} ${hasArmedSurges ? "power-roll-runner__surges--armed is-on" : ""}">
        <span class="pr5-gem" aria-hidden="true">◆</span>${escapeHtml(available)} surge${available === 1 ? "" : "s"}
        <button class="pr5-step" type="button" data-power-roll-surge-adjust="-1" ${disabledMinus} aria-label="One surge fewer">−</button>
        <span class="pr5-n ${hasArmedSurges ? "is-armed" : ""}" data-power-roll-surge-count>${escapeHtml(count)}</span>
        <button class="pr5-step power-roll-runner__surge-btn ${hasAvailableSurges ? "is-available" : ""} ${hasArmedSurges ? "is-armed" : ""}" type="button" data-power-roll-surge-adjust="1" aria-pressed="${hasArmedSurges ? "true" : "false"}" ${disabledPlus} aria-label="Spend one surge for +${escapeHtml(per)} damage">+</button>
        <span class="pr5-dmg">+${escapeHtml(count * per)} dmg</span>
      </span>
    `;
  }

  async function consumePowerRollSurgeBonus(state, ctx, targets) {
    const surgeCtx = ctx?.powerRollSurges;
    if (!surgeCtx) return { spent: 0, damage: 0 };
    if (surgeCtx.allocated) {
      const bonus = surgeCtx.allocated;
      if (targets.some(target => target.id === bonus.targetId)) {
        delete surgeCtx.allocated;
        return bonus;
      }
      return { spent: 0, damage: 0 };
    }
    if (surgeCtx.consumed) return { spent: 0, damage: 0 };
    surgeCtx.consumed = true;
    const requested = Math.max(0, Math.min(3, asInt(surgeCtx.requested, 0)));
    if (!requested) return { spent: 0, damage: 0 };
    const eligible = [...new Map((targets || []).filter(target => target?.id).map(target => [target.id, target])).values()];
    if (!eligible.length) return { spent: 0, damage: 0 };
    const choice = await askChoice(state, {
      prompt: "Which target receives the surge damage?",
      options: eligible.map(target => ({ id: target.id, label: target.hidden || target.placement?.hidden ? "Hidden target" : target.name || "Target" })),
    });
    if (state.aborted || !choice) return { spent: 0, damage: 0 };
    const placementId = state.sourcePlacement?.id || "";
    if (!placementId || typeof state.context.applySurgeGain !== "function") {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: spend ${requested} surge${requested === 1 ? "" : "s"} manually for +${requested * surgeDamagePerSpend(state)} damage.`,
      });
      return { spent: 0, damage: 0 };
    }
    const result = await state.context.applySurgeGain({
      placementId,
      amount: -requested,
      abilityName: state.action.name || "Ability",
    });
    if (!result || result.skipped) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: surge spend skipped${result?.reason ? ` (${result.reason})` : ""}.`,
      });
      return { spent: 0, damage: 0 };
    }
    const spent = Math.max(0, Math.abs(asInt(result.applied, requested)));
    const current = Number.isFinite(result.current) ? result.current : Math.max(0, getAvailableSurges(state) - spent);
    if (state.hero && typeof state.hero === "object") {
      state.hero.surges = current;
    }
    surgeCtx.spent = spent;
    surgeCtx.damage = spent * surgeDamagePerSpend(state);
    return { spent, damage: spent * surgeDamagePerSpend(state), targetId: choice.id };
  }

  // ---------- the power roll window (C5 "Tier Ladder") ----------

  const TIER_ROWS = [
    { key: "tier3", range: "17+", label: "Tier 3" },
    { key: "tier2", range: "12–16", label: "Tier 2" },
    { key: "tier1", range: "≤11", label: "Tier 1" },
  ];

  function edgeStateWords(edgeState) {
    if (edgeState.net >= 2) return { text: "Double Edge: Tier +1", kind: "edge" };
    if (edgeState.net === 1) return { text: "Edge +2", kind: "edge" };
    if (edgeState.net === -1) return { text: "Bane −2", kind: "bane" };
    if (edgeState.net <= -2) return { text: "Double Bane: Tier −1", kind: "bane" };
    if (edgeState.edge > 0 && edgeState.bane > 0) return { text: "Edge and bane cancel", kind: "flat" };
    return { text: "No edge or bane", kind: "flat" };
  }

  function shortAttribute(name, flat) {
    const text = String(name || "").trim();
    if (flat || !text || /^flat$/i.test(text)) return "Base";
    if (/^strongest$/i.test(text)) return "Best";
    return text.length > 4 ? text.slice(0, 3) : text;
  }

  // One tier's effects as text: the first damage number large, potencies as tags; long text wraps.
  function renderTierEffects(effects, ctx, extraDamage) {
    let bigDone = false;
    const parts = (effects || []).map((eff) => {
      const raw = ctx && P.describeEffectResolved ? P.describeEffectResolved(eff, ctx) : P.describeEffect(eff);
      if (!raw) return "";
      // Table words: "A<2 weakened (save ends)", not "Agility<2 → weakened (saveEnds)".
      const text = String(raw)
        .replace(/\b(Might|Agility|Reason|Intuition|Presence)</g, (m, name) => `${name[0]}<`)
        .replace(/ → /g, " ")
        .replace(/\(saveEnds\)/g, "(save ends)")
        .replace(/\(endOfTurn\)/g, "(EoT)")
        .replace(/\(endOfEncounter\)/g, "(end of encounter)")
        .replace(/\(untilDying\)/g, "(until dying)");
      // Potency as "A < 2" with the number bold, so it reads at a glance.
      if (eff?.kind === "potency") {
        const tag = escapeHtml(text).replace(/^([MARIP?])&lt;(\d+)/, (m, letter, number) => `${letter} &lt; <b>${number}</b>`);
        return `<span class="pr5-pot">${tag}</span>`;
      }
      if (eff?.kind === "damage" && !bigDone) {
        bigDone = true;
        const match = /^(\d+)(.*)$/.exec(text);
        if (match) {
          const extra = extraDamage ? `<small> +${escapeHtml(extraDamage)}</small>` : "";
          return `<span class="pr5-big">${escapeHtml(match[1])}${extra}</span>${escapeHtml(match[2])}`;
        }
      }
      return escapeHtml(text);
    }).filter(Boolean);
    return parts.join("; ") || '<span class="pr5-none">No effects</span>';
  }

  function refreshRollTargets(state, block) {
    refreshPowerRollSuggestions(state, block);
    for (const row of state.rollTargets || []) refreshPowerRollSuggestions(row, block, [row.target]);
  }

  function rollTargetResult(state, block, row) {
    const suggested = getActiveRollSuggestionCounts(row);
    const edge = row.edgeOverride ?? Math.min(2, suggested.edge + state.edgeCount);
    const bane = row.baneOverride ?? Math.min(2, suggested.bane + state.baneCount);
    const edgeState = getEdgeState(edge, bane);
    const info = getPowerRollTotal(state, block);
    const total = state.roll ? info.total - info.edgeState.bonus + edgeState.bonus : null;
    const tier = total == null ? "" : row.tierOverride || withMinimumTier(state, withMinimumTier(row, withTierShift(row, P.shiftTierKey(P.tierFromTotal(total), edgeState.tierShift))));
    return { id: row.target.id, name: row.target.hidden || row.target.placement?.hidden ? "Hidden target" : row.target.name, total, tier, edge, bane };
  }

  function renderRollTargets(state, block) {
    return state.rollTargets.map((row, index) => {
      const result = rollTargetResult(state, block, row);
      const button = (kind, label) => '<button type="button" class="pr5-chip" data-roll-row="' + index +
        '" data-row-adjust="' + kind + '">' + escapeHtml(label) + '</button>';
      return '<div class="pr5-target-row"><b>' + escapeHtml(result.name || "Target") + '</b> ' +
        button("edge", "Edges " + result.edge) + button("bane", "Banes " + result.bane) +
        (result.tier ? button("tier", result.total + " · " + P.tierLabel(result.tier)) : "") + '</div>';
    }).join("");
  }

  function renderPowerRoll(host, state, block) {
    const { total, attribute, attributeBonus, skill, skillBonus, bonus, manualBonus, edgeState } = getPowerRollTotal(state, block);
    const manualEdgeState = getEdgeState(state.edgeCount, state.baneCount);
    const targetGroup = getTargetGroup(state, block.target);
    const targetNames = targetGroup.map((target) => target?.name).filter(Boolean).join(" · ") || "No target selected";
    const titleEl = host.querySelector("#power-roll-title");
    if (titleEl) titleEl.textContent = state.action.name || "Power Roll";
    const labelEl = host.querySelector(".dice-modal-project-label");
    if (labelEl) labelEl.textContent = targetNames;
    host.classList.add("power-roll-runner--c5");

    const flat = asInt(attributeBonus) + asInt(skillBonus) + asInt(bonus) + asInt(manualBonus) + asInt(edgeState.bonus);
    const formula = `${block.rollFormula || "2d10"} ${flat < 0 ? "−" : "+"} ${Math.abs(flat)}`;
    const words = edgeStateWords(edgeState);
    const hasFlat = block && typeof block.flatBonus === "number" && Number.isFinite(block.flatBonus);
    const breakdown = [`${escapeHtml(shortAttribute(attribute, hasFlat))} ${escapeHtml(formatModifier(attributeBonus))}`];
    if (skillBonus) breakdown.push(`${escapeHtml(skill || "Skill")} ${escapeHtml(formatModifier(skillBonus))}`);
    if (bonus) breakdown.push(`Ability ${escapeHtml(formatModifier(bonus))}`);
    breakdown.push(`<span class="pr5-tag pr5-tag--${words.kind}">${escapeHtml(words.text)}</span>`);
    if (manualBonus) breakdown.push(`<span class="pr5-tag pr5-tag--bonus">Bonus ${escapeHtml(formatModifier(manualBonus))}</span>`);

    const rolled = Boolean(state.roll);
    const split = Boolean(state.rollTargets?.length);
    const tierShifted = rolled && state.baseTier && state.selectedTier && state.baseTier !== state.selectedTier;
    const tierNumber = (key) => String(key || "").replace(/\D/g, "");
    const tierBadge = rolled && state.selectedTier
      ? `<span class="pr5-tier ${tierShifted ? (tierNumber(state.selectedTier) > tierNumber(state.baseTier) ? "pr5-tier--up" : "pr5-tier--down") : ""}">TIER ${tierShifted ? `${tierNumber(state.baseTier)} → ${tierNumber(state.selectedTier)}` : tierNumber(state.selectedTier)}</span>`
      : "";
    const dice = rolled ? (state.roll.rolls || []).map((value) => `<span class="pr5-die"><span>${escapeHtml(value)}</span></span>`).join("") : "";

    const surgeDamage = clampPowerRollSurges(state, block) * surgeDamagePerSpend(state);
    const chipDamage = (state.rollSuggestions || []).filter((s) => s?.active && s.kind === "damage").reduce((sum, s) => sum + asInt(s.amount, 0), 0);
    const ctx = buildResolveCtx(state);
    const tiers = block.tiers || {};
    const rows = TIER_ROWS.map(({ key, range, label }) => {
      const hit = rolled && (split ? state.rollTargets.some(row => rollTargetResult(state, block, row).tier === key) : state.selectedTier === key);
      return `
        <button class="pr5-row ${hit ? "pr5-row--hit" : ""}" type="button" data-select-tier="${key}" ${rolled ? "" : "disabled"} aria-pressed="${hit ? "true" : "false"}">
          <span class="pr5-range">${escapeHtml(range)}<small>${escapeHtml(label.toUpperCase())}</small></span>
          <span class="pr5-fx">${renderTierEffects(tiers[key]?.effects || [], ctx, hit ? surgeDamage + chipDamage : 0)}</span>
        </button>`;
    }).join("");

    const description = plainText(state.action.description || "");
    host.querySelector("[data-power-roll-body]").innerHTML = `
      <div class="pr5">
        <div class="pr5-top">
          <div class="pr5-medal" aria-live="polite">${rolled && total !== null ? `<span class="pr5-total">${escapeHtml(total)}</span>` : '<span class="pr5-ready">roll</span>'}</div>
          <div class="pr5-sum">
            <div class="pr5-formula">${escapeHtml(formula)}</div>
            <div class="pr5-parts">${breakdown.join(" · ")}</div>
            ${rolled ? `<div class="pr5-dice">${dice}${split ? "" : tierBadge}</div>` : ""}
          </div>
        </div>
        ${state.resultText && !/^Rolled /.test(state.resultText) ? `<div class="pr5-status">${escapeHtml(state.resultText)}</div>` : ""}
        <div class="pr5-rows ${rolled ? "pr5-rows--rolled" : ""}">${rows}</div>
        ${description ? `<details class="pr5-text"><summary>Ability text</summary><p>${escapeHtml(description)}</p></details>` : ""}
        <div class="pr5-mods">
          ${state.rollTargets?.length ? renderRollTargets(state, block) : renderRollSuggestionButtons(state, manualEdgeState)}
          <div class="pr5-pills">
            <span class="pr5-pill pr5-bonus ${manualBonus ? "is-on" : ""}">Bonus
              <button class="pr5-step" type="button" data-power-roll-bonus-adjust="-1" aria-label="Bonus minus one">−</button>
              <span class="pr5-n">${escapeHtml(formatModifier(manualBonus))}</span>
              <button class="pr5-step" type="button" data-power-roll-bonus-adjust="1" aria-label="Bonus plus one">+</button>
            </span>
            ${renderPowerRollSurgeControls(state, block)}
            <button class="pr5-clear" type="button" data-power-roll-clear-adjustments>Clear</button>
          </div>
        </div>
      </div>
      <div class="pr5-bar">
        ${rolled
          ? `<button class="pr5-btn" type="button" data-power-roll-roll>Reroll</button><button class="pr5-btn pr5-btn--ok" type="button" data-power-roll-accept>Accept</button>`
          : `<button class="pr5-btn" type="button" data-cancel-automation>Cancel</button><button class="pr5-btn pr5-btn--roll" type="button" data-power-roll-roll>Roll</button>`}
      </div>
    `;
  }

  function buildRollChatEntry(state, block, total, attributeBonus, bonus, edgeBonus, skillState = {}) {
    const manualBonus = asInt(state.manualBonus);
    const skillBonus = asInt(skillState.skillBonus, 0);
    const numericModifiers = [
      attributeBonus ? `${attributeBonus >= 0 ? "+" : "-"} ${Math.abs(attributeBonus)}` : "",
      skillBonus ? `${skillBonus >= 0 ? "+" : "-"} ${Math.abs(skillBonus)}` : "",
      bonus ? `${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)}` : "",
      manualBonus ? `${manualBonus >= 0 ? "+" : "-"} ${Math.abs(manualBonus)}` : "",
      edgeBonus ? `${edgeBonus >= 0 ? "+" : "-"} ${Math.abs(edgeBonus)}` : "",
    ].filter(Boolean);
    const expression = [state.roll.notation, ...numericModifiers].join(" ");
    return {
      message: `${state.heroName} - ${state.action.name || "Power Roll"} rolled ${total} (${P.tierLabel(state.selectedTier)}).`,
      type: "dice_roll",
      payload: {
        expression,
        components: [state.roll.notation, ...numericModifiers],
        breakdown: [
          { type: "dice", notation: state.roll.notation, rolls: state.roll.rolls, total: state.roll.total },
          ...(attributeBonus ? [{ type: "modifier", notation: String(attributeBonus), value: attributeBonus }] : []),
          ...(skillBonus ? [{ type: "modifier", notation: String(skillBonus), value: skillBonus, label: skillState.skill || "Skill" }] : []),
          ...(bonus ? [{ type: "modifier", notation: String(bonus), value: bonus }] : []),
          ...(manualBonus ? [{ type: "modifier", notation: String(manualBonus), value: manualBonus }] : []),
          ...(edgeBonus ? [{ type: "modifier", notation: String(edgeBonus), value: edgeBonus }] : []),
        ],
        total,
      },
    };
  }

  function wirePowerRoll(host, state, block, resolve, reject) {
    const stopSuggestions = watchPowerRollSuggestions(host, state, block, renderPowerRoll);
    let finished = false, pending = false;
    const finish = (error) => {
      if (finished) return;
      finished = true;
      stopSuggestions();
      host.removeEventListener("click", onClick);
      host.removeEventListener("automation-cancel", onCancel);
      if (error) reject(error); else resolve();
    };
    const onCancel = () => {
      state.aborted = true;
      finish();
    };
    const onClick = async (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest("[data-cancel-automation]")) {
        state.aborted = true;
        closeRunner();
        finish();
        return;
      }
      if (pending || finished) return;
      pending = true;
      try {
      const rowButton = target.closest("[data-roll-row]");
      if (rowButton) {
        const row = state.rollTargets[Number(rowButton.getAttribute("data-roll-row"))];
        const kind = rowButton.getAttribute("data-row-adjust");
        const result = rollTargetResult(state, block, row);
        if (kind === "tier" && result.tier) row.tierOverride = P.TIER_KEYS[(P.TIER_KEYS.indexOf(result.tier) + 1) % 3];
        if (kind === "edge" || kind === "bane") {
          row[kind + "Override"] = (result[kind] + 1) % 3;
          row.tierOverride = null;
        }
        renderPowerRoll(host, state, block);
        return;
      }
      if (target.closest("[data-power-roll-edge-adjust]")) {
        const button = target.closest("[data-power-roll-edge-adjust]");
        const selection = setManualEdgeBaneSelection(state, "edge", button?.getAttribute("data-power-roll-edge-adjust"));
        state.resultText = state.roll
          ? `${selection.active ? (selection.count >= 2 ? "Double edge selected" : "Edge selected") : "Edge cleared"}. Reroll to post the adjusted result.`
          : "";
        renderPowerRoll(host, state, block);
        return;
      }
      if (target.closest("[data-power-roll-bane-adjust]")) {
        const button = target.closest("[data-power-roll-bane-adjust]");
        const selection = setManualEdgeBaneSelection(state, "bane", button?.getAttribute("data-power-roll-bane-adjust"));
        state.resultText = state.roll
          ? `${selection.active ? (selection.count >= 2 ? "Double bane selected" : "Bane selected") : "Bane cleared"}. Reroll to post the adjusted result.`
          : "";
        renderPowerRoll(host, state, block);
        return;
      }
      if (target.closest("[data-power-roll-manual-toggle]")) {
        state.showManualEdges = !state.showManualEdges;
        renderPowerRoll(host, state, block);
        return;
      }
      const suggestionButton = target.closest("[data-power-roll-suggestion-toggle]");
      if (suggestionButton) {
        const id = suggestionButton.getAttribute("data-power-roll-suggestion-toggle") || "";
        const suggestion = (state.rollSuggestions || []).find((entry) => entry.id === id);
        if (suggestion) {
          setRollSuggestionActive(state, suggestion, !suggestion.active);
          state.resultText = state.roll ? "Suggestion changed. Reroll to post the adjusted result." : "";
          renderPowerRoll(host, state, block);
        }
        return;
      }
      const bonusButton = target.closest("[data-power-roll-bonus-adjust]");
      if (bonusButton) {
        state.manualBonus =
          asInt(state.manualBonus) + asInt(bonusButton.getAttribute("data-power-roll-bonus-adjust"));
        state.resultText = state.roll ? "Modifier changed. Reroll to post the adjusted result." : "";
        renderPowerRoll(host, state, block);
        return;
      }
      const surgeButton = target.closest("[data-power-roll-surge-adjust]");
      if (surgeButton) {
        state.powerRollSurges =
          asInt(state.powerRollSurges, 0) + asInt(surgeButton.getAttribute("data-power-roll-surge-adjust"), 0);
        const count = clampPowerRollSurges(state, block);
        state.resultText = count
          ? `${count} surge${count === 1 ? "" : "s"} armed for +${count * surgeDamagePerSpend(state)} damage after this roll.`
          : "No surges armed.";
        renderPowerRoll(host, state, block);
        return;
      }
      if (target.closest("[data-power-roll-clear-adjustments]")) {
        state.edgeCount = 0;
        state.baneCount = 0;
        state.manualBonus = 0;
        state.powerRollSurges = 0;
        (state.rollTargets || []).forEach(row => { row.edgeOverride = 0; row.baneOverride = 0; row.tierOverride = null; });
        (state.rollSuggestions || []).forEach((suggestion) => {
          setRollSuggestionActive(state, suggestion, false);
        });
        state.resultText = state.roll ? "Adjustments cleared. Reroll to post the adjusted result." : "";
        renderPowerRoll(host, state, block);
        return;
      }
      if (target.closest("[data-power-roll-roll]")) {
        refreshRollTargets(state, block);
        (state.rollTargets || []).forEach(row => { row.tierOverride = null; });
        state.roll = rollFormulaKeeping(block.rollFormula || "2d10", suggestedExtraDie(state));
        if (!state.followUp) markCommitted(state);
        const { total, attributeBonus, skill, skillBonus, bonus, edgeState, rolledTier } = settleRolledTier(state, block);
        if (!state.followUp) fireActionUsedEvent(state);
        // The dice are rolled and nothing is accepted yet: those who react to a roll hear of it now.
        fireRollMadeEvent(state, block);
        state.resultText = state.selectedTier !== rolledTier
          ? `Rolled ${total}. ${(tierRank(state.selectedTier) < tierRank(rolledTier) ? suggestedMaximumTier(state)?.label : suggestedMinimumTier(state)?.label) || "A bonus"}: ${P.tierLabel(state.selectedTier)} instead of ${P.tierLabel(rolledTier)}.`
          : `Rolled ${total}. Auto-selected ${P.tierLabel(state.selectedTier)}${
          state.baseTier !== state.selectedTier
            ? ` from ${P.tierLabel(state.baseTier)} (${edgeState.label}).`
            : "."
        }`;
        await postChat(state.context, buildRollChatEntry(state, block, total, attributeBonus, bonus, edgeState.bonus, { skill, skillBonus }));
        if (state.roll.dropped != null) await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: three dice (${state.roll.rolled.join(", ")}), the ${state.roll.keep === "high" ? "lowest" : "highest"} (${state.roll.dropped}) set aside.` });
        if (finished) return;
        renderPowerRoll(host, state, block);
        return;
      }
      const tierButton = target.closest("[data-select-tier]");
      if (tierButton && state.roll) {
        state.selectedTier = tierButton.getAttribute("data-select-tier");
        (state.rollTargets || []).forEach(row => { row.tierOverride = state.selectedTier; });
        state.resultText = `Manual tier selected: ${P.tierLabel(state.selectedTier)}.`;
        renderPowerRoll(host, state, block);
        return;
      }
      if (target.closest("[data-power-roll-accept]") && state.roll && state.selectedTier) {
        // An unchecked bane is the player's explicit override. A response
        // that arrives after acceptance has not been considered yet.
        const holders = state.rollTargets?.length ? state.rollTargets : [state];
        state.consideredBanes = new Set(holders.flatMap(row => (row.rollSuggestions || [])
          .filter(s => s.id.startsWith("strike-bane-")).map(s => s.id.slice("strike-bane-".length))));
        if (state.followUp) { markCommitted(state); fireActionUsedEvent(state); }
        if (state.rollTargets?.length) {
          const outcomes = state.rollTargets.map(row => rollTargetResult(state, block, row));
          await postChat(state.context, { message: outcomes.map(r => (r.name || r.id) + " " + r.total + " (" + P.tierLabel(r.tier) + ")").join(" · ") });
        }
        const acceptedEdgeState = getPowerRollTotal(state, block).edgeState;
        if (state.rollTargets?.length ? state.rollTargets.some(row => { const result = rollTargetResult(state, block, row); return result.edge > result.bane; }) : acceptedEdgeState.net > 0) {
          state.acceptedPowerRollWithEdge = true;
        }
        closeRunner();
        finish();
      }
      } catch (error) {
        if (finished) return;
        removeRunnerHost(host);
        finish(error);
      } finally { pending = false; }
    };

    host.addEventListener("click", onClick);
    host.addEventListener("automation-cancel", onCancel);
  }

  async function runPowerRollBlock(state, block) {
    if (state.copyStrike) {
      block = { ...block, attribute: state.copyStrike.attribute };
      delete block.flatBonus;
    }
    // A per-target roll with nobody picked (Done with none, a count that came to 0, a skipped teleport) is still
    // rolled, as a roll without per-target results is: the window opens and chat says why nothing is applied.
    if ((block.targetTiers || block.rollMode === "individual") && !getTargetGroup(state, block.target).length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: no targets were picked. Roll, then apply the result by hand.`,
      });
      if (block.rollMode === "individual") block = { ...block, rollMode: "shared" };
    }
    if (block.rollMode === "individual") {
      const targets = getTargetGroup(state, block.target);
      const originalGroup = state.currentGroup;
      const names = [].concat(block.target || originalGroup || "primary");
      const originalGroups = state.groups;
      const members = new Map(names.map(name => [name, getTargetGroup(state, name)]));
      try {
        for (const target of targets) {
          state.groups = { ...originalGroups };
          for (const name of names) {
            state.groups[name] = members.get(name).filter(member => member.id === target.id);
          }
          await runPowerRollBlock(state, { ...block, rollMode: "shared" });
          if (state.aborted) break;
        }
      } finally {
        state.groups = originalGroups;
        state.currentGroup = originalGroup;
      }
      return;
    }
    // The surges on the sheet are asked for again and the window does not wait for the answer: it opens with the
    // count this page has and is drawn again if the sheet says otherwise before the dice are rolled. An accepted
    // roll gives the answer a quarter of a second more, no longer: the count this page has is right unless the
    // surges were changed somewhere else in these few seconds (December 2, 2026: the window waited for the server
    // every time).
    const surgesKnown = getAvailableSurges(state);
    const surgeRefresh = refreshPowerRollSurges(state);
    state.edgeCount = Math.max(0, Math.min(2, asInt(block?.edge, 0)));
    state.baneCount = Math.max(0, Math.min(2, asInt(block?.bane, 0)));
    state.manualBonus = 0;
    state.powerRollSurges = 0;
    state.roll = null;
    state.selectedTier = null;
    state.baseTier = null;
    state.resultText = "";
    state.rollSuggestionContext = null;
    const targets = getTargetGroup(state, block.target);
    state.rollTargets = block.targetTiers && targets.length > 1
      ? targets.map(target => ({ target, context: state.context, sourcePlacement: state.sourcePlacement, action: state.action, strikeIds: state.strikeIds,
          automation: state.automation, executionKeywords: state.executionKeywords, rollSuggestionContext: null }))
      : [];
    refreshRollTargets(state, block);
    // Spends the ability asks for before the roll ("timing": "preRoll") are offered now, before the dice.
    await offerPreRollSpends(state);
    if (state.aborted) return;

    const host = makeHost("Power Roll", state.action.name || "Ability Automation", "power", state.context?.automationAnchor || null);
    renderPowerRoll(host, state, block);
    let rollWindowOpen = true;
    surgeRefresh.then((now) => {
      if (rollWindowOpen && now !== surgesKnown && !state.roll && !state.aborted) renderPowerRoll(host, state, block);
    });
    await new Promise((resolve, reject) => wirePowerRoll(host, state, block, resolve, reject));
    rollWindowOpen = false;
    await Promise.race([surgeRefresh, new Promise((resolve) => setTimeout(resolve, 250))]);

    if (state.aborted) return;
    if (!state.selectedTier) return;
    rememberAcceptedRoll(state, block);
    // Who made this roll and with which characteristic, kept for when the ability has finished (actionResolved).
    (state.rolledWith ||= []).push({ actorId: state.sourcePlacement?.id || "", attribute: String(getPowerRollTotal(state, block).attribute || "") });

    await fireRollTriggerEvent(state, block);
    await consumeActiveRollRiders(state, block);

    const once = block.oncePerRoll?.[state.selectedTier];
    if (once?.length) await applyEffects(state, once, "self", { sourceLabel: state.action.name || "Ability" });
    const surgeBudget = { requested: clampPowerRollSurges(state, block), spent: 0, damage: 0, consumed: false };
    if (state.rollTargets?.length) {
      const originalGroup = state.currentGroup;
      const acceptedRoll = state.lastPowerRoll;
      if (surgeBudget.requested) {
        const eligible = state.rollTargets.filter(row => block.tiers?.[rollTargetResult(state, block, row).tier]?.effects?.some(fx =>
          fx.kind === "damage" && getTargetGroup(state, fx.target || block.target).some(member => member.id === row.target.id)));
        if (eligible.length) surgeBudget.allocated = await consumePowerRollSurgeBonus(state, { powerRollSurges: surgeBudget }, eligible.map(row => row.target));
      }
      // While a row's effects run, the roll's target group holds that row's target alone, and is the current group.
      // An effect inside a wrapper (spend, ifPrompt, ifStrained, ifKeyword, ifScopedFlag, ifRoll, ...) falls back to
      // the current group, so it too lands on that one target, once. The groups are put back afterwards.
      const rowGroupNames = [].concat(block.target || originalGroup || "primary");
      const rowGroupMembers = new Map(rowGroupNames.map(name => [name, getTargetGroup(state, name)]));
      const rowGroupsBefore = new Map(rowGroupNames.map(name => [name,
        Object.prototype.hasOwnProperty.call(state.groups, name) ? { tokens: state.groups[name] } : null]));
      // A spend inside the tiers is the caster's one decision for this roll: asked and charged once, then honoured
      // for every row (applySpendEffect).
      const rollSpends = new Map();
      const rollChoices = new Map();
      try {
        for (const row of state.rollTargets) {
          const outcome = rollTargetResult(state, block, row);
          const tier = block.tiers?.[outcome.tier];
          const bonuses = activeRollBonuses(row);
          state.lastPowerRoll = { ...acceptedRoll, total: outcome.total, tier: outcome.tier, net: outcome.edge - outcome.bane };
          state.rollPotencyBonus = bonuses.potency;
          const effects = bonuses.damage ? withDamageBonus(tier?.effects || [], bonuses.damage) : tier?.effects || [];
          for (const name of rowGroupNames) {
            state.groups[name] = rowGroupMembers.get(name).filter(member => member?.id === row.target.id);
          }
          state.currentGroup = rowGroupNames.find(name => state.groups[name].length) || rowGroupNames[0];
          await applyEffects(state, effects, block.target, {
            sourceLabel: (state.action.name || "Ability") + " (" + P.tierLabel(outcome.tier) + ")",
            tierTarget: row.target, tierGroup: block.target, powerRollSurges: surgeBudget,
            rollSpends, rollChoices, rowSpendCounts: new Map(),
          });
          if (state.aborted) break;
        }
      } finally {
        for (const name of rowGroupNames) {
          const before = rowGroupsBefore.get(name);
          if (before) state.groups[name] = before.tokens;
          else delete state.groups[name];
        }
        state.lastPowerRoll = acceptedRoll;
        state.rollPotencyBonus = 0;
        state.currentGroup = originalGroup;
      }
      return;
    }
    const tier = block.tiers?.[state.selectedTier] || { effects: [] };
    const targetGroupName = block.target;
    // Timed buffs ticked in the roll window: +damage on the roll's first damage effect, +potency on its potencies.
    const rollBonuses = activeRollBonuses(state);
    const tierEffects = rollBonuses.damage ? withDamageBonus(tier.effects || [], rollBonuses.damage) : (tier.effects || []);
    if (rollBonuses.labels.length) {
      await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${rollBonuses.labels.join(", ")}.` });
    }
    state.rollPotencyBonus = rollBonuses.potency;
    try {
    await applyEffects(state, tierEffects, targetGroupName, {
      sourceLabel: `${state.action.name || "Ability"} (${P.tierLabel(state.selectedTier)})`,
      powerRollSurges: surgeBudget,
    });
    } finally {
      state.rollPotencyBonus = 0;
    }
  }

  function activeRollBonuses(state) {
    const result = { damage: 0, potency: 0, labels: [] };
    (Array.isArray(state.rollSuggestions) ? state.rollSuggestions : []).forEach((suggestion) => {
      if (!suggestion?.active) return;
      const amount = asInt(suggestion.amount, 0);
      if (!amount) return;
      if (suggestion.kind === "damage") { result.damage += amount; result.labels.push(`+${amount} damage (${suggestion.label})`); }
      if (suggestion.kind === "potency") { result.potency += amount; result.labels.push(`+${amount} potency (${suggestion.label})`); }
    });
    return result;
  }

  // Adds a bonus to the first damage effect of a tier (as a kit's or captain's damage bonus is added).
  function withDamageBonus(effects, bonus) {
    let added = false;
    return effects.map((effect) => {
      if (added || !effect || effect.kind !== "damage" || effect.raw) return effect;
      added = true;
      return { ...effect, amount: asInt(effect.amount, 0) + bonus };
    });
  }

  function serializeRequestedTestContinuation(state, block, targets) {
    // A later answer still measures from the original area. Keep only its
    // geometry, never an image, list of occupants, or complete scene.
    const areas = {};
    for (const [name, area] of Object.entries(state.areas || {})) {
      if (!area?.template) continue;
      const { column, row, width, height, levelId } = area.template;
      areas[name] = { template: { column, row, width, height, levelId } };
    }
    return {
      kind: "abilityAutomationRequestedTest",
      ...(Object.keys(areas).length ? { areas, currentArea: state.currentArea } : {}),
      ...(state.triggerPayload ? { triggerPayload: state.triggerPayload } : {}),
      action: state.action || {},
      hero: state.hero || {},
      heroName: state.heroName || "",
      sourcePlacement: state.sourcePlacement || null,
      sourceTraits: state.sourceTraits || {},
      targetGroup: block.target || state.currentGroup || "primary",
      targets: (targets || []).map((target) => ({
        id: target?.id || "",
        name: target?.name || target?.label || "",
      })).filter((target) => target.id),
      tiers: block.tiers || {},
      note: block.note || "",
    };
  }

  async function applyRequestedTestTier(state, block, result) {
    const tierKey = String(result?.tier || "").trim();
    const tier = block.tiers?.[tierKey];
    if (!tier) return;
    const resultTargets = (Array.isArray(result?.targetIds) ? result.targetIds : [])
      .map((id) => state.context.getPlacementById?.(id) || { id, name: id })
      .filter((target) => target?.id);
    const groupName = `requested-test-${result?.requestId || tierKey}`;
    setTargetGroup(state, groupName, resultTargets);
    await applyEffects(state, tier.effects || [], groupName, {
      sourceLabel: `${state.action.name || "Ability"} (${P.tierLabel(tierKey)})`,
    });
  }

  async function runRequestedTestBlock(state, block) {
    // A moving result may enter this area. Wait until the test is accepted
    // before attaching it, then apply every answer against that same area.
    const placeZones = async () => {
      for (const zone of block.zones || []) await runPersistentBlock(state, zone);
    };
    const opponents = getTargetGroup(state, block.target);
    if (!opponents.length) return placeZones();
    if (typeof state.context.requestTest !== "function") {
      await placeZones();
      await postChat(state.context, {
        message: `${state.action.name || "Ability"}: ${block.label || block.attribute || "requested test"} must be rolled manually.`,
      });
      return;
    }
    // Opposed: the user rolls the same test (sent to its own player like the others).
    const self = state.sourcePlacement?.id ? { id: state.sourcePlacement.id, name: state.heroName || state.sourcePlacement.name || "" } : null;
    const targets = block.opposed && self && !opponents.some((target) => target?.id === self.id) ? [self, ...opponents] : opponents;
    // Each side of an opposed test may roll its own characteristic and skill (Search against Hide).
    const sideOf = (target) => (block.opposed && self && target?.id === self.id
      ? { attribute: block.opposed.attribute || block.attribute, skill: block.opposed.skill ?? block.skill ?? "", label: block.opposed.label || block.label }
      : { attribute: block.attribute, skill: block.skill || "", label: block.label });
    const response = await state.context.requestTest({
      abilityName: state.action.name || "Ability",
      sourcePlacementId: state.sourcePlacement?.id || "",
      sourceName: state.heroName || state.action.name || "Ability",
      target: block.target,
      targets: targets.map((target) => ({
        id: target?.id || "",
        name: target?.name || target?.label || "",
        ...sideOf(target),
      })).filter((target) => target.id),
      attribute: block.attribute,
      skill: block.skill || "",
      autoRollUnowned: block.autoRollUnowned === true,
      rollMode: block.rollMode,
      rollFormula: block.rollFormula,
      label: block.label,
      prompt: block.prompt,
      bonus: block.bonus,
      edge: block.edge,
      bane: block.bane,
      tiers: block.tiers,
      continuation: serializeRequestedTestContinuation(state, block, targets),
      resourceReservation: {
        abilityResourceSpend: state.abilityResourceSpend || null,
        triggeredActionSpend: state.triggeredActionSpend || null,
        external: state.context.resourceReservation || null,
      },
    });
    if (response?.canceled) {
      state.aborted = true;
      state.canceledRefunded = true;
      state.committed = false;
      await clearUsageLimit(state);
      if (typeof state.context.refundAbility === "function") {
        await state.context.refundAbility({
          resourceSpend: state.abilityResourceSpend,
          triggeredActionSpend: state.triggeredActionSpend || null,
          action: state.action,
          sourcePlacementId: state.sourcePlacement?.id || "",
        });
      }
      if (typeof state.context.completeRequestedTests === "function") {
        await state.context.completeRequestedTests(response?.requestIds || []);
      }
      return;
    }
    await placeZones();
    const results = Array.isArray(response?.results) ? response.results : [];
    if (block.opposed) {
      await applyOpposedResults(state, block, results, self, opponents);
    } else {
      for (const result of results) {
        await applyRequestedTestTier(state, block, result);
      }
    }
    if (typeof state.context.completeRequestedTests === "function") {
      await state.context.completeRequestedTests(response?.requestIds || []);
    }
  }

  // Opposed test: compare each opponent's total with the user's; win / lose / tie effects on that opponent.
  async function applyOpposedResults(state, block, results, self, opponents) {
    const label = state.action.name || "Ability";
    const rolledBy = (result) => result?.rollerTokenId || (Array.isArray(result?.targetIds) && result.targetIds.length === 1 ? result.targetIds[0] : "");
    const mine = results.find((result) => self && rolledBy(result) === self.id);
    if (!mine) {
      await postChat(state.context, { message: `${state.heroName} - ${label}: the opposed test needs ${state.heroName}'s own roll; compare by hand.` });
      return;
    }
    const myTotal = Number(mine.total) || 0;
    for (const opponent of opponents) {
      const theirs = results.find((result) => rolledBy(result) === opponent.id);
      if (!theirs) continue;
      const theirTotal = Number(theirs.total) || 0;
      const outcome = myTotal > theirTotal ? "win" : myTotal < theirTotal ? "lose" : "tie";
      // A search does not name a creature that stays hidden (opposed.nameFor).
      const theirName = (typeof block.opposed.nameFor === "function" ? block.opposed.nameFor(outcome, opponent) : "") || opponent.name || "the target";
      const said = outcome === "win" ? `${state.heroName} wins` : outcome === "lose" ? `${theirName} wins` : "a tie";
      await postChat(state.context, { message: `${state.heroName} - ${label}: ${state.heroName} ${myTotal} vs ${theirName} ${theirTotal}: ${said}.` });
      if (typeof block.opposed.onOutcome === "function") await block.opposed.onOutcome(outcome, opponent);
      const effects = block.opposed[outcome] || [];
      if (!effects.length) continue;
      const group = "__opposed";
      setTargetGroup(state, group, [opponent]);
      await applyEffects(state, effects, group, { sourceLabel: label });
    }
  }

  async function consumeActiveRollRiders(state, block) {
    const callback = state?.context?.consumeRollRiders;
    if (typeof callback !== "function") return;
    const seenRefs = new Set();
    const rollSuggestions = state.rollTargets?.length ? state.rollTargets.flatMap(row => row.rollSuggestions || []) : state.rollSuggestions;
    const activeSuggestions = (Array.isArray(rollSuggestions) ? rollSuggestions : [])
      .filter((suggestion) => suggestion?.active && suggestion.conditionRef)
      .filter((suggestion) => {
        const key = `${suggestion.conditionRef.placementId}#${suggestion.conditionRef.conditionIndex}`;
        if (seenRefs.has(key)) return false;
        seenRefs.add(key);
        return true;
      });
    if (!activeSuggestions.length) return;
    const targets = getTargetGroup(state, block.target);
    await callback({
      actorId: state.sourcePlacement?.id || "",
      actionId: state.action?.id || "",
      actionName: state.action?.name || "",
      rollEvent: block.rollEvent === "abilityTest" ? "abilityTest" : "powerRoll",
      targetIds: targets.map((target) => target?.id).filter(Boolean),
      suggestions: activeSuggestions.map((suggestion) => ({
        id: suggestion.id,
        label: suggestion.label,
        kind: suggestion.kind,
        count: suggestion.count,
        consume: suggestion.consume,
        conditionRef: suggestion.conditionRef,
      })),
    });
  }

  // Only a strike that actually lit a matching reaction on the board keeps
  // a receipt. The id distinguishes consecutive uses of the same ability.
  function strikeBaneSuggestions(state, targets) {
    if (!state.strikeIds || state.rollTargets?.length || targets.length !== 1) return [];
    const target = targets[0];
    const id = state.strikeIds.get(target.id);
    const receipts = id && liveTokenFor(state, target)?.recentStrikes;
    const response = Array.isArray(receipts) && receipts.find(r => r.id === id && r.sourceId === state.sourcePlacement?.id && r.mode === "bane");
    return response ? [{ id: "strike-bane-" + id, kind: "bane", label: response.label || "Strike reaction", active: true }] : [];
  }

  function fireTargetedEvents(state, targets) {
    if (typeof state.context.fireTriggerEvent !== "function" || state.triggerPayload?.eventType === "targeted") return;
    const list = (Array.isArray(targets) ? targets : []).filter((target) => target?.id && target.id !== state.sourcePlacement?.id);
    if (!list.length) return;
    const targetIds = list.map((target) => target.id);
    for (const target of list) {
      const strike = getAbilityKeywords(state).some(k => String(k).toLowerCase() === "strike");
      const strikeId = strike && (globalThis.crypto?.randomUUID?.() || "strike-" + Date.now().toString(36) + "-" + (++undoGroupCount));
      if (strikeId) (state.strikeIds ||= new Map()).set(target.id, strikeId);
      state.context.fireTriggerEvent({
        eventType: "targeted",
        payload: {
          ...(strikeId ? { strikeId } : {}),
          ...(state.followUp ? { followedMove: true } : {}),
          sourceId: state.sourcePlacement?.id || "",
          actorId: state.sourcePlacement?.id || "",
          actorName: state.heroName || "",
          targetId: target.id,
          targetName: target.name || "",
          targetIds,
          targetCount: targetIds.length,
          actionId: state.action?.id || "",
          actionName: state.action?.name || "Ability",
          actionKind: getActionKind(state),
          cost: state.action?.cost || state.action?.resource_cost || state.action?.resourceCost || "",
          keywords: getAbilityKeywords(state),
        },
      });
    }
  }

  function fireRollMadeEvent(state, block) {
    if (typeof state.context.fireTriggerEvent !== "function") return;
    try { state.context.fireTriggerEvent({ eventType: "rollMade", payload: { ...rollEventPayload(state, block), rollEvent: block.rollEvent === "abilityTest" ? "abilityTest" : "powerRoll" } }); }
    catch (error) { console.warn("[AbilityAutomationRunner] rollMade", error); }
  }

  async function fireRollTriggerEvent(state, block) {
    if (typeof state.context.fireTriggerEvent !== "function") return;
    const eventType = block.rollEvent === "abilityTest" ? "abilityTest" : "powerRoll";
    const payload = rollEventPayload(state, block);
    state.context.fireTriggerEvent({ eventType, payload });
    state.context.fireTriggerEvent({ eventType: "abilityRoll", payload: { ...payload, rollEvent: eventType } });
  }

  function rollEventPayload(state, block) {
    const targetIds = getTargetGroup(state, block.target).map((target) => target?.id).filter(Boolean);
    const targetNames = getTargetGroup(state, block.target).map((target) => target?.name || "").filter(Boolean);
    const totalInfo = getPowerRollTotal(state, block);
    return {
      actorId: state.sourcePlacement?.id || "",
      actorName: state.heroName || "",
      actionId: state.action?.id || "",
      actionName: state.action?.name || "Ability",
      actionKind: getActionKind(state),
      cost: state.action?.cost || state.action?.resource_cost || state.action?.resourceCost || "",
      keywords: getAbilityKeywords(state),
      attribute: totalInfo.attribute || block.attribute || "",
      rollTotal: totalInfo.total,
      ...(state.rollTargets?.length ? { targetResults: state.rollTargets.map(row => rollTargetResult(state, block, row)) } : {}),
      tier: state.selectedTier || "",
      targetIds,
      targetNames,
    };
  }

  // ---------- effect block ----------

  async function runEffectBlock(state, block) {
    await applyEffects(state, block.effects || [], block.target, {
      sourceLabel: state.action.name || "Effect",
    });
    if (block.note) {
      await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${block.note}` });
    }
  }

  // ---------- trigger / persistent ----------
  //
  // Trigger blocks register against the board's AbilityTriggerBus via the
  // host's `registerTrigger` callback. When the matching event fires later,
  // the bus marks the caster's token with the blue "!" overlay (same flow as
  // the built-in opportunity attack). The user clicks it to resolve manually.
  //
  // If the host doesn't expose `registerTrigger` (e.g. the runner is being
  // used outside the VTT), or the block has no structured `match`, we fall
  // back to posting a chat reminder so the GM at least sees what should happen.

  function collectTargetIdsForGroup(state, groupName) {
    if (!groupName) return [];
    const group = state.groups?.[groupName];
    if (!Array.isArray(group)) return [];
    return group.map((entry) => entry?.id).filter(Boolean);
  }

  async function runTriggerBlock(state, block) {
    const ctx = state.context || {};
    const casterId = state.sourcePlacement?.id || "";
    const targetGroupRef = block.target || block.match?.filter?.targetGroup || "";
    let targetIds = collectTargetIdsForGroup(state, targetGroupRef);
    // whose:"target" with no group of its own: the targets picked last (REGISTRY).
    if (!targetIds.length && block.match?.filter?.whose === "target") targetIds = collectTargetIdsForGroup(state, state.currentGroup);
    const inner = (block.effects || []).map(P.describeEffect).filter(Boolean).join("; ");

    if (block.match && typeof ctx.registerTrigger === "function") {
      try {
        if (["main","maneuver"].includes(getActionKind(state))) fireActionUsedEvent(state);
        const watches = state.automation.cards.filter(card => card.type === "trigger" && card.match);
        const triggerIndex = watches.findIndex(card => card === block || (block.id && card.id === block.id));
        await ctx.registerTrigger({
          casterId,
          ...(state.copyCatalogId ? { copyCatalogId: state.copyCatalogId } : {}),
          ...(watches.length > 1 && triggerIndex >= 0 ? { triggerIndex } : {}),
          abilityId: state.action?.id || state.action?._stableActionId || `ability_${block.id}`,
          abilityName: state.action?.name || "",
          match: block.match,
          effects: block.effects || [],
          targetGroup: targetGroupRef,
          targetIds,
          condition: block.condition || "",
          note: block.note || "",
          expires: block.expires || null,
          // A trigger card embedded in a main action or maneuver is a delayed
          // rider of that action, not a second triggered action. Standalone
          // triggered actions keep their normal once-per-round gate.
          freeTriggered: getActionKind(state) !== "triggered",
          autoResolve: Boolean(block.autoResolve),
          effectTarget: block.effectTarget || block.resolveTarget || "",
        });
        const lines = [`${state.heroName} - ${state.action.name || "Ability"} trigger listening:`];
        if (block.condition) lines.push(`When: ${block.condition}`);
        if (inner) lines.push(`Then: ${inner}`);
        if (block.expires) {
          const who = block.expires.whose === "self"
            ? "your"
            : block.expires.whose === "target"
              ? "the target's"
              : block.expires.whose === "ally"
                ? "an ally's"
                : block.expires.whose === "enemy"
                  ? "an enemy's"
                  : "";
          const eventText = String(block.expires.event || "").replace(/([A-Z])/g, " $1").toLowerCase();
          lines.push(`Expires at ${who ? `${who} ` : ""}${eventText}.`);
        }
        if (block.note) lines.push(block.note);
        await postChat(ctx, { message: lines.join("\n") });
        return;
      } catch (err) {
        console.warn("[AbilityAutomationRunner] registerTrigger failed; falling back to chat reminder.", err);
        // Fall through to chat-only path below.
      }
    }

    const lines = [`${state.heroName} - ${state.action.name || "Ability"} trigger:`];
    if (block.condition) lines.push(`When: ${block.condition}`);
    if (inner) lines.push(`Then: ${inner}`);
    if (block.note) lines.push(block.note);
    await postChat(ctx, { message: lines.join("\n") });
  }

  async function runPersistentBlock(state, block) {
    const ctx = state.context || {};
    const inner = (block.effects || []).map(P.describeEffect).filter(Boolean).join("; ");

    // Find the area template to use as the zone footprint. Prefer the area
    // referenced by `block.target`, then the most recent area placed, then
    // fall back to chat-only if no template exists.
    const areaKey = block.target || state.currentArea || "primary";
    let areaRecord = state.areas?.[areaKey] || (state.currentArea ? state.areas?.[state.currentArea] : null);
    if (block.departureCube) {
      if (!state.departure) return;
      const size = block.departureCube;
      areaRecord = { shape:"cube", size, template:{ ...state.departure, width:size, height:size } };
    }

    if (areaRecord && typeof ctx.registerPersistentZone === "function") {
      try {
        // Snapshot caster attribute bonuses so the zone can resolve damage
        // amounts at tick time without re-reading the caster's sheet.
        const attributeBonuses = {};
        if (typeof ctx.getAttributeBonus === "function") {
          for (const attr of ["Might", "Agility", "Reason", "Intuition", "Presence"]) {
            attributeBonuses[attr] = ctx.getAttributeBonus(attr) || 0;
          }
        }
        fireActionUsedEvent(state);
        const result = await ctx.registerPersistentZone({
          casterId: state.sourcePlacement?.id || "",
          abilityId: state.action?.id || `ability_${block.id}`,
          abilityName: state.action?.name || "",
          ...(state.castId ? { castId: state.castId } : {}),
          area: {
            ...areaRecord,
            ...(block.center ? { template: forcedMoveOrigin(state, { from: { area: areaKey } }), shape: "cube", size: 1, width: 1, height: 1 } : {}),
            ...(block.affects ? { predicate: block.affects } : {}),
          },
          ...(block.applyOnCreate ? { applyOnCreate: true } : {}),
          ...(block.excludeCaster ? { excludeCaster: true } : {}),
          ...(block.excludeMonsterIds ? { excludeMonsterIds: block.excludeMonsterIds } : {}),
          upkeep: {
            cost: Number(block.cost) || 0,
            resource: block.resource || "",
          },
          tickAt: block.tickAt || "startOfTurn",
          expiresAt: block.expiresAt || "never",
          // Per-creature triggers (v3.1). Recognized: "onEnter" fires on a
          // creature the first time they enter the zone this round, and
          // "onOccupantTurnStart" fires when a creature inside starts their
          // own turn. Effects apply only to the triggering creature.
          triggers: Array.isArray(block.triggers) ? [...block.triggers] : [],
          effects: block.effects || [],
          attributeBonuses,
          note: block.note || "",
          ...(block.label ? { label: block.label } : {}),
          ...(block.terrainCost ? { terrainCost: block.terrainCost } : {}),
          ...(block.terrainFor ? { terrainFor: block.terrainFor } : {}),
          ...(block.tag ? { tag: block.tag } : {}),
          ...(block.expires ? { expires: block.expires } : {}),
          ...(block.askBeforeEnd === false ? { askBeforeEnd: false } : {}),
        });
        const zoneId = result?.zoneId || "(zone)";
        if (result?.registered === false) {
          await postChat(ctx, { message: (block.label || state.action?.name || "Area") + " could not be saved. Check the map with the Director." });
          return;
        }
        const lines = [`${state.heroName} - ${state.action.name || "Ability"} persistent zone armed (${zoneId}):`];
        lines.push(`Cost ${block.cost || 0}${block.resource ? ` ${block.resource}` : ""} at ${block.tickAt || "startOfTurn"}.`);
        if (block.expiresAt && block.expiresAt !== "never") lines.push(`Expires at owner's ${block.expiresAt}.`);
        if (block.expires) lines.push(`Lasts until ${block.expires.event === "combatEnd" ? "the end of the encounter" : block.expires.event === "roundEnd" ? `the end of the round${block.expires.count > 1 ? ` (${block.expires.count} rounds)` : ""}` : block.expires.event}.`);
        if (block.terrainCost) lines.push(`Difficult terrain${block.terrainFor ? ` for ${block.terrainFor}` : ""}${block.terrainCost !== 2 ? ` (×${block.terrainCost})` : ""}.`);
        if (inner) lines.push(`Each tick: ${inner}`);
        if (block.note) lines.push(block.note);
        await postChat(ctx, { message: lines.join("\n") });
        return;
      } catch (err) {
        console.warn("[AbilityAutomationRunner] registerPersistentZone failed; falling back to chat reminder.", err);
        // Fall through to the chat-only path so the GM at least sees what should happen.
      }
    }

    const lines = [
      `${state.heroName} - ${state.action.name || "Ability"} persistent zone:`,
      `Cost ${block.cost || 0}${block.resource ? ` ${block.resource}` : ""} at ${block.tickAt}.`,
    ];
    if (block.expiresAt && block.expiresAt !== "never") lines.push(`Expires at owner's ${block.expiresAt}.`);
    if (inner) lines.push(`Each tick: ${inner}`);
    if (!areaRecord) lines.push("(No area placed — manual tracking required.)");
    if (block.note) lines.push(block.note);
    await postChat(ctx, { message: lines.join("\n") });
  }

  // ---------- effect dispatch ----------

  async function applyEffects(state, effects, targetGroupName, ctx = {}) {
    if (!Array.isArray(effects) || !effects.length) return;
    for (const effect of effects) {
      if (state.aborted) return;
      const effectTarget = effect?.target !== undefined && effect?.target !== null && effect?.target !== ""
        ? effect.target
        : targetGroupName;
      const targets = ctx.tierTarget && effectTarget === ctx.tierGroup ? [ctx.tierTarget] : getTargetGroup(state, effectTarget);
      // A named group can legitimately be empty, especially while resolving a
      // different row of a mixed roll. Do not fall back to moving/buffing self.
      if (!targets.length && (effect?.kind === "buff" || effect?.kind === "move")
        && [].concat(effectTarget || []).some(name => Array.isArray(state.groups?.[name]))) continue;
      await applyEffect(state, effect, await withProtectors(state, effect, targets), ctx);
    }
  }

  async function applyEffect(state, effect, targets, ctx) {
    if (!effect || typeof effect !== "object") return;
    // A chat note is not the ability going off; anything else is.
    if (!["note", "other", "spend", "moveThenStrike", "chooseForm", "restoreFallen", "linkPortals"].includes(effect.kind) && !(effect.kind === "abilityTest" && effect.choose)
      && !(state.context.actionPayer && effect.kind === "move") && !(effect.kind === "breakTerrain" && effect.beforeFall)
      && !(effect.kind === "resourceGain" && effect.split)
      && !(effect.kind === "summon" && effect.copySource)
      && !(effect.kind === "swap" && effect.then?.length)
      && !(state.followUp && (/^if[A-Z]/.test(effect.kind) || (effect.kind === "freeStrike" && effect.asPowerRoll)))) markCommitted(state);
    if (state.committed && targets.length && ["damage","condition","forcedMovement","amendForcedMovement","shift","setScopedFlag","applyMark","endMark","halveTriggeringDamage","reduceTriggeringDamage","aura","heal","temporaryStamina","teleport","swap","resourceGain","surgeGain","endCondition","loseRecoveries","buff","counter"].includes(effect.kind)) {
      fireActionUsedEvent(state);
    }
    switch (effect.kind) {
      case "damage":
        return applyDamageEffect(state, effect, targets, ctx);
      case "condition":
        return applyConditionEffect(state, effect, targets, ctx);
      case "forcedMovement":
        return applyForcedMovementEffect(state, effect, targets, ctx);
      case "amendForcedMovement":
        return applyAmendForcedMovementEffect(state, effect, targets, ctx);
      case "shift":
        return applyShiftEffect(state, effect, targets, ctx);
      case "potency":
        return applyPotencyEffect(state, effect, targets, ctx);
      case "spend":
        return applySpendEffect(state, effect, targets, ctx);
      case "ifKeyword":
        return applyIfKeywordEffect(state, effect, targets, ctx);
      case "ifStrained":
        return applyIfStrainedEffect(state, effect, targets, ctx);
      case "ifPrompt":
        return applyIfPromptEffect(state, effect, targets, ctx);
      case "ifMark":
        return applyIfMarkEffect(state, effect, targets, ctx);
      case "ifScopedFlag":
        return applyIfScopedFlagEffect(state, effect, targets, ctx);
      case "ifDistance":
        return applyIfDistanceEffect(state, effect, targets, ctx);
      case "ifZone":
        return applyIfZoneEffect(state, effect, targets, ctx);
      case "ifTarget":
        return applyIfTargetEffect(state, effect, targets, ctx);
      case "ifRoll":
        return applyIfRollEffect(state, effect, targets, ctx);
      case "endCondition":
        return applyEndConditionEffect(state, effect, targets, ctx);
      case "loseStamina":
        return applyStaminaLoss(state, effect, targets);
      case "loseRecoveries":
        return applyLoseRecoveriesEffect(state, effect, targets, ctx);
      case "maliceGain":
        return applyMaliceGainEffect(state, effect);
      case "buff":
        return applyBuffEffect(state, effect, targets, ctx);
      case "move":
        return applyMoveEffect(state, effect, targets, ctx);
      case "moveThenStrike":
        return applyMoveThenStrike(state, effect);
      case "chooseForm":
        return chooseForm(state, effect);
      case "grantAction":
        return applyGrantActionEffect(state, effect, targets);
      case "land":
        return applyLandEffect(state, effect, targets);
      case "breakTerrain":
        return applyBreakTerrainEffect(state, effect);
      case "raiseTerrain":
        return applyRaiseTerrainEffect(state, effect, targets);
      case "useAbility":
        return applyUseAbilityEffect(state, effect, targets);
      case "counter":
        return applyCounterEffect(state, effect, targets);
      case "ifCounter":
        return applyIfCounterEffect(state, effect, targets, ctx);
      case "setScopedFlag":
        return applySetScopedFlagEffect(state, effect, targets, ctx);
      case "applyMark":
        return applyMarkEffect(state, effect, targets, ctx);
      case "endMark":
        return applyEndMarkEffect(state, effect, targets, ctx);
      case "negateTriggering":
        return applyNegateTriggeringEffect(state, effect);
      case "catchFall":
        return applyCatchFall(state);
      case "answerStrike":
        return applyStrikeAnswer(state, effect, targets);
      case "halveTriggeringDamage":
      case "reduceTriggeringDamage":
        return applyTriggeringDamageReduction(state, effect);
      case "potencyReduce":
        return applyPotencyReduceEffect(state, effect, targets, ctx);
      case "moveArea":
        return applyMoveAreaEffect(state, effect);
      case "floatingText":
        return applyFloatingTextEffect(state, effect);
      case "startTurn":
        return applyStartTurnEffect(state, effect, targets);
      case "grantAbility":
        return applyGrantAbilityEffect(state, effect, targets);
      case "askNumber":
        return applyAskNumberEffect(state, effect, targets, ctx);
      case "choose":
        return applyChooseEffect(state, effect, targets, ctx);
      case "summon":
        return applySummonEffect(state, effect, targets);
      case "dismissSummons":
        return applyDismissSummonsEffect(state, effect);
      case "banish":
        return applyBanishEffect(state, effect, targets);
      case "reroll":
        return applyRerollEffect(state, effect, targets);
      case "kill":
        return applyKillEffect(state, effect, targets);
      case "setStamina":
        return applySetStaminaEffect(state, effect, targets);
      case "restoreFallen":
        return applyRestoreFallen(state, effect);
      case "linkPortals":
        return applyLinkPortals(state, effect);
      case "staminaFloor":
        return applyStaminaFloorEffect(state, effect, targets);
      case "protect":
        return applyProtectEffect(state, effect, targets);
      case "transferCondition":
        return applyTransferConditionEffect(state, effect, targets);
      case "extraAction":
        return applyExtraActionEffect(state, effect, targets);
      case "tellDirector":
        return applyTellDirectorEffect(state, effect, targets);
      case "aura":
        return applyAuraEffect(state, effect, targets, ctx);
      case "auraSize":
        return applyAuraSizeEffect(state, effect);
      case "endConditionChoice":
        return applyEndConditionChoiceEffect(state, effect);
      case "heal":
        return applyHealEffect(state, effect, targets, ctx, false);
      case "temporaryStamina":
        return applyHealEffect(state, effect, targets, ctx, true);
      case "teleport":
        return applyTeleportEffect(state, effect, targets, ctx);
      case "swap":
        return applySwapEffect(state, effect, targets, ctx);
      case "abilityTest":
        return applyAbilityTestEffect(state, effect, targets, ctx);
      case "hide":
        return applyHideEffect(state, effect, targets, ctx);
      case "searchHidden":
        return applySearchHiddenEffect(state, effect);
      case "freeStrike":
        return applyFreeStrikeEffect(state, effect, targets, ctx);
      case "cascade":
        return reminderEffect(state, effect, targets, "Cascade");
      case "resourceGain":
        return applyResourceGainEffect(state, effect, targets, ctx);
      case "surgeGain":
        return applySurgeGainEffect(state, effect, targets, ctx);
      case "note":
        return noteEffect(state, effect, targets);
      case "other":
        return reminderEffect(state, effect, targets, "Note");
      default:
        return null;
    }
  }

  async function applyFloatingTextEffect(state, effect) {
    const text = String(effect.text || "").trim();
    if (!text) return;
    if (typeof state.context.showFloatingText === "function") {
      await state.context.showFloatingText({
        text,
        audience: effect.audience || "all",
        tone: effect.tone || "danger",
        durationMs: effect.durationMs,
        sourceId: state.sourcePlacement?.id || "",
        sourceName: state.heroName || state.sourcePlacement?.name || "",
        abilityName: state.action?.name || "Ability",
        actionId: state.action?.id || "",
      });
      return;
    }
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ${text}`,
    });
  }

  // ---------- acting out of turn ----------
  // Brandon, November 29, 2026: the creature that is given an ability to use is told on its own player's screen and
  // uses it there, paying what the ability costs unless the granting ability says otherwise; declined, the granting
  // ability is refunded; not answered, it comes to the Director. An extra action is a count on the token. What one of
  // the Director's creatures is made to do is told to the Director.
  // A hero's page hands the runner a fixed list of board callbacks; newer ones are read from the board itself.
  function boardFn(state, name) {
    if (typeof state?.context?.[name] === "function") return state.context[name];
    const board = typeof global !== "undefined" ? global.VTTBoardCallbacks : null;
    return board && typeof board[name] === "function" ? board[name] : null;
  }

  function grantWords(effect) {
    if (effect.text) return effect.text;
    if (effect.ability) return effect.ability;
    const kind = effect.keyword ? `${String(effect.keyword).toLowerCase()} ` : "";
    const said = {
      signature: `a signature ${kind}ability`, heroic: `a heroic ${kind}ability`, signatureOrHeroic: `a signature or heroic ${kind}ability`,
      main: `a ${kind}main action`, maneuver: `a ${kind}maneuver`, mainOrManeuver: `a ${kind}main action or maneuver`, triggered: `a ${kind}triggered action`,
    }[effect.which] || `an ${kind}ability`;
    return effect.maxCost != null ? `${said} that costs ${effect.maxCost} or less` : said;
  }

  async function applyGrantAbilityEffect(state, effect, targets) {
    const list = (targets || []).filter((target) => target && target.id);
    if (!list.length) return;
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const what = `${grantWords(effect)}${effect.free ? " at no cost" : effect.discount ? ` for ${effect.discount} less` : ""}`;
    const grant = boardFn(state, "grantAbility");
    if (!grant) {
      await postChat(state.context, { message: `${who}: ${list.map((target) => target.name || "the target").join(", ")} can use ${what} now.` });
      return;
    }
    let used = 0;
    let declined = 0;
    for (const target of list) {
      if (state.aborted) return;
      const name = target.name || "the target";
      let outcome = null;
      try {
        outcome = await grant({
          placementId: target.id, which: effect.which || "any", keyword: effect.keyword || "", maxCost: effect.maxCost ?? null,
          // "triggering": the ability that set this trigger off ("your ally's ability also targets one more creature").
          ability: effect.ability === "triggering" ? (state.triggerPayload?.payload?.abilityName || state.triggerPayload?.abilityName || "") : effect.ability || "",
          free: effect.free === true, discount: asInt(effect.discount, 0), text: effect.text || "",
          title: state.action.name || "Ability", casterName: state.heroName || "",
          sourcePlacement: state.sourcePlacement ? { id: state.sourcePlacement.id, name: state.sourcePlacement.name } : null,
        });
      } catch (error) { outcome = null; }
      if (outcome?.used) {
        used += 1;
        await postChat(state.context, { message: `${who}: ${name} uses ${outcome.name || what}${outcome.byHand ? " (by hand)" : ""}${outcome.by === "gm" ? " (the Director answered)" : ""}.` });
      } else if (outcome?.declined) {
        declined += 1;
        await postChat(state.context, { message: `${who}: ${name} does not use ${what}.` });
      } else {
        await postChat(state.context, { message: `${who}: ${name} can use ${what} now.` });
      }
    }
    // Nobody took it up: the ability is given back, as a canceled one is.
    if (!used && declined && effect.refundIfDeclined !== false) {
      state.aborted = true;
      try { await clearUsageLimit(state); } catch (error) { /* nothing was marked */ }
      if (typeof state.context.refundAbility === "function" && !state.canceledRefunded) {
        await state.context.refundAbility({
          resourceSpend: state.abilityResourceSpend, triggeredActionSpend: state.triggeredActionSpend || null,
          action: state.action, sourcePlacementId: state.sourcePlacement?.id || "", canceled: true,
        });
      }
      state.canceledRefunded = true;
      await postChat(state.context, { message: `${who}: declined, so it is given back.` });
    }
  }

  async function applyExtraActionEffect(state, effect, targets) {
    const list = (targets && targets.length ? targets : [state.sourcePlacement]).filter((target) => target && target.id);
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const kind = effect.action || "main";
    const said = `${effect.amount > 1 ? `${effect.amount} extra` : "an extra"} ${kind === "main" ? "main action" : kind === "maneuver" ? "maneuver" : "move action"}${effect.amount > 1 ? "s" : ""}${effect.turn === "next" ? " on their next turn" : ""}`;
    const give = boardFn(state, "grantExtraAction");
    for (const target of list) {
      if (give) await give({ placementId: target.id, kind, amount: Math.max(1, asInt(effect.amount, 1)), next: effect.turn === "next" });
      await postChat(state.context, { message: `${who}: ${target.name || state.heroName} has ${said}${give ? "" : " (keep count by hand)"}.` });
    }
  }

  // "The target makes a free strike against a creature of your choice": the Director's creature, so the Director is
  // told what it is to do, and says when it is done.
  async function applyTellDirectorEffect(state, effect, targets) {
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const list = (targets && targets.length ? targets : [state.sourcePlacement]).filter((target) => target && target.id);
    for (const target of list) {
      const told = String(effect.text || "").replace(/\{target\}/g, target.name || "the target").replace(/\{user\}/g, state.heroName || "the user");
      if (!told) continue;
      let outcome = null;
      if (typeof state.context.askTokenOwner === "function") {
        try {
          outcome = await state.context.askTokenOwner({
            placementId: target.id, to: "director", question: told, yesLabel: "Done", noLabel: "Can't be done", wayOut: "Stop waiting",
            title: state.action.name || "Ability", askedByName: state.heroName || "",
            sourcePlacement: state.sourcePlacement ? { id: state.sourcePlacement.id, name: state.sourcePlacement.name } : null,
          });
        } catch (error) { outcome = null; }
      }
      const result = outcome?.routed ? (outcome.answer ? " Done." : " The Director says it can't be done.") : "";
      await postChat(state.context, { message: `${who}: ${told}${result}` });
    }
  }

  // ---------- Stamina and death rules ----------
  // Brandon, November 29, 2026: a kill makes a monster dead and a hero dying (Dead is for monsters only). "Can't be
  // reduced below 1" stops the damage there. A protector who takes the whole hit, or whom the ability says takes the
  // ability's damage, has the ability moved onto them; a share of the damage is only damage (the board moves that).
  function staminaOfToken(placement) {
    const hp = placement?.hp && typeof placement.hp === "object" ? placement.hp : {};
    return { current: asInt(hp.current, 0), max: asInt(hp.max, 0) };
  }
  function staminaLimitMet(placement, limit) {
    if (limit === undefined || limit === null || limit === "") return true;
    const { current, max } = staminaOfToken(placement);
    const most = String(limit).toLowerCase() === "winded" ? Math.floor(max / 2) : asInt(limit, 0);
    return current <= most;
  }

  async function applyKillEffect(state, effect, targets) {
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const kill = boardFn(state, "killToken");
    for (const target of (targets || []).filter((item) => item && item.id)) {
      const name = target.name || "the target";
      const live = typeof state.context.getPlacementById === "function" ? await state.context.getPlacementById(target.id) : null;
      if (effect.ifStaminaAtMost != null && live && !staminaLimitMet(live, effect.ifStaminaAtMost)) {
        await postChat(state.context, { message: `${who}: ${name} has more than ${String(effect.ifStaminaAtMost).toLowerCase() === "winded" ? "its winded value" : `${effect.ifStaminaAtMost} Stamina`}, so it lives.` });
        continue;
      }
      const result = kill ? await kill({ placementId: target.id, abilityName: state.action.name || "Ability" }) : null;
      if (!result || result.skipped) {
        await postChat(state.context, { message: `${who}: ${name} dies (set its Stamina by hand).` });
      } else if (result.hero) {
        await postChat(state.context, { message: `${who}: ${name} is dying.` });
      } else {
        await postChat(state.context, { message: `${who}: ${name} dies${result.markedDead ? "" : " (Director: mark it dead)"}.` });
      }
    }
  }

  // Collect every destination before writing the first. The GM can cancel
  // while choosing the last body or illusion without stranding a partial set.
  // Collect both squares before opening anything. The board stores the pair with one placement change.
  async function applyLinkPortals(state, effect) {
    const link = boardFn(state, "linkPortals");
    const sceneId = boardFn(state, "currentSceneId")?.();
    const casterId = state.sourcePlacement?.id;
    if (link && casterId && state.context.selectAreaTarget) {
      const picks = await chooseDestinations(state, [{ name: "Portal 1" }, { name: "Portal 2" }],
        "Choose an unoccupied ground square within " + effect.within + " squares.", effect.within);
      if (!picks) { state.aborted = true; return; }
      try {
        const linked = await link({ casterId, sceneId, abilityId: state.action?.id, abilityName: state.action?.name,
          within: effect.within, extendAtTurnStart: effect.extendAtTurnStart, squares: picks.map(p => p.square) });
        if (linked) { markCommitted(state); return; }
      } catch { /* The board could not confirm the pair. Never charge for one unconfirmed square. */ }
    }
    state.aborted = true;
    await postChat(state.context, { message: "Could not confirm both portals. Check the caster and scene before retrying." });
  }

  async function chooseDestinations(state, selected, destination, within = 0) {
    const picks = [];
    for (const body of selected) {
      for (;;) {
        const answer = await state.context.selectAreaTarget({ mode: "area", shape: "cube", size: 1, predicate: "creature", creature: "creature",
          affects: "creature", sourcePlacement: within ? state.sourcePlacement : null,
          ...(within ? { distance: { form: "cube", value: 1, within } } : {}),
          promptTitle: state.action.name + " · " + body.name,
          promptText: destination + (picks.length ? " Already chosen: " + picks.map(p => p.square.column + ", " + p.square.row).join(" / ") : "") });
        if (!answer?.template || answer.canceled || answer.skipped) return null;
        const { column, row, levelId } = answer.template;
        if (picks.some(p => p.square.column === column && p.square.row === row && p.square.levelId === levelId)) {
          await postChat(state.context, { message: "That square is already selected. Pick a different square." });
          continue;
        }
        if (answer.targets?.some(t => t?.id && !selected.some(b => b.id === t.id))
          && !await askAutomationPrompt(state, { question: "Another token occupies this square. Place here anyway?", yesLabel: "Place here", noLabel: "Pick again" }, [])) {
          if (state.aborted) return null;
          continue;
        }
        picks.push({ id: body.id, monsterId: body.monsterId, square: { column, row, levelId } });
        break;
      }
    }
    return picks;
  }

  async function applyRestoreFallen(state, effect) {
    const available = await boardFn(state, "fallenTokens")?.(effect.eligible);
    const restore = boardFn(state, "restoreFallen");
    const pick = state.context.selectAreaTarget;
    const label = state.action.name || "Restore";
    const stop = async message => {
      state.aborted = true;
      if (message) await postChat(state.context, { message: label + " — " + message });
    };
    if (!available || !restore || !pick) return stop("Only the GM can restore a fallen token.");
    const selected = [];
    if (!available.bodies.length) return stop("No eligible fallen tokens here. Check the map and the dead markers.");
    while (!selected.length || selected.length < selected[0].max) {
      const candidates = available.bodies.filter(body => !selected.some(item => item.id === body.id)
        && (!selected.length || selected[0].monsterId === body.monsterId));
      if (!candidates.length) break;
      const choice = await askChoice(state, {
        prompt: [effect.prompt, selected.length ? selected.length + " selected." : ""].join(" "),
        options: [...candidates.map((body, index) => ({ id: "body-" + index, label: body.name, body,
          description: [body.levelId, "Column " + body.column, "row " + body.row].filter(Boolean).join(" · ") })),
          ...(selected.length ? [{ id: "done", label: "Choose destinations" }] : []),
          { id: "cancel", label: "Cancel" }],
      });
      if (!choice || choice.id === "cancel") return stop();
      if (choice.id === "done") break;
      selected.push(choice.body);
    }
    const picks = await chooseDestinations(state, selected, effect.destination);
    if (!picks) return stop();
    try {
      const applied = await restore({ sceneId: available.sceneId, eligible: effect.eligible, picks });
      if (!applied) return stop("A body or destination changed. Check the tokens and try again.");
    } catch (error) {
      return stop("Restoration could not be confirmed. Check the map before trying again.");
    }
    markCommitted(state);
    await postChat(state.context, { message: label + " — " + selected.map(token => token.name).join(", ") + " restored." });
  }

  // A printed Stamina cost comes straight out of regular Stamina. It is
  // never damage and grants no damage-based reactions or immunities.
  async function applyStaminaLoss(state, effect, targets) {
    const set = boardFn(state, "setStaminaOnToken");
    for (const target of targets) {
      if (!target?.id || state.aborted) continue;
      const loss = effect.amountDice ? rollDiceFormula(effect.amountDice) : effect.amount;
      if (!(loss > 0)) continue;
      const result = await set?.({ placementId:target.id, loss });
      const label = effect.amountDice ? loss + " (" + effect.amountDice + ")" : String(loss);
      const fallback = !result || result.skipped ? " Check regular Stamina with the Director." : "";
      await postChat(state.context, { message: (state.action.name || "Ability") + " · " +
        (target.name || "The target") + " loses " + label + " Stamina." + fallback });
    }
  }

  async function applySetStaminaEffect(state, effect, targets) {
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const set = boardFn(state, "setStaminaOnToken");
    const said = String(effect.to).toLowerCase() === "winded" ? "its winded value" : String(effect.to);
    for (const target of (targets || []).filter((item) => item && item.id)) {
      const result = set ? await set({ placementId: target.id, to: effect.to,
        ...(effect.revive ? { revive: true } : {}), ...(effect.lowerMultiple ? { lowerMultiple: effect.lowerMultiple } : {}) }) : null;
      if (result?.unchanged && (effect.revive || effect.lowerMultiple)) {
        await postChat(state.context, { message: `${who}: ${result.reason || "Stamina was already updated."}` });
        continue;
      }
      if (effect.lowerMultiple && (!result || result.skipped)) {
        await postChat(state.context, { message: `${who}: check the next lower positive multiple of ${effect.lowerMultiple} with the Director.` });
        continue;
      }
      if (result && !result.skipped && !result.unchanged && effect.then?.length) {
        await applyPotencyBranch(state, [target], effect.then, {});
      }
      await postChat(state.context, { message: result && !result.skipped
        ? `${who}: ${target.name || "the target"}'s Stamina becomes ${result.current}${result.unchanged ? " (it was already there or lower)" : ""}.`
        : `${who}: ${target.name || "the target"}'s Stamina becomes ${said} (by hand).` });
    }
  }

  async function applyStaminaFloorEffect(state, effect, targets) {
    const list = (targets && targets.length ? targets : [state.sourcePlacement]).filter((item) => item && item.id);
    const amount = Math.max(1, asInt(effect.amount, 1));
    await applyConditionEffect(state, {
      kind: "condition", name: "hiddenEffect", shown: true, label: effect.label || `Can't drop below ${amount} Stamina`,
      duration: effect.duration || "endOfTurn", ...(effect.turnOf ? { turnOf: effect.turnOf } : {}),
      rider: { type: "staminaFloor", amount },
    }, list, {});
  }

  // "You take the damage instead" as a standing rule: kept on each protected creature, naming its protector.
  async function applyProtectEffect(state, effect, targets) {
    const list = (targets || []).filter((item) => item && item.id);
    const protector = effect.by && effect.by !== "self" ? getTargetGroup(state, effect.by)[0] : state.sourcePlacement;
    if (!list.length || !protector?.id) return;
    const share = effect.share === "half" || effect.share === "all" ? effect.share : asInt(effect.share, 0) > 0 ? asInt(effect.share, 0) : "all";
    const name = protector.name || state.heroName || "The protector";
    const takes = share === "all" ? (effect.whole ? "what is aimed at them" : "the damage") : share === "half" ? "half the damage" : `${share} of the damage`;
    await applyConditionEffect(state, {
      kind: "condition", name: "hiddenEffect", shown: true, label: effect.label || `${name} takes ${takes}`,
      duration: effect.duration || "endOfEncounter", ...(effect.turnOf ? { turnOf: effect.turnOf } : {}),
      sourceId: protector.id, sourceName: name,
      rider: { type: "damageRedirect", share, ...(effect.whole === true && share === "all" ? { whole: true } : {}) },
    }, list.filter((target) => target.id !== protector.id), {});
  }

  // The whole ability moves onto a protector who takes the full hit: its damage, its conditions, its forced movement.
  const MOVED_WITH_THE_HIT = new Set(["damage", "condition", "forcedMovement"]);
  async function withProtectors(state, effect, targets) {
    if (!targets.length || !MOVED_WITH_THE_HIT.has(effect?.kind)) return targets;
    const find = boardFn(state, "getProtector");
    if (!find) return targets;
    const isHero = (id) => (typeof state.context.isHeroPlacement === "function" ? Boolean(state.context.isHeroPlacement(id)) : null);
    const mine = state.sourcePlacement?.id ? isHero(state.sourcePlacement.id) : null;
    if (!state.protectors) state.protectors = new Map();
    const out = [];
    for (const target of targets) {
      if (!target?.id || target.id === state.sourcePlacement?.id) { out.push(target); continue; }
      if (!state.protectors.has(target.id)) {
        let guard = null;
        // Only what the other side aims at them: an ally's healing or buff stays theirs.
        if (mine === null || isHero(target.id) !== mine) {
          try { guard = await find(target.id); } catch (error) { guard = null; }
        }
        if (guard && (!guard.id || guard.id === state.sourcePlacement?.id || guard.whole !== true)) guard = null;
        state.protectors.set(target.id, guard);
        if (guard) await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${guard.name || "its protector"} takes this in ${target.name || "the target"}'s place${guard.label ? ` (${guard.label})` : ""}.` });
      }
      const guard = state.protectors.get(target.id);
      out.push(guard ? { id: guard.id, name: guard.name || "the protector" } : target);
    }
    return out;
  }

  // A condition goes from one creature to another ("you end one effect on yourself and the target gains it").
  async function applyTransferConditionEffect(state, effect, targets) {
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const from = effect.from && effect.from !== "self" ? getTargetGroup(state, effect.from)[0] : state.sourcePlacement;
    const to = (targets || []).filter((item) => item && item.id && item.id !== from?.id)[0];
    const move = boardFn(state, "moveCondition");
    if (!from?.id || !to || !move || typeof state.context.getPlacementById !== "function") {
      await postChat(state.context, { message: `${who}: move the condition by hand.` });
      return;
    }
    const live = await state.context.getPlacementById(from.id);
    const all = (Array.isArray(live?.conditions) ? live.conditions : live?.condition ? [live.condition] : [])
      .filter((condition) => condition && condition.hidden !== true && String(condition.name || "").toLowerCase() !== "hiddeneffect" && String(condition.name || "").toLowerCase() !== "dying");
    const wanted = String(effect.which || "choose").toLowerCase();
    let picked = [];
    if (wanted === "all") picked = all;
    else if (wanted !== "choose") picked = all.filter((condition) => String(condition.name || "").toLowerCase() === wanted);
    else if (all.length <= 1) picked = all;
    else {
      for (const condition of all) {
        if (await askAutomationPrompt(state, { question: `Move ${condition.label || condition.name} from ${from.name || "the user"} to ${to.name || "the target"}?`, yesLabel: "Move it", noLabel: "Not this one" }, [to])) { picked = [condition]; break; }
      }
    }
    if (!picked.length) {
      await postChat(state.context, { message: `${who}: ${from.name || state.heroName} has nothing to move.` });
      return;
    }
    for (const condition of picked) {
      const result = await move({ fromId: from.id, toId: to.id, condition });
      await postChat(state.context, { message: result?.moved
        ? `${who}: ${condition.label || condition.name} moves from ${from.name || state.heroName} to ${to.name || "the target"}.`
        : `${who}: ${condition.label || condition.name} could not be moved (do it by hand).` });
    }
  }

  // "The target rerolls the power roll": the roll is the roller's own, made in their own window, so the roller is
  // told (their player, or the Director for a monster) and says when it is done. A roll that was already accepted is
  // taken back with Undo first; chat says which result stands.
  async function applyRerollEffect(state, effect, targets) {
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const keep = effect.keep === "lower" ? "keep the lower result" : effect.keep === "higher" ? "keep the higher result" : "use the new result";
    const rollerId = state.triggerPayload?.actorId || state.triggerPayload?.sourceId || "";
    const list = (targets && targets.length ? targets : rollerId ? [{ id: rollerId, name: state.triggerPayload?.actorName || state.triggerPayload?.sourceName || "the roller" }] : []).filter((item) => item && item.id);
    if (!list.length) { await postChat(state.context, { message: `${who}: reroll the power roll and ${keep}.` }); return; }
    for (const target of list) {
      const name = target.name || "the roller";
      const told = `${name} rerolls ${state.triggerPayload?.abilityName ? `${state.triggerPayload.abilityName}'s` : "the"} power roll and must ${keep}. If it was already accepted, undo it first.`;
      let outcome = null;
      if (typeof state.context.askTokenOwner === "function") {
        try {
          outcome = await state.context.askTokenOwner({ placementId: target.id, question: told, yesLabel: "Rerolled", noLabel: "Too late", title: state.action.name || "Reroll", askedByName: state.heroName || "",
            sourcePlacement: state.sourcePlacement ? { id: state.sourcePlacement.id, name: state.sourcePlacement.name } : null });
        } catch (error) { outcome = null; }
      }
      await postChat(state.context, { message: `${who}: ${told}${outcome?.routed ? (outcome.answer ? " Rerolled." : " Not rerolled.") : ""}` });
    }
  }

  // ---------- new things on the map ----------
  // Brandon, November 30, 2026: a summoned creature is the token-library token of the same name, on the square the
  // summoner picked, and is the summoner's to run. Banished is a quiet effect that takes the creature off the map
  // for the players until it ends.
  async function applySummonEffect(state, effect, targets) {
    // Clear the old group even if there is no board or no valid square.
    state.groups[effect.group || "summoned"] = [];
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const summon = boardFn(state, "summonToken");
    const name = effect.name || "";
    const count = Math.max(1, asInt(effect.count, 1) + (effect.attribute ? Math.max(0, resolveAttributeBonusForDamage(state, effect.attribute)) : 0));
    const area = effect.at && effect.at !== "self" && effect.at !== "target" ? state.areas?.[effect.at]?.template : null;
    if (effect.copySource) {
      const make = boardFn(state, "summonCopies");
      const fail = async () => {
        state.aborted = true;
        await postChat(state.context, { message: who + ": could not confirm the copies. Check the summoner and its abilities on the GM’s map." });
      };
      if (!make || !state.context.selectAreaTarget || !state.sourcePlacement?.id || count > 8) return fail();
      const bodies = Array.from({ length: count }, (_, i) => ({ name: "Copy " + (i + 1) + " of " + count }));
      const picks = await chooseDestinations(state, bodies, effect.within
        ? "Choose an unoccupied square within " + effect.within + "." : "Choose an unoccupied space.", effect.within);
      if (!picks) { state.aborted = true; return; }
      const spec = { summonerId: state.sourcePlacement.id, abilityName: state.action.name, copySource: effect.copySource,
        squares: picks.map(p => p.square), life: { lasts: effect.lasts, atZero: effect.atZero, withSummoner: effect.withSummoner } };
      let made;
      try { made = await make(spec); } catch { return fail(); }
      if (made?.length !== count) return fail();
      markCommitted(state);
      setTargetGroup(state, effect.group || "summoned", made);
      return;
    }
    const beside = effect.at === "target" ? liveTokenFor(state, (targets || [])[0]) : liveTokenFor(state, state.sourcePlacement);
    const square = area && Number.isFinite(Number(area.column))
      ? { column: Number(area.column), row: Number(area.row), levelId: area.levelId || "" }
      : beside && Number.isFinite(Number(beside.column)) ? { column: Number(beside.column) + Math.max(1, Number(beside.width) || 1), row: Number(beside.row), levelId: beside.levelId || "" } : null;
    if (!summon || !square || !name) {
      await postChat(state.context, { message: `${who}: summons ${count > 1 ? `${count} ` : ""}${name || "a creature"} (Director: place the token).` });
      return;
    }
    const life = { lasts: effect.lasts || "", atZero: effect.atZero || "", withSummoner: effect.withSummoner === true, replaces: effect.replaces === true };
    const result = await summon({ name, count, column: square.column, row: square.row, levelId: square.levelId, summonerId: state.sourcePlacement?.id || "", abilityName: state.action.name || "Ability", ...(life.lasts || life.atZero || life.withSummoner || life.replaces ? { life } : {}) });
    // What was summoned is a target group of its own ("summoned", or the effect's `group`), for the effects after.
    if (result?.placed && Array.isArray(result.ids) && result.ids.length) {
      const current = state.currentGroup;
      setTargetGroup(state, effect.group || "summoned", result.ids.map((id) => {
        const live = typeof state.context.getPlacementById === "function" ? state.context.getPlacementById(id) : null;
        return { ...(live && typeof live === "object" ? live : {}), id, name: (live && live.name) || result.name || name };
      }));
      state.currentGroup = current;
    }
    if (result?.missing) await postChat(state.context, { message: `${who}: no token named "${name}" is in the token library, so nothing was summoned. Director: add it, or place one by hand.` });
    else if (result?.waiting) await postChat(state.context, { message: `${who}: ${name} is waiting for the Director's page to be open; it appears when it is.` });
    else if (!result || result.skipped || !result.placed) await postChat(state.context, { message: `${who}: summons ${name} (Director: place the token).` });
    // Placed: the board has said so.
  }

  // The ability takes back what it summoned: its user's tokens from this ability (or of `name`; "any": all of theirs).
  async function applyDismissSummonsEffect(state, effect) {
    const dismiss = boardFn(state, "dismissSummons");
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const ids = effect.group ? getTargetGroup(state, effect.group).map((token) => token.id).filter(Boolean) : [];
    const result = dismiss ? await dismiss({ summonerId: state.sourcePlacement?.id || "", abilityName: effect.ability || state.action.name || "Ability", name: effect.name || "", any: effect.any === true, ids }) : null;
    if (!result || !result.removed) await postChat(state.context, { message: `${who}: ${effect.name || "what was summoned"} leaves the map (Director: remove the token if it is still there).` });
  }

  async function applyBanishEffect(state, effect, targets) {
    const list = (targets || []).filter((item) => item && item.id);
    if (!list.length) return;
    await applyConditionEffect(state, {
      kind: "condition", name: "hiddenEffect", label: effect.label || "Banished", duration: effect.duration || "endOfTurn", ...(effect.turnOf ? { turnOf: effect.turnOf } : {}),
      rider: { type: "banished" },
    }, list, {});
    await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${list.map((target) => target.name || "the target").join(", ")} ${list.length > 1 ? "are" : "is"} off the map until it ends (Director: skip ${list.length > 1 ? "their turns" : "its turn"} meanwhile).` });
  }

  // "Choose one of the following effects" (Brandon's choice popup, inside a tier or a trigger): the option picked
  // runs its effects on the effect's own targets. A `choice` card does the same for whole cards.
  async function applyChooseEffect(state, effect, targets, ctx, ownerChoice = "") {
    if (effect.perTarget) {
      const selected = [...new Map(targets.filter(t => t?.id).map(t => [t.id, t])).values()];
      // Send all questions at once, through the ordinary owner prompt. Only
      // stable positions and labels travel. Effects execute on the asker's
      // page, in pick order, once per creature. A pass goes back to the GM.
      const ask = effect.ask === "target" && boardFn(state, "askTokenOwner");
      const options = effect.options.filter(option => option.effects?.length || option.cards?.length);
      const answers = ask && options.length >= 2 && options.length <= 8 ? await Promise.all(selected.map(async target => {
        try {
          const result = await ask({
            placementId: target.id, sourcePlacement: { id: state.sourcePlacement?.id || "" },
            title: state.action.name, askedByName: state.heroName, wayOut: "Answer for this player",
            question: String(effect.prompt).replace(/\{target\}/g, target.name || "this creature"),
            choices: options.map(option => option.label),
          });
          return result?.routed ? options.find((_, index) => result.choice === "option-" + index)?.id : null;
        } catch { return null; }
      })) : [];
      for (const [index, target] of selected.entries()) {
        if (state.aborted) return;
        const acting = effect.asActor ? await actorScope(state, target) : {};
        const child = {
          ...state, ...acting, groups: { ...state.groups, subject: [target] }, currentGroup: "subject",
          choices: {}, areas: { ...state.areas }, rollTargets: [], pickedTokenTargetIds: [], strikeIds: undefined,
          actionUsedFired: true, suggestedTargetId: "", presetTargetIds: [],
        };
        if (effect.asActor) {
          // Just this token's statistics. Do not spend its surges, fire its
          // other abilities or import the original actor's damage bonuses.
          child.context = { ...child.context, getSurges: undefined, getPowerRollSuggestions: undefined };
          child.triggerPayload = null;
          child.action = { ...state.action, name: state.action.name + " · " + child.heroName, _granted: true };
        }
        await applyChooseEffect(child, { ...effect, perTarget: false, target: "subject" }, [target], ctx, answers[index]);
        if (child.aborted) state.aborted = true;
      }
      return;
    }
    // Each effectful option in this group can be assigned to one row of
    // this roll, even if the rows have different tiers. Passing is repeatable.
    let used;
    if (effect.uniquePerRoll && ctx?.rollChoices) {
      used = ctx.rollChoices.get(effect.uniquePerRoll) || new Set();
      ctx.rollChoices.set(effect.uniquePerRoll, used);
    }
    const options = (Array.isArray(effect.options) ? effect.options : [])
      .map((option, index) => ({ ...option, id: option.id || `option-${index + 1}` }))
      .filter(option => !used?.has(option.id));
    if (used && !options.some(option => option.effects?.length || option.cards?.length)) return;
    if (!options.length) return;
    const first = (targets || [])[0];
    const prompt = String(effect.prompt || "Choose one.").replace(/\{target\}/g, first?.name || "the target");
    const picked = options.find(option => option.id === ownerChoice) || await askChoice(state, { prompt, options });
    if (state.aborted || !picked) return;
    if (picked.effects?.length || picked.cards?.length) used?.add(picked.id);
    const subject = state.groups.subject?.[0]?.name;
    await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${subject ? subject + " — " : ""}${picked.label}.` });
    const group = "__chosen";
    setTargetGroup(state, group, (targets || []).filter((target) => target && target.id));
    await applyEffects(state, picked.effects || [], effect.target || group, ctx || {});
    for (let index = 0; index < (picked.cards || []).length && !state.aborted; index += 1) {
      await runBlockAt(state, picked.cards, index);
    }
  }

  // "Your surges deal poison damage" (a buff's surgeDamageType): the type the user's surge damage is dealt as, or "".
  function surgeDamageTypeFor(state) {
    const user = liveTokenFor(state, state.sourcePlacement);
    const list = Array.isArray(user?.conditions) ? user.conditions : user?.condition ? [user.condition] : [];
    const found = list.find((condition) => condition?.rider && typeof condition.rider.surgeDamageType === "string" && condition.rider.surgeDamageType);
    return found ? String(found.rider.surgeDamageType).toLowerCase() : "";
  }

  // "Spend any number of Recoveries", "for each opportunity attack you set off": a number only the table knows.
  // Asked once; then its effects run that many times ("repeat": true), or once with the number as an amount
  // ("amountFrom": { "source": "asked" }).
  async function applyAskNumberEffect(state, effect, targets, ctx) {
    const low = Math.max(0, asInt(effect.min, 0));
    const high = effect.max != null ? Math.max(low, asInt(effect.max, low)) : null;
    const first = (targets || [])[0];
    const question = `${String(effect.question || "How many?").replace(/\{target\}/g, first?.name || "the target")} (${high != null ? `${low} to ${high}` : `${low} or more`})`;
    let number = NaN;
    while (!Number.isSafeInteger(number)) {
      const answer = state.context.askActionNumber ? await state.context.askActionNumber(question) : (typeof window !== "undefined" && window.prompt ? window.prompt(question) : null);
      if (answer == null) return;
      number = String(answer).trim() === "" ? NaN : Number(answer);
    }
    number = Math.max(low, high != null ? Math.min(high, number) : number);
    await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${effect.label || "number chosen"}: ${number}.` });
    const saved = state.askedNumber;
    state.askedNumber = number;
    try {
      const group = "__asked";
      setTargetGroup(state, group, (targets || []).filter((target) => target && target.id));
      const times = effect.repeat === true ? number : number > 0 || effect.runAtZero === true ? 1 : 0;
      for (let turn = 0; turn < times; turn += 1) {
        if (state.aborted) break;
        await applyEffects(state, effect.then || [], effect.target || group, ctx || {});
      }
    } finally { state.askedNumber = saved; }
  }

  async function applyStartTurnEffect(state, effect, targets) {
    const target = Array.isArray(targets) && targets.length ? targets[0] : state.sourcePlacement;
    const placementId = target?.id || state.sourcePlacement?.id || "";
    if (!placementId) return;
    if (typeof state.context.startTurn !== "function") {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: start turn manually.`,
      });
      return;
    }
    const result = await state.context.startTurn({
      placementId,
      target: effect.target || "self",
      condition: effect.condition || "enemyPickNoActive",
      confirmOnInvalid: effect.confirmOnInvalid !== false,
      invalidMessage: effect.invalidMessage || "",
      sourceId: state.sourcePlacement?.id || "",
      sourceName: state.heroName || state.sourcePlacement?.name || "",
      abilityName: state.action?.name || "Ability",
      actionId: state.action?.id || "",
      preflightAccepted: Boolean(state.startTurnPreflightAccepted),
    });
    if (result && result.started === false && result.message) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: ${result.message}`,
      });
    }
  }

  async function preflightStartTurnEffects(state, blocks) {
    if (!Array.isArray(blocks) || typeof state.context.startTurn !== "function") return true;
    const effect = findFirstStartTurnEffectInBlocks(blocks);
    if (!effect) return true;
    const placementId = state.sourcePlacement?.id || "";
    if (!placementId) return true;
    const result = await state.context.startTurn({
      placementId,
      target: effect.target || "self",
      condition: effect.condition || "enemyPickNoActive",
      confirmOnInvalid: effect.confirmOnInvalid !== false,
      invalidMessage: effect.invalidMessage || "",
      sourceId: state.sourcePlacement?.id || "",
      sourceName: state.heroName || state.sourcePlacement?.name || "",
      abilityName: state.action?.name || "Ability",
      actionId: state.action?.id || "",
      preflight: true,
    });
    if (result?.canceled || result?.accepted === false) return false;
    if (result?.accepted) {
      state.startTurnPreflightAccepted = true;
    }
    return true;
  }

  function findFirstStartTurnEffectInBlocks(blocks) {
    for (const block of blocks || []) {
      const found = findFirstStartTurnEffectInBlock(block);
      if (found) return found;
    }
    return null;
  }

  function findFirstStartTurnEffectInBlock(block) {
    if (!block || typeof block !== "object") return null;
    if (Array.isArray(block.effects)) {
      const found = findFirstStartTurnEffectInEffects(block.effects);
      if (found) return found;
    }
    if (block.tiers && typeof block.tiers === "object") {
      for (const tier of Object.values(block.tiers)) {
        const found = findFirstStartTurnEffectInEffects(tier?.effects || []);
        if (found) return found;
      }
    }
    for (const listName of ["then", "else", "cards"]) {
      if (Array.isArray(block[listName])) {
        const found = findFirstStartTurnEffectInBlocks(block[listName]);
        if (found) return found;
      }
    }
    if (Array.isArray(block.options)) {
      for (const option of block.options) {
        const found = findFirstStartTurnEffectInBlocks(option?.cards || []);
        if (found) return found;
      }
    }
    return null;
  }

  function findFirstStartTurnEffectInEffects(effects) {
    for (const effect of effects || []) {
      if (!effect || typeof effect !== "object") continue;
      if (effect.kind === "startTurn") return effect;
      for (const nested of ["then", "else", "effects", "onFail", "onResist"]) {
        if (Array.isArray(effect[nested])) {
          const found = findFirstStartTurnEffectInEffects(effect[nested]);
          if (found) return found;
        }
      }
    }
    return null;
  }

  // The ability's melee distance: the largest melee distance among its target cards (1 when it names none).
  function abilityMeleeDistance(state) {
    let reach = 0;
    walkAutomationBlocks(state.automation, (block) => {
      const distance = block?.type === "target" ? block.distance : null;
      if (distance && (distance.form === "melee" || distance.form === "meleeOrRanged")) reach = Math.max(reach, Number(distance.value) || 0);
    });
    return reach || 1;
  }

  // A kit's melee-only (or ranged-only) damage bonus for this target: melee when it stands within the ability's melee
  // distance of the caster, ranged beyond it. When the distance can't be told, the bonus applies, as it did before.
  async function reachBonusFor(state, effect, target) {
    const bonuses = Array.isArray(effect?.reachBonuses) ? effect.reachBonuses : [];
    if (!bonuses.length) return 0;
    let squares = null;
    const sourceId = state.sourcePlacement?.id || "";
    if (sourceId && target?.id && typeof state.context.getDistanceBetween === "function") {
      try { squares = Number(await state.context.getDistanceBetween(sourceId, target.id)); } catch (_) { squares = null; }
    }
    const known = Number.isFinite(squares);
    const melee = known && squares <= abilityMeleeDistance(state);
    return bonuses.reduce((sum, bonus) => sum + (!known || (bonus.reach === "melee") === melee ? Number(bonus.amount) || 0 : 0), 0);
  }

  async function applyDamageEffect(state, effect, targets, ctx) {
    if (!targets.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} (no target).`,
      });
      return;
    }
    const baseAmount = asInt(effect.amount, 0);
    const damageMultiplier = Number(effect.multiplier) || 1;
    const attributeBonus = effect.attribute
      ? resolveAttributeBonusForDamage(state, effect.attribute) * damageMultiplier
      : 0;
    const countsCreatures = effect.amountFrom?.source === "count";
    const triggerValue = countsCreatures ? 0 : resolveTriggerValue(state, effect.amountFrom);
    let damageType = state.copyStrike?.damageType || (effect.damageType && effect.damageType !== "untyped" ? effect.damageType : "");
    const damageTypeOptions = !state.copyStrike && Array.isArray(effect.damageTypeOptions)
      ? [...new Set(effect.damageTypeOptions
        .map((value) => String(value || "").trim().toLowerCase())
        .filter(Boolean))]
      : [];
    if (damageTypeOptions.length >= 2) {
      const choice = typeof state.context.chooseDamageType === "function"
        ? await state.context.chooseDamageType({
          abilityName: state.action.name || "Ability",
          actionId: state.action?.id || "",
          options: damageTypeOptions,
        })
        : null;
      const selected = String(choice?.damageType ?? choice ?? "").trim().toLowerCase();
      if (!damageTypeOptions.includes(selected)) {
        state.aborted = true;
        return;
      }
      damageType = selected === "untyped" ? "" : selected;
      // Keep the choice in this effect-list execution context so a following
      // typed rider (for example Smolder's weakness) can inherit the exact
      // damage type that was just chosen.
      if (ctx && typeof ctx === "object") ctx.selectedDamageType = damageType;
    }
    if (ctx && typeof ctx === "object") {
      // Inheritance is intentionally limited to a choice-based damage effect
      // immediately preceding the numeric rider. Any later fixed/untyped
      // damage clears it so legacy universal weaknesses stay universal.
      ctx.selectedDamageType = damageTypeOptions.length ? damageType : "";
    }
    const lines = [];
    let visibleHidden = 0;
    const selectedSurgeBonus = await consumePowerRollSurgeBonus(state, ctx, targets);
    for (const target of targets) {
      if (state.aborted) return;
      if (!target?.id) continue;
      const surgeBonus = selectedSurgeBonus.targetId === target.id ? selectedSurgeBonus : { spent: 0, damage: 0 };
      const diceAmount = rollDiceFormula(effect.amountDice);
      let markBonus = 0;
      if (effect.markBonusDice && typeof state.context.checkMark === "function") {
        const check = await state.context.checkMark({
          predicate: effect.markPredicate || "targetJudgedBySelf",
          markType: "judgment",
          sourceId: state.sourcePlacement?.id || "",
          targetId: target.id,
        });
        if (check?.matched) markBonus = rollDiceFormula(effect.markBonusDice);
      }
      const reachBonus = await reachBonusFor(state, effect, target);
      const counted = countsCreatures ? await countAmountFor(state, effect.amountFrom, target, targets) : null;
      if (counted) {
        await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${counted.count} counted for ${target.name || "the target"} (+${counted.extra}).` });
      }
      const amountBeforeSurge = Math.max(0, baseAmount + attributeBonus + diceAmount + markBonus + triggerValue + reachBonus + (counted ? counted.extra : 0));
      // "Your surges deal poison damage": the surge part is a hit of its own, of that type.
      const surgeType = surgeBonus.damage > 0 && !state.copyStrike ? surgeDamageTypeFor(state) : "";
      const surgeApart = Boolean(surgeType) && surgeType !== String(damageType || "").toLowerCase();
      const rawAmount = Math.max(0, amountBeforeSurge + (surgeApart ? 0 : surgeBonus.damage));
      const amount = state.sourcePlacement?.summonHalfDamage ? Math.floor(rawAmount / 2) : rawAmount;
      // Nobody counted (or nothing pushed, nothing to scale) and nothing else: no hit of 0.
      if ((counted || effect.amountFrom) && amount <= 0) continue;
      const damagePayload = {
        placementId: target.id,
        ...(state.strikeIds?.has(target.id) ? { strikeId: state.strikeIds.get(target.id),
          baneConsidered: state.consideredBanes?.has(state.strikeIds.get(target.id)) === true } : {}),
        sourceId: state.sourcePlacement?.id || "",
        amount,
        damageType,
        abilityName: state.action.name || "Ability",
        actionId: state.action?.id || "",
        actionKind: getActionKind(state),
        cost: state.action?.cost || state.action?.resource_cost || state.action?.resourceCost || "",
        keywords: getAbilityKeywords(state),
      };
      if (effect.ignoreImmunity !== undefined) damagePayload.ignoreImmunity = effect.ignoreImmunity;
      // Damage from a power roll's tier is "rolled damage" (Synapse Field).
      if (ctx?.powerRollSurges) damagePayload.rolled = true;
      // This chat line shows weakness and immunity itself.
      damagePayload.chatBreakdown = true;
      if (surgeBonus.spent > 0) {
        damagePayload.includesSurge = true;
        damagePayload.surgeSpent = surgeBonus.spent;
        damagePayload.surgeDamage = surgeApart ? 0 : surgeBonus.damage;
      }
      const result =
        typeof state.context.applyDamage === "function"
          ? await state.context.applyDamage(damagePayload)
          : null;
      let surgeLine = "";
      let dropped = result?.previous > 0 && result.current != null && result.current <= 0;
      if (surgeApart && typeof state.context.applyDamage === "function") {
        const surgeHit = await state.context.applyDamage({ ...damagePayload, amount: surgeBonus.damage, damageType: surgeType, includesSurge: true, surgeSpent: surgeBonus.spent, surgeDamage: surgeBonus.damage, chatBreakdown: false });
        const landed = Math.max(0, Number.isFinite(surgeHit?.amount) ? surgeHit.amount : surgeBonus.damage);
        dropped ||= surgeHit?.previous > 0 && surgeHit.current != null && surgeHit.current <= 0;
        state.damageDealt = asInt(state.damageDealt, 0) + landed;
        if (target?.id) (state.damageTo ||= {})[target.id] = asInt(state.damageTo[target.id], 0) + landed;
        surgeLine = `${surgeHit?.name || target.name || "Target"} takes ${landed} ${surgeType} damage from ${surgeBonus.spent > 1 ? `${surgeBonus.spent} surges` : "a surge"}.`;
      }
      state.damageDealt = asInt(state.damageDealt, 0) + Math.max(0, Number.isFinite(result?.amount) ? result.amount : amount);
      // To each creature too, for the record of what this ability did (recordAbilityUse).
      if (target?.id) (state.damageTo ||= {})[target.id] = asInt(state.damageTo[target.id], 0) + Math.max(0, Number.isFinite(result?.amount) ? result.amount : amount);
      if (dropped && effect.onZero?.length) await applyPotencyBranch(state, [target], effect.onZero, ctx);
      const hidden = Boolean(result?.hidden || target.hidden || target.placement?.hidden);
      if (hidden) {
        visibleHidden += 1;
        continue;
      }
      const targetName = result?.name || target.name || "Target";
      const finalAmount = Number.isFinite(result?.amount) ? result.amount : amount;
      const adjustments = [];
      if (surgeBonus.damage > 0 && !surgeApart) adjustments.push(`+${surgeBonus.damage} surge`);
      if (Number.isFinite(result?.vulnerability) && result.vulnerability > 0) adjustments.push(`+${result.vulnerability} weakness`);
      if (result?.immunityAll && result.immunity > 0) adjustments.push("immune");
      else if (Number.isFinite(result?.immunity) && result.immunity > 0) adjustments.push(`-${result.immunity} immunity`);
      if (Number.isFinite(result?.ignoredImmunity) && result.ignoredImmunity > 0) adjustments.push(`${result.ignoredImmunity} immunity ignored`);
      const adjustmentText = !result?.hideHitPointValues && adjustments.length
        ? ` (${amountBeforeSurge}${damageType ? ` ${damageType}` : ""} ${adjustments.join(" ")} = ${finalAmount})`
        : "";
      const remaining = result?.hideHitPointValues ? "" : result?.max !== null && result?.max !== undefined
        ? ` (${result.current}/${result.max} stamina remaining)`
        : result?.current !== undefined
          ? ` (${result.current} stamina remaining)`
          : "";
      lines.push(`${targetName} takes ${finalAmount}${damageType ? ` ${damageType}` : ""} damage${adjustmentText}${remaining}.`);
      if (surgeLine) lines.push(surgeLine);
    }
    const visible = lines.length ? lines.join("\n") : visibleHidden ? "Hidden targets are affected." : "No damage applied.";
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}:\n${visible}`,
    });
  }

  async function applyConditionEffect(state, effect, targets, ctx = {}) {
    if (!targets.length) return;
    const duration = mapConditionDuration(effect.duration);
    const isNumeric = effect.name === "damageWeakness" || effect.name === "damageImmunity";
    // For "other" surface the free-text description as the visible condition
    // name. damageWeakness / damageImmunity keep their canonical name so the
    // damage handler can recognize them; their numeric riders flow through
    // the condition object.
    const name = !isNumeric && effect.name === "other" && effect.text ? effect.text : effect.name;
    for (const target of targets) {
      if (state.aborted) return;
      if (!target?.id) continue;
      const conditionPayload = { name, duration };
      if (ctx?.potencyRecord) conditionPayload.potency = { ...ctx.potencyRecord };
      // Whose turn ends it: the bearer's (the book's EoT) unless the effect says the user's ("until the end of your
      // next turn"); "until the start of your next turn" is the user's unless it says the target's.
      if (effect.duration === "startOfTurn") {
        conditionPayload.durationAt = "start";
        conditionPayload.turnOf = effect.turnOf === "target" ? "target" : "source";
      } else if (effect.duration === "endOfTurn" && effect.turnOf === "source") {
        conditionPayload.turnOf = "source";
      }
      if (isNumeric) {
        // "Weakness equal to your Might score": this user's characteristic, now.
        conditionPayload.amount = effect.amount === "all" ? "all"
          : Math.max(0, asInt(effect.amount, 0) + (effect.attribute ? resolveAttributeBonusForDamage(state, effect.attribute) * Math.max(1, asInt(effect.multiplier, 1)) : 0));
        if (effect.stacks === true) conditionPayload.stacks = true;
        const damageType = effect.damageType || ctx.selectedDamageType || "";
        if (damageType) conditionPayload.damageType = damageType;
        if (effect.onlyUntyped || effect.exceptDamageTypes?.length || effect.untilDealsDamage) {
          conditionPayload.rider = {
            ...(effect.onlyUntyped ? { onlyUntyped: true } : {}),
            ...(effect.exceptDamageTypes?.length ? { exceptDamageTypes: [...effect.exceptDamageTypes] } : {}),
            ...(effect.untilDealsDamage ? { untilDealsDamage: true } : {}),
          };
        }
      }
      if (effect.name === "hiddenEffect") {
        conditionPayload.hidden = true;
        // A buff: its label shows on the token (hidden effects otherwise show only as a badge).
        if (effect.shown === true) conditionPayload.shown = true;
        conditionPayload.label = effect.label || effect.text || "Hidden effect";
        if (effect.rider && typeof effect.rider === "object") {
          conditionPayload.rider = JSON.parse(JSON.stringify(effect.rider));
        }
        if (effect.consume) conditionPayload.consume = effect.consume;
        // A cumulative buff: its numbers are added to the one of the same name already there.
        if (effect.stacks === true) conditionPayload.stacks = true;
        if (effect.sourceId) conditionPayload.sourceId = effect.sourceId;
        conditionPayload.sourceName = effect.sourceName || state.heroName || "";
        conditionPayload.sourceAbility = effect.sourceAbility || state.action?.name || "";
      }
      if (effect.sourceId && !conditionPayload.sourceId) {
        conditionPayload.sourceId = effect.sourceId;
      }
      if (effect.sourceName && !conditionPayload.sourceName) {
        conditionPayload.sourceName = effect.sourceName;
      }
      if (effect.sourceAbility && !conditionPayload.sourceAbility) {
        conditionPayload.sourceAbility = effect.sourceAbility;
      }
      if (Array.isArray(effect.riders) && effect.riders.length) {
        conditionPayload.riders = JSON.parse(JSON.stringify(effect.riders));
        // Objects have no turn. Resolve an alternate clock once so the board
        // can persist the rider exactly like an ordinary round-end effect.
        if (conditionPayload.riders.some(r => r.objectWhen)) {
          const token = liveTokenFor(state, target);
          const facts = await state.context.getTargetFacts?.(target.id);
          const kind = facts?.kind || token?.entityKind || (token?.monster || token?.characterId ? "creature" : null);
          const object = kind ? kind === "object" : await askAutomationPrompt(state, {
            question: "Is " + (target.name || "this target") + " an object for this use?",
            yesLabel: "Object", noLabel: "Creature",
          }, [target]);
          for (const rider of conditionPayload.riders) {
            if (rider.objectWhen && object) rider.when = rider.objectWhen;
            delete rider.objectWhen;
          }
        }
        // A rider's amount "equal to your Might score" is this user's score as it is now: the number is written into
        // the rider, which runs later with nobody's sheet at hand.
        conditionPayload.riders.forEach((rider) => {
          (Array.isArray(rider?.effects) ? rider.effects : []).forEach((inner) => {
            if (!inner || !inner.attribute) return;
            inner.amount = Math.max(0, asInt(inner.amount, 0) + resolveAttributeBonusForDamage(state, inner.attribute) * Math.max(1, asInt(inner.multiplier, 1)));
            delete inner.attribute;
            delete inner.multiplier;
          });
        });
        if (!conditionPayload.sourceName) {
          conditionPayload.sourceName = state.heroName || state.sourcePlacement?.name || "";
        }
        if (!conditionPayload.sourceAbility) {
          conditionPayload.sourceAbility = state.action?.name || "";
        }
      }
      // "Frightened of the ally", "taunted by a willing ally": the creature the condition is tied to is one picked
      // when the ability is used ("source": a target group's name, or eventSource / eventTarget / eventActor).
      if (effect.source) {
        const tiedTo = getTargetGroup(state, effect.source)[0];
        if (tiedTo?.id) { conditionPayload.sourceId = tiedTo.id; conditionPayload.sourceName = tiedTo.name || ""; }
      }
      if (effect.tether) {
        conditionPayload.rider = { ...conditionPayload.rider, tether: { ...effect.tether } };
        if (!conditionPayload.sourceId) conditionPayload.sourceId = state.sourcePlacement?.id || "";
      }
      // "One save ends both": effects with the same `link` from one use of an ability end together.
      if (effect.link) {
        if (!state.linkSeed) state.linkSeed = `${state.sourcePlacement?.id || "x"}:${Date.now().toString(36)}`;
        conditionPayload.rider = { ...(conditionPayload.rider || {}), link: `${state.linkSeed}:${effect.link}` };
      }
      // "Until the end of the round" and "until you are dying": the board ends these when the round ends, or when
      // the creature that used the ability starts dying. Until then they last the encounter.
      if (effect.duration === "endOfRound") conditionPayload.rider = { ...(conditionPayload.rider || {}), endsAt: "roundEnd" };
      if (effect.duration === "endOfNextRound") {
        const round = Math.max(0, asInt(boardFn(state, "combatClock")?.()?.round, 0));
        conditionPayload.rider = { ...(conditionPayload.rider || {}), endsAt: "roundEnd", throughRound: round + 1 };
      }
      if (effect.duration === "untilSourceDying") {
        conditionPayload.rider = { ...(conditionPayload.rider || {}), untilSourceDying: true };
        if (!conditionPayload.sourceId) conditionPayload.sourceId = state.sourcePlacement?.id || "";
      }
      const landed = await state.context.applyCondition?.({
        placementId: target.id,
        condition: conditionPayload,
        sourceId: state.sourcePlacement?.id || "",
        sourceName: state.heroName || state.sourcePlacement?.name || "",
        // Which ability it came from, kept on the condition (a reaction that cancels the ability takes it off again).
        abilityName: state.action?.name || "",
      });
      // The creature can't be given it (a buff's conditionImmunity): the board has said why.
      if (landed?.immune || landed?.negated) (ctx.immuneTargets ||= []).push(target.id);
    }
    if (ctx.immuneTargets?.length && ctx.immuneTargets.length >= targets.filter((target) => target?.id).length) { ctx.immuneTargets = null; return; }
    ctx.immuneTargets = null;
    // Said with the number it came to ("weakness 2"), not the 0 a characteristic was added to.
    const saidAmount = isNumeric && effect.attribute && effect.amount !== "all"
      ? Math.max(0, asInt(effect.amount, 0) + resolveAttributeBonusForDamage(state, effect.attribute) * Math.max(1, asInt(effect.multiplier, 1)))
      : null;
    const describedEffect = {
      ...effect,
      ...(isNumeric && !effect.damageType && ctx.selectedDamageType ? { damageType: ctx.selectedDamageType } : {}),
      ...(saidAmount !== null ? { amount: saidAmount } : {}),
    };
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: applies ${P.describeEffect(describedEffect)}.`,
    });
  }

  async function applyIfStrainedEffect(state, effect, _targets, ctx) {
    const strained = isCasterStrained(state);
    const branch = strained ? effect.then : effect.else;
    if (!Array.isArray(branch) || !branch.length) return;
    // Branch goes to the wrapper's own target, else the current target group (as ifPrompt).
    await applyEffects(state, branch, effect.target || null, ctx);
  }

  function formatPromptQuestion(effect, targets) {
    const firstTarget = targets?.[0]?.name || "the target";
    return String(effect.question || "Confirm?")
      .replace(/\{target\}/g, firstTarget);
  }

  async function askAutomationPrompt(state, effect, targets) {
    const question = formatPromptQuestion(effect, targets);
    if (typeof document === "undefined" || !document.body) {
      return global.confirm(question);
    }
    const host = makeHost("Confirm", state.action.name || "Ability Automation", "prompt", state.context?.automationAnchor || null);
    host.querySelector("[data-power-roll-body]").innerHTML = `
      <section class="power-roll-runner__section power-roll-runner__section--compact">
        <div class="power-roll-runner__ability">
          <h3>${escapeHtml(state.action.name || "Unnamed Ability")}</h3>
          <p>${escapeHtml(question)}</p>
        </div>
        <div class="power-roll-runner__actions">
          <button type="button" class="dice-btn dice-btn-primary" data-if-prompt-answer="yes">${escapeHtml(effect.yesLabel || "Yes")}</button>
          <button type="button" class="dice-btn dice-btn-secondary" data-if-prompt-answer="no">${escapeHtml(effect.noLabel || "No")}</button>
        </div>
      </section>
    `;
    return new Promise((resolve) => {
      const finish = (value) => {
        host.removeEventListener("click", onClick);
        host.removeEventListener("automation-cancel", onCancel);
        closeRunner();
        resolve(value);
      };
      const onClick = (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const answer = target?.closest("[data-if-prompt-answer]")?.getAttribute("data-if-prompt-answer");
        if (answer === "yes") finish(true);
        if (answer === "no") finish(false);
      };
      const onCancel = () => {
        state.aborted = true;
        finish(false);
      };
      host.addEventListener("click", onClick);
      host.addEventListener("automation-cancel", onCancel);
    });
  }

  // "ask": "target" (Brandon, November 25, 2026: questions "often get attributed to the wrong player instead of to
  // who they should"). The question is each target's own to answer ("spend a Recovery?"), so each target's player is
  // asked on their own screen, the Director for a creature with no player. The board sends it (askTokenOwner) and
  // answers { routed: true, answer } once it is answered there, or { routed: false } when this page should ask: the
  // target is the clicker's own, or the clicker pressed "Answer it myself" while waiting. Every owner is asked at
  // once; what is asked here is asked one at a time after. The branch is then applied to that target alone.
  async function applyIfPromptForEachOwner(state, effect, targets, ctx) {
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const sent = await Promise.all(targets.map(async (target) => {
      try {
        return (await state.context.askTokenOwner({
          placementId: target.id,
          question: formatPromptQuestion(effect, [target]),
          yesLabel: effect.yesLabel || "Yes",
          noLabel: effect.noLabel || "No",
          title: state.action.name || "Ability",
          askedByName: state.heroName || "",
          sourcePlacement: state.sourcePlacement ? { id: state.sourcePlacement.id, name: state.sourcePlacement.name } : null,
        })) || null;
      } catch (error) {
        return null;
      }
    }));
    for (let index = 0; index < targets.length; index += 1) {
      if (state.aborted) return;
      const target = targets[index];
      const theirs = sent[index]?.routed === true && typeof sent[index].answer === "boolean";
      const answer = theirs ? sent[index].answer : await askAutomationPrompt(state, effect, [target]);
      if (state.aborted) return;
      await postChat(state.context, {
        message: `${who}: ${formatPromptQuestion(effect, [target])} ${answer ? effect.yesLabel || "Yes" : effect.noLabel || "No"}${theirs ? ` (answered by ${sent[index].by === "gm" ? "the Director" : sent[index].by || "its player"})` : ""}.`,
      });
      const branch = answer ? effect.then : effect.else;
      if (!Array.isArray(branch) || !branch.length) continue;
      await applyEffects(state, branch, effect.target || null, { ...ctx, tierTarget: target, tierGroup: effect.target || null, ownerAsked: true });
    }
  }

  async function applyIfPromptEffect(state, effect, targets, ctx) {
    if (effect.ask === "target" && targets.length && typeof state.context.askTokenOwner === "function") {
      return applyIfPromptForEachOwner(state, effect, targets, ctx);
    }
    const answer = await askAutomationPrompt(state, effect, targets);
    if (state.aborted) return;
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ${formatPromptQuestion(effect, targets)} ${answer ? effect.yesLabel || "Yes" : effect.noLabel || "No"}.`,
    });
    const branch = answer ? effect.then : effect.else;
    if (!Array.isArray(branch) || !branch.length) return;
    await applyEffects(state, branch, effect.target || null, ctx);
  }

  // Strained = caster's heroic resource has dipped below 0. The Talent class's
  // Clarity rules push the resource into the negatives intentionally; the only
  // engine signal we need is "is the value < 0 right now". Read from the hero
  // snapshot that the panel passed in at runner.open().
  function isCasterStrained(state) {
    const value = state.hero?.resource?.value;
    if (value === null || value === undefined || value === "") return false;
    const parsed = asInt(value, 0);
    return parsed < 0;
  }

  // A delayed response reverses only the part of the hit the target did not have to take.
  // The board receives the accepted hit's regular and temporary pools through the existing adapter.
  // "You take no damage from the triggering ability and ignore its effects" (ability-ward.js). The damage that set
  // the trigger off is given back, what that ability already put on the reactor is taken off, and a ward on the
  // reactor lets nothing more of it land until the ability has finished.
  async function applyNegateTriggeringEffect(state, effect) {
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    const payload = state.triggerPayload?.payload && typeof state.triggerPayload.payload === "object" ? state.triggerPayload.payload : state.triggerPayload || null;
    const self = state.sourcePlacement;
    const sourceId = payload?.sourceId || payload?.actorId || "";
    const abilityName = payload?.abilityName || "";
    if (!payload || !self?.id || !sourceId) {
      await postChat(state.context, { message: `${who}: nothing set this off, so there is nothing to cancel.` });
      return;
    }
    const amount = asInt(payload.amount, 0);
    const hitId = payload.placementId || payload.targetId || "";
    let reduction;
    if (effect.damage !== false && amount > 0 && hitId === self.id && typeof state.context.applyHeal === "function") {
      reduction = await state.context.applyHeal({
        placementId: self.id, amount, allowTempHp: false, abilityName: state.action.name || "Ability",
        damageRefund: { pools: payload.damagePools || null, take: 0 },
      });
    }
    const drop = boardFn(state, "removeConditionsFromAbility");
    const dropped = effect.effects !== false && drop ? await drop({ placementId: self.id, sourceId, abilityName }) : null;
    if (effect.effects !== false) {
      await applyConditionEffect(state, {
        kind: "condition", name: "hiddenEffect", label: `Ignores ${abilityName || "that ability"}`, duration: "endOfTurn",
        sourceId, sourceName: payload.sourceName || payload.actorName || "",
        rider: { type: "ignoreAbility", sourceId, abilityName },
      }, [{ id: self.id, name: self.name || state.heroName || "" }], {});
    }
    const said = [];
    if (effect.damage !== false && amount > 0 && hitId === self.id) {
      said.push(reduction?.needsReview || !state.context.applyHeal
        ? `needs a GM check to cancel ${amount} damage. ${reduction?.reason || "Check both Stamina pools."}`
        : `takes none of the ${amount} damage`);
    }
    if (effect.effects !== false) said.push(`ignores ${abilityName ? `${abilityName}'s` : "its"} effects${dropped?.removed ? ` (${dropped.removed} taken off)` : ""}`);
    await postChat(state.context, { message: `${who}: ${state.heroName} ${said.join(" and ") || "is unaffected"}.` });
  }

  async function applyCatchFall(state) {
    const event = state.triggerPayload?.payload || state.triggerPayload || {};
    const catcher = state.sourcePlacement?.id, ally = event.targetId;
    const answer = boardFn(state, "answerStrike");
    const label = state.action.name || "Catch";
    const review = "GM, check prone and any broken floors or objects. Neither was changed by the catch.";
    if (!answer || !event.fallId?.startsWith?.("fall:") || !ally || !catcher || ally === catcher) {
      return postChat(state.context,{message:label + " — no matching fall recorded. Check both tokens with the GM. " + review});
    }
    // The faller's receipt owns the catch. A different reaction cannot also
    // protect another creature sharing the landing square.
    const lines = [];
    for (const id of [ally, ...(event.landedOn?.includes(catcher) ? [catcher] : [])]) {
      const token = liveTokenFor(state, {id});
      const name = token?.name || (id === ally ? "Falling ally" : state.heroName);
      const result = await answer({ id:event.fallId, sourceId:ally, placementId:id, mode:"redirect", label });
      if (result?.duplicate) {
        lines.push("This fall already has a catch.");
        break;
      }
      if (!result || result.needsReview) {
        lines.push("Check " + name + " with the GM before adjusting Stamina.");
        break;
      }
      lines.push(name + (result.amount ? " regained " + result.refunded + " Stamina from this fall." : " takes no damage from this fall."));
    }
    await postChat(state.context, {message:[label, ...lines, review].join(" ")});
  }

  async function applyStrikeAnswer(state, effect, targets) {
    const event = state.triggerPayload?.payload || state.triggerPayload || {};
    const label = state.action.name || "Reaction";
    const answer = boardFn(state, "answerStrike");
    const strike = event.actionName || "the strike";
    const replacement = effect.replacement === "self" ? state.sourcePlacement : effect.replacement === "target" && targets?.[0];
    const instruction = effect.mode === "redirect"
      ? (replacement ? "" : "Choose a new legal target. ") + "Redo " + strike + " against "
        + (replacement?.name || (effect.replacement === "self" ? state.heroName : "that target")) + " without spending another action."
        + (effect.halfOnRedirect ? " The replacement takes half damage, rounded down, even if normally ineligible." : "")
      : effect.mode === "half" ? "Halve the triggering damage, rounding down." : "Apply a bane to " + strike + ".";
    if (!event.strikeId || !event.targetId || !event.sourceId || !answer) {
      await postChat(state.context, { message: label + ": " + instruction + " No original hit was identified. Check it with the Director." });
      return;
    }
    const result = await answer({ id: event.strikeId, placementId: event.targetId, sourceId: event.sourceId, mode: effect.mode, label });
    if (result?.duplicate) { state.aborted = true; return; }
    let message;
    if (!result || result.needsReview) message = "Check the original hit with the Director before adjusting Stamina. " + instruction;
    else if (result.amount) {
      message = strike + " dealt " + result.amount + " damage to " + (event.targetName || state.context.getPlacementById?.(event.targetId)?.name || "the target") + ". " + result.refunded + " returned. ";
      message += effect.mode === "half" ? (result.amount - result.refunded) + " damage remains."
        : (effect.mode === "bane" ? "Redo the strike with a bane without spending another action." : instruction) + " Check any other effects of the original strike.";
    } else message = effect.mode === "half" ? "The original strike will deal half damage."
      : effect.mode === "bane" ? "A bane applies to the original strike. If the roll already closed, redo it with a bane." : instruction;
    await postChat(state.context, { message: label + ": " + message });
  }

  async function applyTriggeringDamageReduction(state, effect) {
    const payload = state.triggerPayload?.payload && typeof state.triggerPayload.payload === "object"
      ? state.triggerPayload.payload
      : state.triggerPayload || null;
    const originalAmount = asInt(payload?.amount, 0);
    if (!payload || originalAmount <= 0) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: no triggering damage event is in scope.`,
      });
      return;
    }
    const reduction = effect.kind === "reduceTriggeringDamage"
      ? await readActionNumber(state, effect.amount, "Damage reduction") : null;
    if (state.aborted) return;
    const taken = reduction ? Math.max(0, originalAmount - Math.max(0, reduction.value))
      : effect.rounding === "up" ? Math.ceil(originalAmount / 2) : Math.floor(originalAmount / 2);
    const refund = Math.max(0, originalAmount - taken);
    const placementId = payload.placementId || payload.targetId || state.sourcePlacement?.id || "";
    if (!placementId) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: damage refund had no placement id. Apply manually.`,
      });
      return;
    }
    if (!refund) {
      // Already at minimum (1 damage → ceil = 1 → refund 0). Nothing to do.
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: triggering damage is unchanged (took ${taken}).`,
      });
      return;
    }
    if (typeof state.context.applyHeal !== "function") {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: refund ${refund} stamina (heal hook missing — apply manually).`,
      });
      return;
    }
    const result = await state.context.applyHeal({
      placementId,
      amount: refund,
      damageRefund: { pools: payload.damagePools || null, take: taken },
      allowTempHp: false,
      abilityName: state.action.name || "Ability",
    });
    if (result?.needsReview) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: reduce ${originalAmount} damage to ${taken}. ${result.reason}`,
      });
      return;
    }
    const targetName = result?.name || state.heroName || "Caster";
    const display = result?.max !== null && result?.max !== undefined
      ? `${result.current}/${result.max}`
      : result?.current !== undefined
        ? `${result.current}`
        : "?";
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ${reduction?.label ? reduction.label + ". " : ""}${targetName} takes ${taken} of ${originalAmount} (refunded ${result?.change ?? refund} Stamina${result?.hideHitPointValues ? "" : `; ${display}${result?.temp ? ` +${result.temp} temporary` : ''}`}).`,
    });
  }

  function mapConditionDuration(duration) {
    switch (duration) {
      case "saveEnds": return "save-ends";
      case "endOfTurn": return "end-of-turn";
      // Until the start of a turn: a turn-linked condition too; the payload says it ends at the start (durationAt).
      case "startOfTurn": return "end-of-turn";
      case "endOfEncounter": return "end-of-encounter";
      case "untilDying": return "until-dying";
      // Kept as lasting the encounter, with what ends it sooner written on the condition's rider (see below).
      case "endOfRound": return "end-of-encounter";
      case "endOfNextRound": return "end-of-encounter";
      case "untilSourceDying": return "end-of-encounter";
      default: return "instantaneous";
    }
  }

  // True when the creature's own player, asked on their page, said no. Nobody to ask (it is this user's creature, or
  // the board cannot send questions): false, and the Recovery is spent as it always was.
  async function ownerDeclinesRecovery(state, target, recoveries) {
    if (typeof state.context.askTokenOwner !== "function") return false;
    const many = recoveries > 1;
    const question = `Does ${target.name || "the target"} spend ${many ? `${recoveries} Recoveries` : "a Recovery"} to regain Stamina?`;
    const labels = { yesLabel: many ? "Spend them" : "Spend a Recovery", noLabel: "No" };
    let outcome = null;
    try {
      outcome = await state.context.askTokenOwner({
        placementId: target.id, question, ...labels,
        title: state.action?.name || "Ability", askedByName: state.heroName || "",
        sourcePlacement: state.sourcePlacement ? { id: state.sourcePlacement.id, name: state.sourcePlacement.name } : null,
      });
    } catch (error) { outcome = null; }
    if (outcome?.routed) {
      await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${question} ${outcome.answer ? labels.yesLabel : labels.noLabel} (answered by ${outcome.by === "gm" ? "the Director" : outcome.by || "its player"}).` });
      return outcome.answer !== true;
    }
    // "Answer it myself": this user answers for the creature.
    if (outcome?.reason === "asker") return !(await askAutomationPrompt(state, { question, ...labels }, [target]));
    return false;
  }

  async function applyHealEffect(state, effect, targets, ctx, allowTempHp) {
    if (!targets.length) return;
    const recoveries = asInt(effect.recoveries, 0);
    const recoverySource = String(effect.recoverySource || "target").trim().toLowerCase();
    const recoveryFromSelf = recoveries && ["self", "source", "caster"].includes(recoverySource);
    const selfRecoveryTarget = recoveryFromSelf && state.sourcePlacement?.id
      ? state.sourcePlacement
      : null;
    const attributeBonus = effect.attribute
      ? resolveAttributeBonusForDamage(state, effect.attribute)
      : 0;
    const countsCreatures = effect.amountFrom?.source === "count";
    const triggerValue = countsCreatures ? 0 : resolveTriggerValue(state, effect.amountFrom);
    const flatAmount = Math.max(0, asInt(effect.amount, 0) + attributeBonus * Math.max(1, asInt(effect.multiplier, 1)) + triggerValue);

    if (!recoveries && !flatAmount && !countsCreatures) return;

    const lines = [];
    for (const target of targets) {
      if (state.aborted) return;
      if (!target?.id) continue;

      // Resolve the actual heal amount for this target. With `recoveries`,
      // the VTT hook spends the target's recovery counter and returns their
      // recovery value. Older hosts can still provide only the read hook, in
      // which case chat reminds the player to decrement recoveries manually.
      let amount = flatAmount;
      // "Regain 2 Stamina for each ally adjacent to you": counted for this target.
      if (countsCreatures) {
        const counted = await countAmountFor(state, effect.amountFrom, target, targets);
        amount += counted.extra;
        if (!amount && !recoveries) continue;
      }
      let recoveryValueUsed = 0;
      let recoveryUnknown = false;
      let recoverySpent = 0;
      let recoveryManualDecrement = false;
      let recoverySourceName = recoveryFromSelf ? state.heroName : target.name || "Target";
      if (recoveries) {
        const recoveryTarget = selfRecoveryTarget || target;
        recoverySourceName = recoveryTarget.name || recoverySourceName;
        // A Recovery is its creature's own to spend. Another player's hero: that player is asked first, on their own
        // page. This user's own creature, or a question the recipe already put to that player: no question, as before.
        if (recoveryTarget?.id && !recoveryFromSelf && !ctx?.ownerAsked && await ownerDeclinesRecovery(state, recoveryTarget, recoveries)) {
          lines.push(`${recoveryTarget.name || "Target"}: does not spend a Recovery.`);
          continue;
        }
        if (!recoveryTarget?.id) {
          lines.push(`${recoveryFromSelf ? state.heroName : target.name || "Target"}: recovery spend skipped (missing placement).`);
          recoveryUnknown = true;
        } else {
          const spent = typeof state.context.spendRecoveryForTarget === "function"
            ? await state.context.spendRecoveryForTarget({
                placementId: recoveryTarget.id,
                recoveries,
                abilityName: state.action.name || "Ability",
              })
            : null;
          if (spent?.skipped) {
            lines.push(`${recoveryTarget.name || state.heroName || "Recovery source"}: recovery spend skipped (${spent.reason || "unavailable"}).`);
          } else if (Number.isFinite(spent?.recoveryValue) && spent.recoveryValue > 0) {
            recoverySpent = asInt(spent.spent, recoveries);
            recoverySourceName = spent.name || recoverySourceName;
            recoveryValueUsed = Math.trunc(spent.recoveryValue) * recoverySpent;
            amount = recoveryValueUsed + flatAmount;
          } else {
            const resolved = typeof state.context.getRecoveryValueForTarget === "function"
              ? await state.context.getRecoveryValueForTarget({ placementId: recoveryTarget.id })
              : null;
            if (Number.isFinite(resolved?.recoveryValue) && resolved.recoveryValue > 0) {
              recoverySpent = recoveries;
              recoveryManualDecrement = true;
              recoveryValueUsed = Math.trunc(resolved.recoveryValue) * recoveries;
              amount = recoveryValueUsed + flatAmount;
            } else {
              recoveryUnknown = true;
            }
          }
        }
      }

      if (!amount) {
        if (recoveryUnknown) {
          lines.push(`${target.name || "Target"}: spend ${recoveries} recovery → heal recovery value (apply manually).`);
        }
        continue;
      }

      const result = typeof state.context.applyHeal === "function"
        ? await state.context.applyHeal({
            placementId: target.id,
            amount,
            allowTempHp,
            ...(effect.excessToTemp ? { excessToTemp: true } : {}),
            abilityName: state.action.name || "Ability",
          })
        : null;
      if (!result) {
        lines.push(`${target.name || "Target"}: heal not applied (no hook).`);
        continue;
      }
      const targetName = result.name || target.name || "Target";
      const max = result.max;
      const current = result.current;
      const display = max !== null && max !== undefined ? `${current}/${max}` : `${current}`;
      // Temporary Stamina is its own number (October 2026): gaining it keeps the higher of held and gained.
      const tempNow = Number.isFinite(Number(result.temp)) ? Number(result.temp) : null;
      const overage = effect.excessToTemp && amount > result.change
        ? ` (${amount - result.change} excess as temporary Stamina, keep the higher)` : "";
      const finalRecoveryNote = recoveries && recoveryValueUsed
        ? ` (spent ${recoverySpent || recoveries} ${recoverySourceName} recovery -> ${recoveryValueUsed}${flatAmount ? `+${flatAmount}` : ""}${recoveryManualDecrement ? "; decrement recoveries on sheet" : ""})`
        : "";
      if (allowTempHp) {
        lines.push(`${targetName} gains ${amount} temporary stamina${tempNow !== null && tempNow > amount ? ` (keeps ${tempNow}, the higher)` : ""}${finalRecoveryNote}${result.hideHitPointValues ? "" : ` (${display}${tempNow ? ` +${tempNow}` : ""})`}.`);
        continue;
      }
      lines.push(`${targetName} recovers ${result.change ?? amount} stamina${overage}${finalRecoveryNote}${result.hideHitPointValues ? "" : ` (${display})`}.`);
    }
    if (lines.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}:\n${lines.join("\n")}`,
      });
    }
  }

  // Where a push, pull or slide is measured from when it is not the user (Brandon, November 29, 2026): another
  // creature ("each enemy adjacent to the target is pushed away from it"), or the middle of an area that was placed
  // ("pulled toward the centre of the area"). Null: the user, as always.
  function forcedMoveOrigin(state, effect) {
    const from = effect?.from;
    if (!from || from === "self") return null;
    const areaName = typeof from === "object" ? String(from.area || "") : from === "area" ? String(state.currentArea || "") : "";
    if (typeof from === "object" || from === "area") {
      const template = state.areas?.[areaName]?.template;
      const column = Number(template?.column);
      const row = Number(template?.row);
      if (!Number.isFinite(column) || !Number.isFinite(row)) return null;
      const width = Math.max(1, Number(template.width) || 1);
      const height = Math.max(1, Number(template.height) || 1);
      return { column: column + Math.floor((width - 1) / 2), row: row + Math.floor((height - 1) / 2), width: 1, height: 1, name: "the middle of the area", ...(template.levelId ? { levelId: template.levelId } : {}) };
    }
    const token = getTargetGroup(state, String(from))[0];
    return token?.id ? { id: token.id, name: token.name || "" } : null;
  }

  async function applyForcedMovementEffect(state, effect, targets) {
    // "If the target can't be teleported this way, you can't push them": said, never enforced (the push is still
    // offered and can be skipped; Brandon, November 28, 2026: "Don't stop the whole ability").
    if (effect.afterTeleport) {
      const stayed = targets.filter((target) => target?.id && !state.teleported?.has(target.id));
      if (stayed.length) await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${stayed.map((target) => target.name || "the target").join(", ")} was not teleported. By the book there is then no ${effect.verb || "push"}: skip it to follow that.` });
    }
    if (!targets.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} (no target).`,
      });
      return;
    }
    const verb = effect.verb || "push";
    const distance = P.resolveForcedMovementDistance
      ? P.resolveForcedMovementDistance(effect, state.context)
      : asInt(effect.distance, 0);
    if (!distance) return;
    if (typeof state.context.forceMove !== "function") {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} — forced movement not available.`,
      });
      return;
    }

    const lines = [];
    const origin = forcedMoveOrigin(state, effect);
    if (effect.from && effect.from !== "self" && !origin) lines.push("Nothing to measure it from: measured from the user.");
    for (const target of targets) {
      if (state.aborted) return;
      if (!target?.id) continue;
      // The creature it is measured from is not moved by it.
      if (origin?.id && origin.id === target.id) continue;
      const before = liveTokenFor(state, target);
      const moveStart = Number.isFinite(before?.column) && Number.isFinite(before?.row)
        ? { column: before.column, row: before.row, levelId: before.levelId, flightHeight: before.flightHeight } : null;
      const result = await state.context.forceMove({
        movement: verb,
        verb,
        distance,
        upTo: Boolean(effect.upTo),
        ...(origin ? { origin } : {}),
        ...(effect.towardOrigin && origin ? { towardOrigin: true, verbLabel: "Slide toward " + origin.name } : {}),
        ...(effect.shiftIntoVacated ? { returnVacated: true } : {}),
        // "Lifted 3 squares": all of it goes up, with no question about how much.
        ...(effect.up === "all" ? { verticalAll: true } : {}),
        // "Reduced by the target's Might score": the target's own characteristic changes the distance.
        ...(effect.targetAttribute ? { targetAdjust: { attribute: effect.targetAttribute, multiplier: asInt(effect.targetMultiplier, -1) || -1 } } : {}),
        targetId: target.id,
        target,
        sourcePlacement: state.sourcePlacement || null,
        sourceTraits: state.sourceTraits || {},
        keywords: getAbilityKeywords(state),
        abilityName: state.action.name || "Ability",
        ...(effect.ignoreStability !== undefined ? { ignoreStability: effect.ignoreStability } : {}),
        ...(effect.ignoreRestrained === true ? { ignoreRestrained: true } : {}),
      });
      if (!result || result.skipped) {
        lines.push(`${target.name || "Target"}: ${verb} ${distance} skipped.`);
        continue;
      }
      const moved = result.movedDistance ?? distance;
      // Squares this ability moved each creature ("for each square you push the target": amountFrom pushedSquares).
      (state.forcedMoved ||= {})[target.id] = (state.forcedMoved[target.id] || 0) + Math.max(0, moved);
      state.lastForcedMoved = Math.max(0, moved);
      const tags = {
        effectiveDistance: Number(result.effectiveDistance ?? distance) || 0,
        squaresLeft: Number(result.squaresLeft) || 0,
        stoppedBy: result.stoppedBy || null,
        collidedIds: Array.isArray(result.collidedIds) ? result.collidedIds : [],
        slamDamage: Number(result.slamDamage) || 0,
        resisted: Boolean(result.resisted),
      };
      if (result.resisted) {
        lines.push(`${result.name || target.name || "Target"} resists the ${verb.replace(/^vertical/, "").toLowerCase()}${result.stability ? ` (Stability ${result.stability})` : ""}.`);
      } else if (moved <= 0 && !result.collision) {
        lines.push(`${result.name || target.name || "Target"} is not moved: there is nowhere to ${verb.replace(/^vertical/, "").toLowerCase()} them.`);
        continue;
      }
      if (typeof state.context.fireTriggerEvent === "function") {
        const eventPayload = {
          ...tags,
          ...(moveStart ? { moveStart } : {}),
          placementId: target.id,
          targetId: target.id,
          targetName: result.name || target.name || "",
          sourceId: state.sourcePlacement?.id || "",
          sourceName: state.heroName || "",
          actorId: state.sourcePlacement?.id || "",
          actorName: state.heroName || "",
          distance: moved,
          movedDistance: moved,
          requestedDistance: distance,
          verb,
          abilityName: state.action.name || "Ability",
          actionId: state.action?.id || "",
          actionKind: getActionKind(state),
          cost: state.action?.cost || state.action?.resource_cost || state.action?.resourceCost || "",
          keywords: getAbilityKeywords(state),
        };
        state.context.fireTriggerEvent({ eventType: "forcedMovement", payload: eventPayload });
        state.context.fireTriggerEvent({ eventType: "forcedMovementDealt", payload: eventPayload });
      }
      if (result.resisted) continue;
      if (effect.shiftIntoVacated && moved > 0 && result.vacated?.length && state.sourcePlacement?.id) {
        const actor = liveTokenFor(state, state.sourcePlacement);
        await state.context.forceMove({
          movement:"slide", verb:"slide", walkKind:"shift", verbLabel:"Shift into a vacated square",
          sourcePlacement:actor, target:actor, targetId:actor.id, abilityName:state.action.name,
          distance:Math.max(1,...result.vacated.map(cell => Math.max(Math.abs(actor.column-cell.column),Math.abs(actor.row-cell.row)) || 1)),
          ignoreStability:true, ignoreSizePenalty:true, upTo:true, onlyCells:result.vacated,
        });
      }
      const pastVerb = ({ push: "pushed", pull: "pulled", slide: "slid", verticalPush: "vertically pushed", verticalPull: "vertically pulled", verticalSlide: "vertically slid" })[verb] || "moved";
      lines.push(`${result.name || target.name || "Target"} is ${pastVerb} ${moved} square${moved === 1 ? "" : "s"}${origin?.name && verb !== "slide" ? ` ${/pull/i.test(verb) ? "toward" : "away from"} ${origin.name}` : ""}.`);
      if (result.collision) {
        lines.push(
          `Collision: ${result.collision.targetName || "Target"} and ${result.collision.collidedName || "the other token"} each take ${result.collision.damage} untyped damage.`
        );
      }
      // What follows a collision: a ricochet, or the creature it hit pushed in turn. "moved" is the creature that
      // was moved and "collided" what it ran into (nobody, for a wall); each is one more placement, as it comes.
      if (Array.isArray(effect.onCollision) && effect.onCollision.length && (result.collision || tags.stoppedBy)) {
        if (lines.length) {
          await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}:\n${lines.join("\n")}` });
          lines.length = 0;
        }
        const hit = [];
        for (const id of tags.collidedIds) {
          const token = typeof state.context.getPlacementById === "function" ? await state.context.getPlacementById(id) : null;
          hit.push({ id, name: token?.name || result.collision?.collidedName || "the creature it hit" });
        }
        setTargetGroup(state, "moved", [target]);
        setTargetGroup(state, "collided", hit);
        await applyEffects(state, effect.onCollision, "moved", { sourceLabel: `${state.action.name || "Ability"} (collision)` });
      }
    }
    if (lines.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}:\n${lines.join("\n")}`,
      });
    }
  }

  // Adds squares to the forced move each target was just given (Explosive Assistance: "the forced movement distance
  // gains a bonus equal to your Reason score"). The board keeps what that move was on the creature; the squares are
  // added to its total, Stability is taken off the total once, and the one who made the move places what is left
  // (Brandon, November 25, 2026). With no such move to add to, the squares are placed as a move of their own.
  async function applyAmendForcedMovementEffect(state, effect, targets) {
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    // Used with nothing to tell it who was moved (from the tray after its turn, or by hand): the creature is picked.
    if (!targets.length && typeof state.context.selectTarget === "function") {
      const picked = await state.context.selectTarget({
        mode: "token", predicate: "creatureOrObject", creature: "creatureOrObject", affects: "creatureOrObject",
        showPrompt: true, allowDone: false, pickIndex: 1, pickTotal: 1,
        count: { value: 1, mode: "exact" },
        promptTitle: state.action.name || "Forced movement",
        promptText: "Pick the creature or object that was force moved.",
        sourcePlacement: state.sourcePlacement || null,
      });
      if (picked?.canceled) { state.context.cancelTargetSelection?.(); state.aborted = true; return; }
      if (picked?.id) targets = [picked];
      else state.context.cancelTargetSelection?.();
    }
    if (!targets.length) {
      await postChat(state.context, { message: `${who}: ${P.describeEffect(effect)} (no target).` });
      return;
    }
    let bonus = P.resolveForcedMovementDistance
      ? P.resolveForcedMovementDistance(effect, state.context)
      : asInt(effect.distance, 0);
    if (effect.spend && bonus > 0) {
      const multiplier = Math.max(2, asInt(effect.spend.multiplier, 2));
      const more = bonus * multiplier - bonus;
      const paid = await askSpend(state, {
        resource: effect.spend.resource || "",
        amount: effect.spend.amount || 1,
        maxAmount: effect.spend.amount || 1,
        prompt: effect.spend.prompt || `Spend ${effect.spend.amount || 1} ${effect.spend.resource || "resource"}: add ${bonus * multiplier} square${bonus * multiplier === 1 ? "" : "s"} instead of ${bonus} (${more} more)?`,
        effects: [],
      }, "");
      if (state.aborted) return;
      if (paid?.spent) bonus *= multiplier;
    }
    if (!bonus) return;
    const lines = [];
    for (const target of targets) {
      if (state.aborted) return;
      if (!target?.id) continue;
      const name = target.name || "Target";
      const result = typeof state.context.amendForcedMove === "function"
        ? await state.context.amendForcedMove({
          targetId: target.id,
          bonus,
          sourcePlacement: state.sourcePlacement || null,
          abilityName: state.action.name || "Ability",
        })
        : null;
      if (result?.applied) {
        lines.push(`${result.name || name}: +${bonus}. ${result.sentence || ""}`.trim());
        if (result.placedBy === "mover") lines.push(`${result.mover || "Whoever made the move"} places the ${result.remaining} more.`);
        else if (result.placedBy === "here" && result.placed && !result.placed.skipped) {
          const moved = asInt(result.placed.movedDistance, 0);
          lines.push(`${result.name || name} is moved ${moved} more square${moved === 1 ? "" : "s"}.`);
          if (result.placed.collision) {
            lines.push(`Collision: ${result.placed.collision.targetName || "Target"} and ${result.placed.collision.collidedName || "the other token"} each take ${result.placed.collision.damage} untyped damage.`);
          }
        } else if (result.placedBy === "here") lines.push("The extra squares were not placed.");
        continue;
      }
      // No move to add to (moved by hand, an earlier turn, or a board that keeps no record): placed as its own move.
      const why = ({ "earlier-turn": "the move was in an earlier turn", "fight-over": "the fight is over", "too-long-ago": "the move was too long ago", none: "no forced move was written down for it" })[result?.reason] || "no forced move was written down for it";
      if (typeof state.context.forceMove !== "function") {
        lines.push(`${name}: ${bonus} more square${bonus === 1 ? "" : "s"} of forced movement (${why}): move it by hand.`);
        continue;
      }
      lines.push(`${name}: ${why}, so the ${bonus} square${bonus === 1 ? "" : "s"} are placed as a move of their own (no Stability taken off: check it by hand).`);
      const verb = effect.fallbackVerb || "slide";
      const moved = await state.context.forceMove({
        movement: verb,
        verb,
        distance: bonus,
        upTo: true,
        targetId: target.id,
        target,
        sourcePlacement: state.sourcePlacement || null,
        sourceTraits: state.sourceTraits || {},
        keywords: getAbilityKeywords(state),
        abilityName: state.action.name || "Ability",
        ignoreStability: true,
      });
      if (moved && !moved.skipped) lines.push(`${moved.name || name} is moved ${asInt(moved.movedDistance, 0)} square${asInt(moved.movedDistance, 0) === 1 ? "" : "s"}.`);
    }
    if (lines.length) await postChat(state.context, { message: `${who}:\n${lines.join("\n")}` });
  }

  function parseSpeedValue(value) {
    const match = String(value ?? "").match(/-?\d+/);
    if (!match) return 0;
    return Math.max(0, asInt(match[0], 0));
  }

  function resolveShiftDistance(state, effect) {
    if (effect.distance !== "speed") {
      return Math.max(0, asInt(effect.distance, 0) + (effect.attribute ? resolveAttributeBonusForDamage(state, effect.attribute) : 0));
    }
    return parseSpeedValue(
      state.hero?.vitals?.speed ??
      state.hero?.speed ??
      state.sourceTraits?.speed ??
      state.sourcePlacement?.traits?.speed ??
      state.sourcePlacement?.movementSpeed ??
      state.sourcePlacement?.speed ??
      state.sourcePlacement?.movement
    );
  }

  function getShiftPool(state, effect) {
    const poolKey = effect.pool || "";
    if (!poolKey) return null;
    state.shiftPools ||= {};
    if (!state.shiftPools[poolKey]) {
      state.shiftPools[poolKey] = {
        total: resolveShiftDistance(state, effect),
        used: 0,
      };
    }
    return state.shiftPools[poolKey];
  }

  async function applyShiftEffect(state, effect, _targets, _ctx) {
    const target = state.sourcePlacement;
    if (!target?.id) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} (no source token).`,
      });
      return;
    }
    const pool = getShiftPool(state, effect);
    const baseDistance = pool ? Math.max(0, pool.total - pool.used) : resolveShiftDistance(state, effect);
    if (!baseDistance) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: no shift distance remaining.`,
      });
      return;
    }
    if (typeof state.context.forceMove !== "function") {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: shift up to ${baseDistance} squares â€” apply manually.`,
      });
      return;
    }
    const result = await state.context.forceMove({
      movement: "slide",
      verb: "slide",
      verbLabel: "Shift",
      distance: baseDistance,
      upTo: true,
      ignoreStability: true,
      ignoreSizePenalty: true,
      targetId: target.id,
      target,
      sourcePlacement: target,
      sourceTraits: state.sourceTraits || {},
      abilityName: state.action.name || "Ability",
    });
    if (!result || result.skipped) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: shift skipped${pool ? ` (${baseDistance} remaining)` : ""}.`,
      });
      return;
    }
    const moved = Math.max(0, asInt(result.movedDistance, baseDistance));
    if (pool) pool.used = Math.min(pool.total, pool.used + moved);
    const remaining = pool ? Math.max(0, pool.total - pool.used) : 0;
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: shifted ${moved} square${moved === 1 ? "" : "s"}${pool ? ` (${remaining} remaining)` : ""}.`,
    });
  }

  async function applyPotencyEffect(state, effect, targets, ctx) {
    if (!targets.length) return;
    for (const target of targets) {
      if (state.aborted) return;
      if (!target?.id) continue;
      if (typeof state.context.fireTriggerEvent === "function") {
        state.context.fireTriggerEvent({
          eventType: "potency",
          payload: {
            actorId: state.sourcePlacement?.id || "",
            actorName: state.heroName || "",
            sourceId: state.sourcePlacement?.id || "",
            sourceName: state.heroName || "",
            targetId: target.id,
            targetName: target.name || "",
            targetIds: targets.map((item) => item?.id).filter(Boolean),
            targetCount: targets.length,
            actionId: state.action?.id || "",
            actionName: state.action?.name || "Ability",
            actionKind: getActionKind(state),
            cost: state.action?.cost || state.action?.resource_cost || state.action?.resourceCost || "",
            keywords: getAbilityKeywords(state),
            attribute: effect.attribute || "",
            level: effect.level || "",
          },
        });
      }
      const result =
        typeof state.context.checkPotency === "function"
          ? await state.context.checkPotency({
            placementId: target.id,
            attribute: effect.attribute,
            threshold: Number.isFinite(Number(effect.threshold))
              ? Number(effect.threshold)
              : effect.level,
            sourceStats: state.hero?.stats || {},
            // Whose potency it is: auras the user stands in may change it (the Null Field).
            sourceId: state.sourcePlacement?.id || "",
            ...(asInt(state.rollPotencyBonus, 0) ? { thresholdBonus: asInt(state.rollPotencyBonus, 0) } : {}),
            })
          : { passes: true };
      if (!result?.passes) {
        await postChat(state.context, {
          message: `${state.heroName} - ${state.action.name || "Ability"}: ${target.name || "Target"} resisted ${effect.attribute}<${Number.isFinite(result?.threshold) ? result.threshold : Number.isFinite(Number(effect.threshold)) ? Number(effect.threshold) : effect.level}.`,
        });
        if (Array.isArray(effect.onResist) && effect.onResist.length) {
          await applyPotencyBranch(state, [target], effect.onResist, ctx);
        }
        continue;
      }
      // (Chat lines about it say "under 2", never "<2": the chat reads a "<" as the start of markup and drops the rest.)
      // What the target failed against rides on the conditions it now gets: a later "potency reduced by 1 for the
      // target" (Skin Like Castle Walls) can go back and end them.
      const record = Number.isFinite(Number(result?.threshold)) && Number.isFinite(Number(result?.attributeValue))
        ? { attribute: effect.attribute || "", threshold: Number(result.threshold), score: Number(result.attributeValue), actionId: state.action?.id || "" }
        : null;
      await applyPotencyBranch(state, [target], effect.onFail || [], record ? { ...(ctx || {}), potencyRecord: record } : ctx);
    }
  }

  // "You can move it up to 5 squares": the area this creature placed with the ability named is put down again with
  // the board's own area picker, the same size, and its record goes to the new place.
  async function applyMoveAreaEffect(state, effect, chosenArea = null) {
    const label = `${state.heroName} - ${state.action.name || "Ability"}`;
    const abilityName = effect.ability || state.action?.name || "";
    const casterId = state.sourcePlacement?.id || "";
    if (effect.tag && !chosenArea) {
      const zones = await state.context.getPlacedArea?.({ casterId, tag:effect.tag, all:true });
      const remaining = Array.isArray(zones) ? zones.filter(z => z.id && z.template) : [];
      if (!remaining.length) {
        await postChat(state.context, { message:label + " — no matching areas belonging to this caster are on the map." });
        return;
      }
      for (let i=0; i<effect.count && remaining.length && !state.aborted; i++) {
        const choice = await askChoice(state, {
          prompt:"Choose area " + (i+1) + " of " + effect.count + " to move up to " + effect.distance + " squares.",
          options:[...remaining.map((z,n) => ({ id:"area-" + n, label:z.abilityName || effect.tag,
            description:"Column " + z.template.column + ", row " + z.template.row, area:z })), { id:"done", label:"Done" }],
        });
        if (!choice?.area) return;
        remaining.splice(remaining.findIndex(z=>z.id===choice.area.id),1);
        await applyMoveAreaEffect(state,effect,choice.area);
      }
      return;
    }
    const area = chosenArea || (typeof state.context.getPlacedArea === "function" ? await state.context.getPlacedArea({ casterId, abilityName }) : null);
    if (!area?.template || typeof state.context.movePlacedArea !== "function" || typeof state.context.selectAreaTarget !== "function") {
      if (area === null && typeof state.context.getPlacedArea === "function" && typeof state.context.showTokenNotice === "function" && casterId) {
        state.context.showTokenNotice({ placementId: casterId, text: `${abilityName || "That area"} is not on the map: use it first`, tone: "info" });
      }
      await postChat(state.context, { message: area === null && typeof state.context.getPlacedArea === "function"
        ? `${label}: ${abilityName || "that area"} is not on the map. Use ${abilityName || "the ability"} first, then move it.`
        : `${label}: move ${abilityName || "the area"}${effect.distance ? ` up to ${effect.distance} squares` : ""} (by hand).` });
      return;
    }
    const picked = await state.context.selectAreaTarget({
      mode: "area", shape: "rectangle", width: area.template.width, height: area.template.height,
      predicate: area.affects || "creature", creature: area.affects || "creature", affects: area.affects || "creature",
      sourcePlacement: null,
      promptText: `Move ${area.abilityName || abilityName}${effect.distance ? ` up to ${effect.distance} squares` : ""}: place it, then click to confirm.`,
    });
    if (!picked?.template || picked.canceled || picked.skipped) {
      await postChat(state.context, { message: `${label}: ${area.abilityName || abilityName} stays where it is.` });
      return;
    }
    const result = await state.context.movePlacedArea({ zoneId: area.id, casterId, template: picked.template, maxDistance: effect.distance || 0 });
    await postChat(state.context, { message: result?.moved
      ? `${label}: ${result.name || abilityName} moved ${result.squares} square${result.squares === 1 ? "" : "s"}${result.over ? ` (${result.over} past its ${effect.distance})` : ""}.`
      : `${label}: ${result?.name || abilityName} stays where it is.` });
  }

  // "If the damage has any potency effects associated with it, the potency is reduced by 1 for the target": the board
  // looks at the conditions the target got from that creature's potencies and ends those it would now have resisted.
  async function applyPotencyReduceEffect(state, effect, targets, _ctx) {
    const payload = state.triggerPayload?.payload && typeof state.triggerPayload.payload === "object" ? state.triggerPayload.payload : state.triggerPayload || {};
    const amount = Math.max(1, asInt(effect.amount, 1));
    const label = `${state.heroName} - ${state.action.name || "Ability"}`;
    for (const target of targets) {
      if (!target?.id) continue;
      const name = target.name || "the target";
      const result = typeof state.context.reducePotency === "function"
        ? await state.context.reducePotency({ placementId: target.id, sourceId: payload?.sourceId || "", actionId: payload?.actionId || "", amount, abilityName: state.action.name || "Ability", ...(effect.oneEffect ? { oneEffect: true } : {}) })
        : null;
      if (!result) {
        await postChat(state.context, { message: effect.oneEffect
          ? `${label}: reduce the potency of one effect from this hit by ${amount} for ${name} at the table. No automatic change was made.`
          : `${label}: any potency of that damage is ${amount} lower for ${name} (apply by hand).` });
        continue;
      }
      const lines = [];
      (result.ended || []).forEach((item) => lines.push(`${item.name} ended: it caught ${item.attribute} under ${item.from}, now under ${item.to}, and ${result.name || name} has ${item.score}.`));
      (result.kept || []).forEach((item) => lines.push(`${item.name} stays: it now catches ${item.attribute} under ${item.to}, and ${result.name || name} has ${item.score}.`));
      await postChat(state.context, {
        message: lines.length ? `${label}: potency ${amount} lower for ${result.name || name}.\n${lines.join("\n")}`
          : `${label}: no condition on ${result.name || name} came from a potency of that damage. If it had another potency effect, it is ${amount} lower (apply by hand).`,
      });
    }
  }

  // A potency result's effects: on the ability's own state (its named groups, and a stop that ends the ability), with
  // the target that failed or resisted as the group they fall back to. The state is put back as it was afterwards.
  async function applyPotencyBranch(state, targets, effects, ctx) {
    if (!effects.length) return;
    const hadGroup = Object.prototype.hasOwnProperty.call(state.groups, "_potency");
    const previousGroup = state.groups._potency;
    const previousCurrent = state.currentGroup;
    state.groups._potency = targets;
    state.currentGroup = "_potency";
    try {
      await applyEffects(state, effects, "_potency", ctx);
    } finally {
      if (hadGroup) state.groups._potency = previousGroup;
      else delete state.groups._potency;
      state.currentGroup = previousCurrent;
    }
  }

  async function applyIfKeywordEffect(state, effect, targets, ctx) {
    const keywords = getAbilityKeywords(state);
    const matched = P.keywordsMatch
      ? P.keywordsMatch(keywords, { all: effect.all, any: effect.any, none: effect.none })
      : true;
    const branch = matched ? effect.then : effect.else;
    if (!Array.isArray(branch) || !branch.length) return;
    // The wrapper's own target, else the current target group (as ifPrompt).
    await applyEffects(state, branch, effect.target || null, ctx);
  }

  function rollDiceFormula(formula) {
    const text = String(formula || "").trim().toLowerCase();
    if (!text) return 0;
    const match = text.match(/^(\d+)d(\d+)$/);
    if (!match) return asInt(text, 0);
    const count = Math.max(0, asInt(match[1], 0));
    const sides = Math.max(1, asInt(match[2], 1));
    let total = 0;
    for (let i = 0; i < count; i += 1) {
      total += 1 + Math.floor(Math.random() * sides);
    }
    return total;
  }

  async function applyIfMarkEffect(state, effect, targets, ctx) {
    const targetGroupName = effect.target || state.currentGroup || "primary";
    const checkTargets = effect.target ? getTargetGroup(state, effect.target) : targets;
    let matched = false;
    if (typeof state.context.checkMark === "function") {
      for (const target of checkTargets || []) {
        if (!target?.id) continue;
        const result = await state.context.checkMark({
          predicate: effect.predicate || "targetJudgedBySelf",
          markType: effect.markType || "judgment",
          sourceId: state.sourcePlacement?.id || "",
          targetId: target.id,
          triggerPayload: state.triggerPayload || null,
        });
        if (result?.matched) {
          matched = true;
          break;
        }
      }
    }
    const branch = matched ? effect.then : effect.else;
    if (!Array.isArray(branch) || !branch.length) return;
    await applyEffects(state, branch, targetGroupName, ctx);
  }

  async function applyIfDistanceEffect(state, effect, targets, ctx) {
    const spec = {
      from: effect.from || "self",
      to: effect.to || effect.target || "target",
      fromGroup: effect.fromGroup,
      toGroup: effect.toGroup,
      max: effect.max,
      min: effect.min,
    };
    const squares = await measureDistanceBetween(state, spec);
    const matched = distanceWithinBand(squares, spec);
    const branch = matched ? effect.then : effect.else;
    if (!Array.isArray(branch) || !branch.length) return;
    const branchGroup = effect.target || state.currentGroup || "primary";
    await applyEffects(state, branch, branchGroup, ctx);
  }

  // ---------- terrain zones ("is it in blood?") ----------
  // The board knows which tagged zones a token stands in. `getZoneTags(id)` gives the list of
  // tags, or null when the board cannot say (no zones on this scene, or the host has no such
  // callback). When it cannot say, the user is asked once instead, exactly like ifPrompt.
  // With `adjacent` the board answers with the zones the token is in or next to.
  async function zoneTagsFor(state, placementId, adjacent = false) {
    if (!placementId || typeof state.context.getZoneTags !== "function") return null;
    try {
      const tags = await state.context.getZoneTags(placementId, { adjacent: Boolean(adjacent) });
      return Array.isArray(tags) ? tags.map((tag) => String(tag).trim().toLowerCase()) : null;
    } catch (_) {
      return null;
    }
  }

  function zoneSpecTags(spec) {
    const list = Array.isArray(spec?.tags) && spec.tags.length ? spec.tags : spec?.tag ? [spec.tag] : [];
    return list.map((tag) => String(tag).trim().toLowerCase()).filter(Boolean);
  }

  function zoneSubjects(state, spec, targets) {
    if (String(spec?.who || "target").toLowerCase() === "self") {
      return state.sourcePlacement?.id ? [{ id: state.sourcePlacement.id, name: state.heroName }] : [];
    }
    const list = spec?.target ? getTargetGroup(state, spec.target) : targets;
    return (list || []).filter((target) => target && target.id);
  }

  function zoneWhere(spec) {
    return spec?.adjacent === true ? "in or next to" : "in";
  }

  function zoneQuestion(spec, tags) {
    return spec?.question || `Is {target} ${zoneWhere(spec)} ${tags.join(" or ") || "the zone"}?`;
  }

  // Sorts the subjects into those standing in one of the zones and those not.
  async function resolveZoneCondition(state, spec, targets) {
    const tags = zoneSpecTags(spec);
    const subjects = zoneSubjects(state, spec, targets);
    const inside = [];
    const outside = [];
    // Nobody was targeted (an area with no creature in it): there is nothing to check and nobody to ask about.
    if (!subjects.length && String(spec?.who || "target").toLowerCase() !== "self") {
      return { tags, subjects, inside, outside, asked: false, nobody: true };
    }
    let known = subjects.length > 0 && tags.length > 0;
    if (known) {
      for (const subject of subjects) {
        const found = await zoneTagsFor(state, subject.id, spec?.adjacent === true);
        if (found === null) { known = false; break; }
        (tags.some((tag) => found.includes(tag)) ? inside : outside).push(subject);
      }
    }
    if (known) return { tags, subjects, inside, outside, asked: false };
    const answer = await askAutomationPrompt(state, { question: zoneQuestion(spec, tags), yesLabel: "Yes", noLabel: "No" }, subjects);
    return { tags, subjects, inside: answer ? subjects : [], outside: answer ? [] : subjects, asked: true, answer: Boolean(answer) };
  }

  function zoneChatLine(state, spec, result) {
    const prefix = `${state.heroName} - ${state.action.name || "Ability"}: `;
    if (result.asked) {
      return `${prefix}${formatPromptQuestion({ question: zoneQuestion(spec, result.tags) }, result.subjects)} ${result.answer ? "Yes" : "No"}.`;
    }
    const label = result.tags.join(" or ");
    const names = (list) => list.map((subject) => subject.name || "the target").join(", ");
    const parts = [];
    const where = zoneWhere(spec);
    if (result.inside.length) parts.push(`${names(result.inside)} ${result.inside.length === 1 ? "is" : "are"} ${where} ${label}`);
    if (result.outside.length) parts.push(`${names(result.outside)} ${result.outside.length === 1 ? "is" : "are"} not ${where} ${label}`);
    return `${prefix}${parts.join("; ")}.`;
  }

  // ifZone: each target gets the branch that fits where it stands. With `who: "self"` the whole
  // group follows where the user of the ability stands.
  async function applyIfZoneEffect(state, effect, targets, ctx) {
    const result = await resolveZoneCondition(state, effect, targets);
    if (state.aborted || result.nobody) return;
    await postChat(state.context, { message: zoneChatLine(state, effect, result) });
    const group = effect.target || state.currentGroup || "primary";
    const selfMode = String(effect.who || "target").toLowerCase() === "self";
    const runFor = async (branch, subset) => {
      if (!Array.isArray(branch) || !branch.length) return;
      if (selfMode || !subset) { await applyEffects(state, branch, group, ctx); return; }
      if (!subset.length) return;
      // A short-lived group holding just the targets this branch applies to.
      const saved = state.currentGroup;
      const temp = `__zone_${state.zoneGroupSeq = (state.zoneGroupSeq || 0) + 1}`;
      state.groups[temp] = subset;
      try { await applyEffects(state, branch, temp, ctx); }
      finally { delete state.groups[temp]; state.currentGroup = saved; }
    };
    if (selfMode) {
      await runFor(result.inside.length ? effect.then : effect.else, null);
      return;
    }
    await runFor(effect.then, result.inside);
    if (state.aborted) return;
    await runFor(effect.else, result.outside);
  }

  // ---------- target checks (ifTarget, branch "target") ----------
  //
  // Facts read from the token: its conditions (custom ones by their name, e.g. "wet"), size, stability,
  // Stamina and kind of creature. When the board can't tell a fact (a hero's stability, a token with no
  // size), the user is asked once, like ifPrompt. Each target gets the branch that fits it.

  const SIZE_LETTER_RANK = { T: 1, S: 2, M: 3, L: 4 };

  // 1T=1, 1S=2, 1M=3, 1L=4, 2=5, 3=6... A bare 1 is 1M for a creature; as a limit it means any size 1.
  function sizeRank(value, bound) {
    const text = String(value === null || value === undefined ? "" : value).trim().toUpperCase().replace(/\s+/g, "");
    const match = /^(\d+)([TSML]?)$/.exec(text);
    if (!match) return null;
    const number = parseInt(match[1], 10);
    if (number <= 1) {
      if (match[2]) return SIZE_LETTER_RANK[match[2]];
      return bound === "max" ? 4 : bound === "min" ? 1 : 3;
    }
    return number + 3;
  }

  function liveTokenFor(state, subject) {
    const id = subject?.id || "";
    const live = id && typeof state.context.getPlacementById === "function" ? state.context.getPlacementById(id) : null;
    if (live && typeof live === "object") return live;
    return subject?.placement && typeof subject.placement === "object" ? { ...subject.placement, ...subject } : subject || null;
  }

  function tokenSizeRank(token) {
    const declared = token?.monster?.size ?? token?.automationTraits?.size ?? token?.size;
    const fromDeclared = declared !== undefined && declared !== null && declared !== "" ? sizeRank(declared, "creature") : null;
    if (fromDeclared !== null) return fromDeclared;
    const width = parseInt(token?.width, 10);
    if (Number.isFinite(width) && width > 0) return width <= 1 ? 3 : width + 3;
    return null;
  }

  function tokenStability(token) {
    const value = token?.monster?.stability ?? token?.automationTraits?.stability ?? token?.stability;
    const number = parseInt(value, 10);
    return Number.isFinite(number) ? number : null;
  }

  function tokenStamina(token) {
    const hp = token?.hp;
    let current; let max;
    if (hp && typeof hp === "object") { current = hp.current; max = hp.max; }
    else { current = hp; max = token?.maxHp ?? token?.hpMax; }
    current = Number(current); max = Number(max);
    return Number.isFinite(current) && Number.isFinite(max) && max > 0 ? { current, max } : null;
  }

  function tokenConditions(token) {
    const raw = Array.isArray(token?.conditions) ? token.conditions : token?.condition ? [token.condition] : [];
    return raw.map((entry) => (typeof entry === "string" ? { name: entry } : entry)).filter((entry) => entry && typeof entry === "object");
  }

  function tokenKindWords(token) {
    const monster = token?.monster || token?.automationTraits || {};
    const text = [monster.role, monster.types, monster.keywords, monster.ancestry, monster.name, token?.name]
      .map((value) => (Array.isArray(value) ? value.join(" ") : value || "")).join(" ").toLowerCase();
    return new Set(text.split(/[^a-z0-9']+/).filter(Boolean));
  }

  // true / false, or null when the board can't tell.
  function checkTargetFacts(state, test, subject) {
    const token = liveTokenFor(state, subject);
    let unknown = false;
    const fail = () => false;
    if (test.condition && test.condition.length) {
      const casterId = state.sourcePlacement?.id || "";
      const has = tokenConditions(token).some((condition) => {
        const names = [condition.name, condition.text, condition.label].map((value) => String(value || "").trim().toLowerCase()).filter(Boolean);
        if (!test.condition.some((wanted) => names.includes(wanted))) return false;
        return test.conditionFrom !== "self" || String(condition.sourceId || condition.source?.id || "") === casterId;
      });
      if (!has) return fail();
    }
    if (test.sizeMax || test.sizeMin || test.sizeVsSelf) {
      const rank = tokenSizeRank(token);
      if (rank === null) unknown = true;
      else {
        if (test.sizeMax && rank > sizeRank(test.sizeMax, "max")) return fail();
        if (test.sizeMin && rank < sizeRank(test.sizeMin, "min")) return fail();
        if (test.sizeVsSelf) {
          const mine = tokenSizeRank(liveTokenFor(state, state.sourcePlacement));
          if (mine === null) unknown = true;
          else {
            const ok = { smaller: rank < mine, sameOrSmaller: rank <= mine, same: rank === mine, sameOrLarger: rank >= mine, larger: rank > mine }[test.sizeVsSelf];
            if (!ok) return fail();
          }
        }
      }
    }
    if (test.stabilityMax !== undefined || test.stabilityMin !== undefined) {
      const stability = tokenStability(token);
      if (stability === null) unknown = true;
      else {
        if (test.stabilityMax !== undefined && stability > test.stabilityMax) return fail();
        if (test.stabilityMin !== undefined && stability < test.stabilityMin) return fail();
      }
    }
    if (test.stamina) {
      const stamina = tokenStamina(token);
      if (!stamina) unknown = true;
      else {
        const winded = stamina.current <= Math.floor(stamina.max / 2);
        const ok = {
          winded,
          notWinded: !winded,
          full: stamina.current >= stamina.max,
          belowFull: stamina.current < stamina.max,
          dying: stamina.current <= 0,
        }[test.stamina];
        if (!ok) return fail();
      }
    }
    if ((test.keyword && test.keyword.length) || (test.notKeyword && test.notKeyword.length)) {
      const words = tokenKindWords(token);
      const hasWord = (list) => list.some((word) => word.split(/\s+/).every((part) => words.has(part)));
      if (test.keyword && test.keyword.length && !hasWord(test.keyword)) return fail();
      if (test.notKeyword && test.notKeyword.length && hasWord(test.notKeyword)) return fail();
    }
    return unknown ? null : true;
  }

  // The `nearby` part of a target check needs the board, so it is counted here, after the other facts.
  async function checkNearbyFacts(state, test, subject) {
    if (!test.nearby) return true;
    const report = {};
    const count = await countCreatures(state, test.nearby, subject, [], report);
    if (count === null) return null;
    // One that fits could not be measured: enough are near without it, or the board can't tell and the user is asked.
    if (report.unmeasured && count < (test.nearby.min ?? 1)) return null;
    if (count < (test.nearby.min ?? 1)) return false;
    if (test.nearby.max !== undefined && count > test.nearby.max) return false;
    return true;
  }

  async function resolveTargetTest(state, test, targets) {
    const selfMode = test.who === "self";
    const subjects = selfMode
      ? [state.sourcePlacement].filter((item) => item && item.id)
      : (test.target ? getTargetGroup(state, test.target) : targets || []).filter((item) => item && item.id);
    const passed = []; const failed = []; const unsure = [];
    if (!subjects.length) return { subjects, passed, failed, asked: false, nobody: true };
    for (const subject of subjects) {
      let result = checkTargetFacts(state, test, subject);
      if (result !== false && test.nearby) {
        const near = await checkNearbyFacts(state, test, subject);
        result = near === false ? false : near === null || result === null ? null : true;
      }
      (result === true ? passed : result === false ? failed : unsure).push(subject);
    }
    if (!unsure.length) return { subjects, passed, failed, asked: false };
    const question = test.question || `Is {target} ${P.describeTargetTest(test, state.heroName)}?`;
    const answer = await askAutomationPrompt(state, { question, yesLabel: "Yes", noLabel: "No" }, unsure);
    (answer ? passed : failed).push(...unsure);
    return { subjects, passed, failed, asked: true, answer: Boolean(answer), unsure, question };
  }

  function targetTestChatLine(state, test, result) {
    const prefix = `${state.heroName} - ${state.action.name || "Ability"}: `;
    const names = (list) => list.map((subject) => subject.name || "the target").join(", ");
    const parts = [];
    if (result.passed.length) parts.push(`${names(result.passed)} ${result.passed.length === 1 ? "is" : "are"} ${P.describeTargetTest(test, state.heroName)}`);
    // "Guard B is not." said nothing when no creature passed: the test is named then too.
    if (result.failed.length) parts.push(`${names(result.failed)} ${result.failed.length === 1 ? "is" : "are"} not${result.passed.length ? "" : ` ${P.describeTargetTest(test, state.heroName)}`}`);
    const asked = result.asked ? ` (${formatPromptQuestion({ question: result.question }, result.unsure)} ${result.answer ? "Yes" : "No"})` : "";
    return `${prefix}${parts.join("; ")}.${asked}`;
  }

  async function runSubsetBranch(state, branch, subset, group, ctx) {
    if (!Array.isArray(branch) || !branch.length) return;
    if (!subset) { await applyEffects(state, branch, group, ctx); return; }
    if (!subset.length) return;
    // A short-lived group holding just the targets this branch applies to.
    const saved = state.currentGroup;
    const temp = `__check_${state.zoneGroupSeq = (state.zoneGroupSeq || 0) + 1}`;
    state.groups[temp] = subset;
    try { await applyEffects(state, branch, temp, ctx); }
    finally { delete state.groups[temp]; state.currentGroup = saved; }
  }

  async function applyIfTargetEffect(state, effect, targets, ctx) {
    const result = await resolveTargetTest(state, effect, targets);
    if (state.aborted || result.nobody) return;
    await postChat(state.context, { message: targetTestChatLine(state, effect, result) });
    const group = effect.target || state.currentGroup || "primary";
    if (effect.who === "self") {
      await runSubsetBranch(state, result.passed.length ? effect.then : effect.else, null, group, ctx);
      return;
    }
    await runSubsetBranch(state, effect.then, result.passed, group, ctx);
    if (state.aborted) return;
    await runSubsetBranch(state, effect.else, result.failed, group, ctx);
  }

  // ---------- roll checks (ifRoll, branch "roll") ----------

  function rememberAcceptedRoll(state, block) {
    const accepted = getPowerRollTotal(state, block);
    const natural = state.roll && Number.isFinite(state.roll.total) ? state.roll.total : null;
    const twoD10 = !block.rollFormula || String(block.rollFormula).replace(/\s+/g, "").toLowerCase() === "2d10";
    state.lastPowerRoll = {
      total: accepted.total,
      net: accepted.edgeState.net,
      natural,
      tier: state.selectedTier || "",
      critical: Boolean(block.allowCritical !== false && twoD10 && natural !== null && natural >= 19),
    };
    rememberRollForHistory(state, accepted);
  }

  // History (Brandon, December 2, 2026: "Showing the math and where things come from"): the accepted roll in one
  // line, kept with everything this use of the ability changes ("2d10 4+7 +2 Might = 13 · Tier 2").
  function rememberRollForHistory(state, accepted) {
    try {
      const group = globalThis.vttUndoGroup;
      if (!group?.id || !state.roll || !Number.isFinite(accepted?.total)) return;
      const plus = (value, word) => (value ? `${value < 0 ? "−" : "+"}${Math.abs(value)}${word ? ` ${word}` : ""}` : "");
      const dice = Array.isArray(state.roll.rolls) && state.roll.rolls.length ? state.roll.rolls.join("+") : String(state.roll.total);
      const edge = accepted.edgeState || {};
      const parts = [
        `${state.roll.notation || "2d10"} ${dice}`,
        plus(accepted.attributeBonus, accepted.attribute && accepted.attribute !== "Flat" ? accepted.attribute : ""),
        plus(accepted.skillBonus, accepted.skill || "skill"),
        plus(accepted.bonus, ""),
        plus(accepted.manualBonus, "by hand"),
        plus(asInt(edge.bonus, 0), asInt(edge.bonus, 0) > 0 ? "edge" : "bane"),
      ].filter(Boolean);
      const tierNumber = /(\d)/.exec(String(state.selectedTier || ""))?.[1];
      const tier = tierNumber ? ` · Tier ${tierNumber}` : "";
      const shifted = !asInt(edge.bonus, 0) && edge.label && !/normal/i.test(edge.label) ? ` (${edge.label})` : "";
      group.roll = `${parts.join(" ")} = ${accepted.total}${tier}${shifted}${state.lastPowerRoll?.critical ? " · critical" : ""}`.slice(0, 240);
    } catch (error) {
      /* the history is a help, never a stop */
    }
  }

  function rollTestPasses(state, test) {
    const roll = state.lastPowerRoll;
    if (!roll) return false;
    if (test.edge) {
      const net = roll.net;
      const ok = {
        edge: net === 1,
        doubleEdge: net >= 2,
        anyEdge: net >= 1,
        bane: net === -1,
        doubleBane: net <= -2,
        anyBane: net <= -1,
        none: net === 0,
      }[test.edge];
      if (!ok) return false;
    }
    if (test.critical === true && !roll.critical) return false;
    // "On a natural 17 or higher": the dice alone, before anything is added.
    if (test.naturalMin != null && !(roll.natural !== null && roll.natural >= test.naturalMin)) return false;
    if (Array.isArray(test.tier) && test.tier.length && !test.tier.includes(roll.tier)) return false;
    return true;
  }

  async function applyIfRollEffect(state, effect, targets, ctx) {
    const passes = rollTestPasses(state, effect);
    const branch = passes ? effect.then : effect.else;
    if (!Array.isArray(branch) || !branch.length) return;
    await applyEffects(state, branch, effect.target || state.currentGroup || "primary", ctx);
  }

  // ---------- move other creatures ----------
  //
  // "Allies shift up to their speed", "one ally within 3 shifts 2", "each ally moves half its speed, then free
  // strikes". Monsters and other tokens are moved by whoever uses the ability; a hero gets a popup and moves itself;
  // the ability waits for the heroes. `then` effects run on each creature after it moved.

  async function moveDistanceFor(state, effect, target) {
    let base = asInt(effect.distance, 0);
    if (effect.distance === "speed" || effect.distance === "halfSpeed") {
      let speed = null;
      if (typeof state.context.getSpeed === "function") {
        try { speed = Number(await state.context.getSpeed(target.id)); } catch (_) { speed = null; }
      }
      if (!Number.isFinite(speed)) {
        const token = liveTokenFor(state, target);
        speed = Number(token?.traits?.speed ?? token?.movementSpeed ?? token?.monster?.speed) || 5;
      }
      base = effect.distance === "halfSpeed" ? Math.floor(speed / 2) : speed;
    }
    const own = effect.attribute ? resolveAttributeBonusForDamage(state, effect.attribute) * Math.max(1, asInt(effect.multiplier, 1)) : 0;
    return Math.max(0, base + asInt(effect.bonus, 0) + own);
  }

  async function moveOneCreature(state, effect, target, distance) {
    const label = state.action.name || "Ability";
    if (effect.verb === "teleport") {
      if (typeof state.context.applyTeleport !== "function") return false;
      const result = await state.context.applyTeleport({ placementId: target.id, distance, abilityName: label, sourcePlacement: target });
      return Boolean(result && !result.skipped);
    }
    if (typeof state.context.forceMove !== "function") {
      await postChat(state.context, { message: `${state.heroName} - ${label}: ${target.name || "the creature"} ${effect.verb === "move" ? "moves" : "shifts"} up to ${distance} (by hand).` });
      return false;
    }
    // The creature's own move (as a shift effect is), so it is a walk or a shift, not forced movement.
    state.lastMoveResult = null;
    const start = liveTokenFor(state, target);
    const departure = start && { column:start.column, row:start.row, levelId:start.levelId };
    state.departure = null;
    const result = await state.context.forceMove({
      movement: "slide", verb: "slide", verbLabel: effect.kind === "moveThenStrike" ? label : effect.verb === "move" ? "Move" : "Shift",
      ...(effect.straightLine ? { straightLine: true } : {}),
      ...(state.openingSquares ? { avoidCells: state.openingSquares } : {}),
      ...(effect.avoidDifficultTerrain ? { avoidDifficultTerrain: true } : {}),
      distance, upTo: true, ignoreStability: true, ignoreSizePenalty: true,
      targetId: target.id, target, sourcePlacement: target, sourceTraits: {},
      walkKind: effect.verb === "move" ? "walk" : "shift", abilityName: label,
    });
    state.lastMoveResult = result || null;
    if (result && !result.skipped) {
      const squares = Math.max(0, asInt(result.movedDistance, 0));
      if (squares > 0 && target.id === state.sourcePlacement?.id && Number.isFinite(departure?.column) && Number.isFinite(departure?.row)) state.departure = departure;
      state.lastMovedSquares = squares;
      (state.movedSquares ||= {})[target.id] = (state.movedSquares[target.id] || 0) + squares;
    }
    return Boolean(result && !result.skipped);
  }

  // A completed move buys one strike this turn. The flag belongs to this action
  // and token. Never move a second time or spend a second action just to aim again.
  function strikeFlag(state) {
    const sourceId = state.sourcePlacement?.id || "";
    return { scope: "turn", key: "pending-strike-" + (state.action.id || state.action.name), sourceId, targetId: sourceId };
  }

  async function chooseForm(state, effect) {
    const sheetKit = String(state.hero?.kit?.name || state.hero?.kit || "").trim().toLowerCase();
    const kits = Object.entries(effect.kits || {});
    const known = kits.find(([kit]) => kit.toLowerCase() === sheetKit);
    const options = effect.keepCurrent ? [{ id: "keep", label: "Keep current form" }] : [{ id: "true", label: "True form" }];
    for (const [kit, animal] of known ? [known] : kits) {
      for (const type of ["animal", "hybrid"]) {
        const label = animal + (type === "hybrid" ? " hybrid" : "");
        options.push({ id: type + "-" + kit, label, description: kit, form: { label, type, animal, kit } });
      }
    }
    const selected = await askChoice(state, { prompt: "Choose your form" + (known ? " (" + known[0] + ")" : ". Choose your stormwight kit if missing."), options });
    if (!selected || selected.id === "keep") return;
    const change = boardFn(state, "setTokenForm");
    const result = await change?.({ placementId: state.sourcePlacement?.id || "", form: selected.form || null });
    if (!result?.applied) {
      await postChat(state.context, { message: state.heroName + " chose " + selected.label + ". The token could not be changed. Check its form with the Director." });
      return;
    }
    markCommitted(state);
    fireActionUsedEvent(state);
    await postChat(state.context, { message: state.heroName + " takes " + selected.label + "." });
  }

  async function applyMoveThenStrike(state, effect) {
    const ctx = state.context;
    const flag = strikeFlag(state);
    if (!flag.sourceId || !ctx.forceMove) {
      await postChat(ctx, { message: state.action.name + " needs a token on the map." });
      state.aborted = true;
      return;
    }
    if (!state.retryStrike) {
      const mover = liveTokenFor(state, state.sourcePlacement);
      const distance = await moveDistanceFor(state, effect, mover);
      const moved = await moveOneCreature(state, { ...effect, verb: "move" }, mover, distance);
      if (!moved || !(state.lastMovedSquares > 0)) { state.aborted = true; return; }
      markCommitted(state);
      fireActionUsedEvent(state);
      await ctx.setScopedFlag?.(flag);
    }
    const actor = liveTokenFor(state, state.sourcePlacement);
    const { melee, alternatives = [], flatStrike = false } = await ctx.getFollowUpAbilities?.(effect.keyword, actor) || {};
    const options = [{ id: "melee", label: melee?.name || "Melee free strike", action: melee }];
    for (const a of alternatives) {
      if (!a?.automation?.cards?.length || a.id === state.action.id || a.automation.cards.some(b => b.effects?.some(e => e.kind === "moveThenStrike"))) continue;
      const cost = a.cost || a.resource_cost;
      options.push({ id: "strike-" + options.length, action: a, label: a.name, description: cost ? "Cost " + cost : "" });
    }
    const outcome = { completed: false };
    try {
      const choice = await askChoice(state, { prompt: "Choose the strike from your new square.", options });
      if (!choice) return;
      if (!choice.action && flatStrike) {
        const result = await ctx.runFreeStrike?.({ byCandidateIds: [actor.id], againstPredicate: "creatureOrObject",
          abilityName: state.action.name, casterName: state.heroName });
        outcome.completed = Boolean(result && !result.skipped && !result.canceled);
        return;
      }
      const action = choice.action || {
        id: "melee-free-strike", name: "Melee free strike",
        automation: { schema: "ability-automation/v3", cards: [{ type: "effect", target: "self",
          effects: [{ kind: "freeStrike", asPowerRoll: true, against: "creatureOrObject" }] }] },
      };
      // The strike has its own price, targets and modifiers, but is part of
      // the parent's main action and shares its undo group.
      await openRun({ ...ctx, sourcePlacement: actor, sourceToken: actor, action: { ...action, _granted: true },
        actionType: "free", automation: action.automation, triggerPayload: null, presetTargetIds: [],
        suggestedTargetId: "", resourceReservation: null, ...(ctx.followUpCosts || {}) }, outcome);
    } finally {
      if (outcome.completed) await ctx.clearScopedFlag?.(flag);
      else await postChat(ctx, { message: state.action.name + " movement kept. Select " + state.action.name + " again this turn to finish the strike without spending another action." });
    }
  }

  // A named group as it stands, or nobody (never the current group, which getTargetGroup falls back to).
  function getTargetGroupIfSet(state, name) {
    return Array.isArray(state.groups?.[name]) ? state.groups[name] : [];
  }

  // Trample: the creatures the move went through / next to, shown pre-picked; then the effects on those kept.
  async function applyAlongPath(state, effect, mover, result) {
    const along = effect.alongPath;
    if (!along || !result) return;
    const casterTeam = tokenTeam(liveTokenFor(state, state.sourcePlacement));
    const lookup = (id) => liveTokenFor(state, { id });
    // The creatures on the path as target groups for the cards that follow ("make one power roll against each
    // creature you moved through"): throughGroup, adjacentGroup, and group for both together. They are made here
    // even when nobody is in them, so a later card finds an empty group and not the wrong one.
    const named = { through: along.throughGroup || "", adjacent: along.adjacentGroup || "" };
    const addTo = (name, tokens) => {
      if (!name) return;
      const seen = new Set(getTargetGroupIfSet(state, name).map((token) => token.id));
      setTargetGroup(state, name, [...getTargetGroupIfSet(state, name), ...tokens.filter((token) => !seen.has(token.id))]);
    };
    [named.through, named.adjacent, along.group || ""].forEach((name) => addTo(name, []));
    for (const [kind, ids] of [["through", result.throughIds], ["adjacent", result.adjacentIds]]) {
      const effects = Array.isArray(along[kind]) ? along[kind] : [];
      if (!effects.length && !named[kind] && !along.group) continue;
      let picked = (Array.isArray(ids) ? ids : []).map(lookup).filter((token) => token?.id && token.id !== mover.id
        && nearPredicateFits(along.predicate || "creature", token, casterTeam, state.sourcePlacement?.id || ""));
      if (!picked.length) continue;
      if (along.confirm !== false && typeof state.context.selectTarget === "function") {
        const selected = new Map(picked.map((token) => [token.id, { id: token.id, name: token.name || "" }]));
        for (;;) {
          const answer = await state.context.selectTarget({
            mode: "token", creature: along.predicate || "creature", affects: along.predicate || "creature",
            showPrompt: true, allowDone: true, preselectedIds: [...selected.keys()],
            promptTitle: kind === "through" ? "Moved through" : "Moved next to",
            promptText: `${selected.size} picked. Click a token to add or remove it, then Done.`,
          });
          if (answer?.canceled) { state.context.cancelTargetSelection?.(); state.aborted = true; return; }
          if (answer?.skipped || answer?.done || !answer?.id) { state.context.cancelTargetSelection?.(); break; }
          if (selected.has(answer.id)) selected.delete(answer.id);
          else { selected.set(answer.id, answer); markCommitted(state); }
        }
        picked = [...selected.values()];
      }
      if (!picked.length) continue;
      const tokens = picked.map((token) => ({ id: token.id, name: token.name || "" }));
      addTo(named[kind], tokens);
      addTo(along.group || "", tokens);
      if (!effects.length) continue;
      const group = `__along_${kind}`;
      setTargetGroup(state, group, tokens);
      await applyEffects(state, effects, group, { sourceLabel: state.action.name || "Ability" });
    }
  }

  async function applyMoveEffect(state, effect, targets, ctx) {
    const label = state.action.name || "Ability";
    const movers = (targets && targets.length ? targets : [state.sourcePlacement]).filter((item) => item && item.id);
    const moved = [];
    const heroes = [];
    for (const target of movers) {
      if (state.aborted) return;
      const distance = await moveDistanceFor(state, effect, target);
      const isHero = effect.heroesMove !== false && effect.verb !== "teleport"
        && target.id !== state.sourcePlacement?.id
        && typeof state.context.isHeroPlacement === "function" && state.context.isHeroPlacement(target.id)
        && typeof state.context.requestHeroMove === "function";
      if (isHero) { heroes.push({ target, distance }); continue; }
      if (await moveOneCreature(state, effect, target, distance)) {
        moved.push(target);
        if (effect.alongPath) await applyAlongPath(state, effect, target, state.lastMoveResult);
      }
    }
    if (heroes.length) {
      const reply = await state.context.requestHeroMove({
        abilityName: label,
        sourceName: state.heroName || "",
        moves: heroes.map(({ target, distance }) => ({ placementId: target.id, name: target.name || "", distance, verb: effect.verb || "shift" })),
      });
      const done = new Set((reply?.results || []).filter((item) => item?.moved).map((item) => item.placementId));
      heroes.forEach(({ target }) => { if (done.has(target.id)) moved.push(target); });
      const waited = heroes.map(({ target }) => `${target.name || "a hero"} ${done.has(target.id) ? "moved" : "stayed"}`).join(", ");
      await postChat(state.context, { message: `${state.heroName} - ${label}: ${waited}.` });
    }
    if (state.context.actionPayer && !state.committed) {
      if (!moved.length) { state.aborted = true; return; }
      markCommitted(state);
    }
    if (Array.isArray(effect.then) && effect.then.length && moved.length) {
      await runSubsetBranch(state, effect.then, moved, effect.target || state.currentGroup || "primary", ctx);
    }
  }

  // ---------- use another ability ----------
  //
  // The named ability (of the user, or with who:"target" of each target: "the target uses its signature ability")
  // runs inside this one: its own targets and rolls, `times` times. It costs nothing more. `edge` adds an edge (or,
  // negative, a bane) to its rolls; `sameTargets` gives it this ability's targets instead of picking.
  // Use the acting token's characteristics for an ability conferred on it.
  // The original user's kit, picks and ready trigger cannot supply those values.
  async function actorScope(state, user) {
    const sourcePlacement = liveTokenFor(state, user) || user;
    const raw = await boardFn(state, "getActorStats")?.(user.id)
      || sourcePlacement.monster?.attributes || sourcePlacement.stats || {};
    const names = ["Might", "Agility", "Reason", "Intuition", "Presence"];
    const stats = Object.fromEntries(names.map(name => [name.toLowerCase(), asInt(raw[name.toLowerCase()] ?? raw[name], 0)]));
    const heroName = sourcePlacement.name || user.name || "Creature";
    const hero = { name: heroName, stats };
    const bonus = name => asInt(stats[P.normalizeAttribute(name).toLowerCase()], 0);
    const strongest = names.map(attribute => ({ attribute, bonus: bonus(attribute) })).reduce((a, b) => a.bonus >= b.bonus ? a : b);
    const sourceTraits = { size: sourcePlacement.size || sourcePlacement.monster?.size, stability: sourcePlacement.stability ?? sourcePlacement.monster?.stability };
    return {
      hero, heroName, sourcePlacement, sourceTraits, appliedModifiers: [],
      context: {
        ...state.context, hero, sourcePlacement, sourceTraits, features: [], actionPayer: null,
        getAttributeBonus: bonus, getStrongestAttribute: () => strongest, getSkillBonus: () => 0,
        isWinded: undefined,
      },
    };
  }

  async function applyUseAbilityEffect(state, effect, targets) {
    const label = state.action.name || "Ability";
    const users = (effect.who === "target" ? targets || [] : [state.sourcePlacement]).filter(item => item?.id);
    const reused = (targets || []).filter(item => item?.id);
    for (const user of users) {
      if (state.aborted) return;
      const found = await boardFn(state, "getAbility")?.({ placementId: user.id, name: effect.ability });
      const name = found?.name || effect.ability;
      const key = user.id + "/" + name.trim().toLowerCase();
      const stack = state.abilityStack || [];
      if (!found?.automation?.cards?.some(card => card && card.type !== "trigger") || stack.includes(key) || stack.length >= 8) {
        await postChat(state.context, { message: `${state.heroName} - ${label}: ${user.name || "it"} uses ${name}${effect.times > 1 ? ` ${effect.times} times` : ""} (by hand).` });
        continue;
      }
      const otherUser = user.id !== state.sourcePlacement?.id;
      const acting = otherUser ? await actorScope(state, user) : {};
      const times = Math.max(1, asInt(effect.times, 1));
      // Charge only the parent action. A signature can in turn pick its own
      // "primary", choose an option or roll without overwriting the parent.
      fireActionUsedEvent(state);
      for (let use = 0; use < times && !state.aborted; use += 1) {
        const nested = schema.normalizeAutomation(found.automation);
        const child = {
          ...state, ...acting, automation: nested, action: { ...found, name, _granted: true },
          abilityStack: [...stack, key], executionKeywords: null, pendingWatches: null,
          groups: {}, currentGroup: null, areas: {}, currentArea: null, choices: {}, shiftPools: {},
          rollTargets: [], strikeIds: undefined, pickedTokenTargetIds: [], presetTargetIds: [],
          suggestedTargetId: otherUser ? "" : state.suggestedTargetId,
          triggerPayload: otherUser ? null : state.triggerPayload, actionUsedFired: true,
        };
        await postChat(state.context, { message: `${state.heroName} - ${label}: ${otherUser ? `${user.name || "the target"} uses` : "uses"} ${name}${times > 1 ? ` (${use + 1} of ${times})` : ""}.` });
        if (!otherUser) {
          const modifiers = collectMatchingModifiers(nested, child.action, child.context.features, child);
          if (modifiers.length) applyModifiersInPlace(nested, modifiers, child);
        }
        const run = nested.cards.filter(card => card && card.type !== "trigger");
        for (let index = 0; index < run.length && !child.aborted; index += 1) {
          const card = run[index];
          if (card.type === "powerRoll" && effect.edge) {
            if (effect.edge > 0) card.edge = Math.min(2, asInt(card.edge, 0) + effect.edge);
            else card.bane = Math.min(2, asInt(card.bane, 0) - effect.edge);
          }
          if (card.type === "target" && effect.sameTargets && reused.length) {
            setTargetGroup(child, card.name || "primary", reused);
            continue;
          }
          await runBlockAt(child, run, index);
        }
        if (child.aborted) state.aborted = true;
        if (child.acceptedPowerRollWithEdge) state.acceptedPowerRollWithEdge = true;
      }
    }
  }

  // "An ally gets a main action" / "uses its signature ability": a chat reminder (Brandon: "Chat reminder only").
  // "Knocked out of the sky": each flying target stops flying; the board's fall review settles the fall.
  // ---------- breakTerrain ----------
  //
  // "You heat the target and cause it to melt or combust, destroying it", "open a 1-square opening in the structure",
  // "you open up two holes". The board shows what can break in reach and breaks what is picked; with `area` it breaks
  // everything breakable in the placed area. Nothing in reach is said in chat, never an error.
  async function applyBreakTerrainEffect(state, effect) {
    const label = state.action.name || "Ability";
    if (typeof state.context.breakTerrain !== "function") {
      await postChat(state.context, { message: `${state.heroName} - ${label}: ${P.describeEffect ? P.describeEffect(effect) : "destroys part of the map"} (by hand: the Director's Break tool).` });
      return;
    }
    const area = effect.area ? state.areas?.[effect.area]?.template || null : null;
    if (effect.area && !area) {
      await postChat(state.context, { message: `${state.heroName} - ${label}: no area was placed, so nothing was destroyed.` });
      return;
    }
    const beforeFall = async fallers => {
      const unreduced = [];
      for (const { placement, holes } of fallers) {
        const target = liveTokenFor(state, placement);
        if (!target?.id || ["hover", "fly"].includes(target.movementMode)) continue;
        const block = { ...effect.beforeFall, target: "overOpening" };
        const rolling = { ...state, groups: { ...state.groups, overOpening: [target] }, currentGroup: "overOpening",
          openingSquares: holes, action: { ...state.action, name: label + " · " + (target.name || "Creature") } };
        await runPowerRollBlock(rolling, block);
        if (rolling.committed) markCommitted(state);
        if (rolling.actionUsedFired) state.actionUsedFired = true;
        if (rolling.aborted) { state.aborted = true; return null; }
        if (rolling.selectedTier === effect.unreducedTier) unreduced.push(target.id);
      }
      return { unreduced };
    };
    const result = await state.context.breakTerrain({
      sourceId: state.sourcePlacement?.id || "", count: effect.count, within: effect.within, what: effect.what,
      ...(effect.beforeFall ? { beforeFall } : {}),
      title: effect.label || label, ...(area ? { area } : {}),
    });
    if (effect.beforeFall) {
      if (result?.broke) markCommitted(state);
      else if (!state.committed) state.aborted = true;
    }
    const said = result?.cancelled ? "nothing was destroyed."
      : result?.none ? `nothing ${area ? "in the area" : "in reach"} can be destroyed.`
      : result?.broke ? `destroys ${result.summary || "part of the map"}.`
      : "nothing was destroyed.";
    await postChat(state.context, { message: `${state.heroName} - ${label}: ${said}` });
  }

  // ---------- raiseTerrain ----------
  //
  // "A pillar of earth rises out of the ground in that square." The board makes it of the blocks a summoned wall is
  // made of (each one breakable, with a top to stand on) and lifts whoever stands in the square onto it.
  async function applyRaiseTerrainEffect(state, effect, targets) {
    const label = state.action.name || "Ability";
    const height = Math.max(1, Math.min(10, asInt(effect.height, 0) + (effect.attribute ? resolveAttributeBonusForDamage(state, effect.attribute) : 0)));
    if (typeof state.context.raiseTerrain !== "function") {
      await postChat(state.context, { message: `${state.heroName} - ${label}: a pillar ${height} high rises (by hand: the wall template tool).` });
      return;
    }
    const payload = { sourceId: state.sourcePlacement?.id || "", height, material: effect.material || "stone" };
    if (effect.at === "self") payload.placementIds = [state.sourcePlacement?.id].filter(Boolean);
    else if (effect.at === "target") payload.placementIds = (targets || []).map((target) => target?.id).filter(Boolean);
    else {
      const area = state.areas?.[effect.at]?.template || null;
      if (!area) {
        await postChat(state.context, { message: `${state.heroName} - ${label}: no square was chosen, so no pillar rose.` });
        return;
      }
      payload.area = area;
    }
    const result = await state.context.raiseTerrain(payload);
    const lifted = Array.isArray(result?.lifted) && result.lifted.length ? ` ${result.lifted.join(", ")} ${result.lifted.length > 1 ? "rise" : "rises"} with it.` : "";
    await postChat(state.context, { message: `${state.heroName} - ${label}: ${result?.raised ? `a pillar ${height} high rises.${lifted}` : "no pillar could rise there."}` });
  }

  async function applyLandEffect(state, effect, targets) {
    const label = state.action.name || "Ability";
    const landed = [];
    for (const target of targets || []) {
      if (!target?.id) continue;
      const result = typeof state.context.landToken === "function" ? await state.context.landToken({ placementId: target.id }) : null;
      if (result?.landed) landed.push(target.name || "Target");
    }
    await postChat(state.context, { message: `${state.heroName} - ${label}: ${landed.length ? `${landed.join(", ")} ${landed.length > 1 ? "fall" : "falls"} out of the air.` : "nobody was flying."}` });
  }

  async function applyGrantActionEffect(state, effect, targets) {
    const label = state.action.name || "Ability";
    const names = (targets || []).map((target) => target?.name).filter(Boolean);
    const who = names.length ? names.join(", ") : "an ally";
    const extra = effect.text ? ` ${effect.text}` : "";
    await postChat(state.context, { message: `${state.heroName} - ${label}: ${who} ${names.length > 1 ? "get" : "gets"} ${effect.grant}.${extra}` });
  }

  // ---------- counters ----------
  //
  // Named counters on a creature (rage, deathcount, charges): `counter` changes one, `ifCounter` / branch "counter"
  // read one. The board keeps them on the token; a counter passive sets its start, limits and reset.

  function counterValueOf(state, subject, name) {
    if (!subject?.id) return null;
    if (typeof state.context.getCounter === "function") {
      const value = Number(state.context.getCounter({ placementId: subject.id, name }));
      return Number.isFinite(value) ? value : 0;
    }
    const token = liveTokenFor(state, subject);
    const value = Number(token?.counters?.[name]);
    return Number.isFinite(value) ? value : 0;
  }

  function counterInBand(value, test) {
    if (value === null) return false;
    if (test.min !== undefined && value < test.min) return false;
    if (test.max !== undefined && value > test.max) return false;
    return true;
  }

  async function applyCounterEffect(state, effect, targets) {
    const recipients = targets && targets.length ? targets : [state.sourcePlacement].filter((item) => item && item.id);
    const label = state.action.name || "Ability";
    for (const target of recipients) {
      if (state.aborted) return;
      if (!target?.id) continue;
      const amount = effect.amountDice ? rollDiceFormula(effect.amountDice) : asInt(effect.amount, effect.op === "set" ? 0 : 1);
      if (typeof state.context.changeCounter !== "function") {
        await postChat(state.context, { message: `${state.heroName} - ${label}: ${effect.name} ${effect.op === "set" ? "=" : effect.op === "spend" ? "-" : "+"}${amount} on ${target.name || "the target"} (by hand).` });
        continue;
      }
      const result = await state.context.changeCounter({
        placementId: target.id, name: effect.name, label: effect.label || "", op: effect.op || "add", amount,
        ...(effect.min !== undefined ? { min: effect.min } : {}), ...(effect.max !== undefined ? { max: effect.max } : {}),
      });
      if (result?.skipped) {
        await postChat(state.context, { message: `${target.name || "The target"} gains no ${effect.label || effect.name} (${result.reason || "skipped"}).` });
        continue;
      }
      const shown = result?.label || effect.label || effect.name;
      const short = effect.op === "spend" && result && result.previous < amount ? ` (only had ${result.previous})` : "";
      await postChat(state.context, { message: `${state.heroName} - ${label}: ${target.name || "the target"}'s ${shown} is now ${result?.value ?? "?"}${short}.` });
    }
  }

  async function applyIfCounterEffect(state, effect, targets, ctx) {
    const group = effect.target || state.currentGroup || "primary";
    if (effect.who !== "target") {
      const value = counterValueOf(state, state.sourcePlacement, effect.name);
      await runSubsetBranch(state, counterInBand(value, effect) ? effect.then : effect.else, null, group, ctx);
      return;
    }
    const subjects = (targets || []).filter((item) => item && item.id);
    const passed = subjects.filter((subject) => counterInBand(counterValueOf(state, subject, effect.name), effect));
    const failed = subjects.filter((subject) => !passed.includes(subject));
    await runSubsetBranch(state, effect.then, passed, group, ctx);
    if (state.aborted) return;
    await runSubsetBranch(state, effect.else, failed, group, ctx);
  }

  // ---------- buff ----------
  //
  // "Your next strike gets +2 damage", "edge on your next roll", "+1 potency until the end of your turn", "allies
  // have an edge against this target until...". A label on the token with an x; ticked in the roll window; used up
  // after the next matching roll unless `consume: "duration"`.

  // The rider itself is the primitives' (one copy, shared with the board: a trigger, aura or area can buff too).
  function buffRider(effect) {
    return P.buffRider(effect);
  }

  // Stability, saving throws, resisting potencies (stat-bonuses.mjs): the number written, plus the user's
  // characteristic when the recipe names one. Written into the rider as the buff is applied.
  const STAT_BONUS_FIELDS = ["stabilityBonus", "saveBonus", "potencyResist"];

  async function applyBuffEffect(state, effect, targets, ctx) {
    const recipients = targets && targets.length ? targets : [state.sourcePlacement].filter((item) => item && item.id);
    const statRider = {};
    if (STAT_BONUS_FIELDS.some((field) => effect[field] !== undefined)) {
      const own = effect.attribute ? resolveAttributeBonusForDamage(state, effect.attribute) : 0;
      STAT_BONUS_FIELDS.forEach((field) => {
        if (effect[field] === undefined) return;
        const amount = (Number(effect[field]) || 0) + own;
        if (amount) statRider[field] = amount;
      });
    }
    // "Extra damage equal to your Reason", "speed minus your Presence": the user's characteristic, times
    // `multiplier` (negative for a penalty), added to the number written, worked out as the buff is applied.
    if (effect.attribute) {
      const own = resolveAttributeBonusForDamage(state, effect.attribute) * (asInt(effect.multiplier, 1) || 1);
      ["damageBonus", "speedBonus"].forEach((field) => {
        if (effect[field] === undefined) return;
        const amount = (Number(effect[field]) || 0) + own;
        if (amount) statRider[field] = amount;
      });
    }
    await applyConditionEffect(state, {
      kind: "condition",
      name: "hiddenEffect",
      shown: true,
      label: effect.label || "Buff",
      duration: effect.duration || "endOfTurn",
      turnOf: effect.turnOf,
      stacks: effect.stacks === true,
      ...(effect.link ? { link: effect.link } : {}),
      rider: { ...buffRider(effect), ...statRider },
      consume: effect.consume === "duration" ? "manual" : "nextMatchingRoll",
      sourceId: state.sourcePlacement?.id || "",
    }, recipients, ctx);
    await sayMisplacedBuff(state, effect, recipients);
  }

  // An "against" buff that is only for one side's rolls (`rolledBy`), put on a creature that side does not roll
  // against: the user's own ally, or the user, for "the next ability roll an ally makes against the target"; the
  // user's enemy for "enemies take a bane on rolls against it". Nothing is refused: chat says what it does there.
  // Brandon, December 1, 2026: "indgo gave sharon remote assistance, then she used it, it didnt go away". On Sharon
  // it waits for a roll one of Indigo's allies makes against Sharon; her own rolls are not what the book speaks of.
  async function sayMisplacedBuff(state, effect, recipients) {
    if (effect.side !== "against" || !effect.rolledBy || !effect.modifier) return;
    const hero = state.heroName || "the user";
    const casterId = state.sourcePlacement?.id || "";
    const casterTeam = tokenTeam(liveTokenFor(state, state.sourcePlacement));
    const forEnemies = effect.rolledBy === "enemy";
    const word = String(effect.modifier).replace(/([A-Z])/g, " $1").toLowerCase();
    const roll = effect.appliesTo === "tests" ? "test" : effect.appliesTo === "strikes" ? "strike" : "ability roll";
    const once = effect.consume !== "duration";
    const rollers = once
      ? { ally: `one of ${hero}'s allies`, selfOrAlly: `${hero} or one of ${hero}'s allies`, enemy: `one of ${hero}'s enemies` }[effect.rolledBy]
      : { ally: `${hero}'s allies`, selfOrAlly: `${hero} and ${hero}'s allies`, enemy: `${hero}'s enemies` }[effect.rolledBy];
    if (!rollers) return;
    const lines = [];
    for (const target of recipients || []) {
      if (!target?.id) continue;
      // An object is on nobody's side: an edge against a door is as the book has it.
      if (typeof state.context.getTargetFacts === "function" && state.context.getTargetFacts(target.id)?.kind === "object") continue;
      const isUser = target.id === casterId;
      const sameSide = isUser || tokenTeam(liveTokenFor(state, target)) === casterTeam;
      // Where the book means it to go: on the user's enemy for allies' rolls, on the user's side for enemies' rolls.
      if (forEnemies ? sameSide : !sameSide) continue;
      const name = target.name || "the target";
      const where = forEnemies ? `${hero}'s enemy` : isUser ? "the one using it" : `on ${hero}'s side`;
      const whose = once ? `the next ${roll} ${rollers} makes against ${name}` : `each ${roll} ${rollers} make against ${name}`;
      lines.push(`${name} is ${where}: the ${word} is only for ${whose}. It does nothing for ${name}'s own rolls.`);
    }
    if (!lines.length) return;
    await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${lines.join("\n")}` });
  }

  // ---------- maliceGain ----------
  //
  // "Gain 1 Malice when a demon dies within 10 squares": the Malice counter goes up and chat says why. The
  // Director can still change the counter by hand.

  async function applyMaliceGainEffect(state, effect) {
    const label = state.action.name || "Ability";
    const amount = effect.amountDice ? rollDiceFormula(effect.amountDice) : asInt(effect.amount, 1);
    if (!amount) return;
    fireActionUsedEvent(state);
    const result = typeof state.context.gainMalice === "function"
      ? await state.context.gainMalice({ amount, abilityName: label })
      : null;
    if (!result || result.skipped) {
      await postChat(state.context, { message: `${state.heroName} - ${label}: the Director ${amount < 0 ? "loses" : "gains"} ${Math.abs(amount)} Malice (${amount < 0 ? "take it off" : "add it"} by hand).` });
      return;
    }
    await postChat(state.context, {
      message: `${state.heroName} - ${label}: ${amount < 0 ? "−" : "+"}${Math.abs(amount)} Malice${Number.isFinite(result.current) ? ` (now ${result.current})` : ""}.`,
    });
  }

  // ---------- loseRecoveries ----------

  async function applyLoseRecoveriesEffect(state, effect, targets) {
    const label = state.action.name || "Ability";
    for (const target of targets || []) {
      if (state.aborted) return;
      if (!target?.id) continue;
      const count = Math.max(1, effect.amountDice ? rollDiceFormula(effect.amountDice) : asInt(effect.amount, 1));
      const word = count === 1 ? "Recovery" : "Recoveries";
      if (typeof state.context.spendRecoveryForTarget !== "function") {
        await postChat(state.context, { message: `${state.heroName} - ${label}: ${target.name || "the target"} loses ${count} ${word} (by hand).` });
        continue;
      }
      const result = await state.context.spendRecoveryForTarget({ placementId: target.id, recoveries: count, abilityName: label });
      const name = result?.name || target.name || "The target";
      await postChat(state.context, {
        message: result?.skipped || !result
          ? `${state.heroName} - ${label}: ${name} loses ${count} ${word}; take them off by hand${result?.reason ? ` (${result.reason})` : ""}.`
          : `${state.heroName} - ${label}: ${name} loses ${asInt(result.spent, count)} ${word}${Number.isFinite(result.currentRecoveries) ? ` (${result.currentRecoveries} left)` : ""}.`,
      });
    }
  }

  // ---------- endCondition ----------
  //
  // Ends conditions on each target: "an ally ends one condition on them", "end one save-ends effect". With more
  // than the allowed number to choose from, the user picks.

  function conditionDurationKind(condition) {
    const source = condition?.duration ?? condition?.mode ?? condition?.type ?? "";
    const text = String(typeof source === "string" ? source : source?.type || "").toLowerCase().replace(/[^a-z]/g, "");
    if (text === "saveends" || text === "save") return "saveEnds";
    if (text === "endofturn" || text === "eot") return "endOfTurn";
    if (text === "endofencounter" || text === "encounter") return "endOfEncounter";
    return text || "saveEnds";
  }

  function conditionLabel(condition) {
    const name = String(condition?.name || "condition");
    const kind = conditionDurationKind(condition);
    const words = { saveEnds: "save ends", endOfTurn: "end of turn", endOfEncounter: "end of encounter" };
    return words[kind] ? `${name} (${words[kind]})` : name;
  }

  async function applyEndConditionEffect(state, effect, targets) {
    const label = state.action.name || "Ability";
    for (const target of targets || []) {
      if (state.aborted) return;
      if (!target?.id) continue;
      const token = liveTokenFor(state, target);
      const name = token?.name || target.name || "The target";
      const candidates = tokenConditions(token).filter((condition) => {
        const conditionName = String(condition.name || "").trim().toLowerCase();
        if (!conditionName || conditionName === "hiddeneffect" || conditionName === "dying") return false;
        if (effect.condition && effect.condition.length) {
          const names = [condition.name, condition.text, condition.label].map((value) => String(value || "").trim().toLowerCase());
          if (!effect.condition.some((wanted) => names.includes(wanted))) return false;
        }
        if (effect.duration && effect.duration !== "any" && ![].concat(effect.duration).includes(conditionDurationKind(condition))) return false;
        return true;
      });
      if (!candidates.length) {
        await postChat(state.context, { message: `${state.heroName} - ${label}: ${name} has nothing to end.` });
        continue;
      }
      const count = Math.max(1, asInt(effect.count, 1));
      let chosen = candidates;
      if (effect.pick !== "all" && candidates.length > count) {
        chosen = [];
        const left = candidates.map((condition, index) => ({ condition, id: `c${index}` }));
        while (chosen.length < count && left.length) {
          const option = await askChoice(state, {
            prompt: `Which effect on ${name} ends?${count > 1 ? ` (${chosen.length + 1} of ${count})` : ""}`,
            options: left.map((entry) => ({ id: entry.id, label: conditionLabel(entry.condition) })),
          });
          if (state.aborted || !option) return;
          const at = left.findIndex((entry) => entry.id === option.id);
          chosen.push(left[at].condition);
          left.splice(at, 1);
        }
      } else if (effect.pick !== "all") {
        chosen = candidates.slice(0, count);
      }
      const ended = [];
      for (const condition of chosen) {
        if (typeof state.context.removeCondition !== "function") break;
        const result = await state.context.removeCondition({ placementId: target.id, condition, abilityName: label });
        if (result?.removed !== false) ended.push(condition);
      }
      if (typeof state.context.removeCondition !== "function") {
        await postChat(state.context, { message: `${state.heroName} - ${label}: end ${chosen.map((c) => c.name).join(", ")} on ${name} by hand.` });
        continue;
      }
      await postChat(state.context, {
        message: ended.length
          ? `${state.heroName} - ${label}: ${chosen.length === ended.length ? "" : "only "}${ended.map((c) => c.name).join(", ")} on ${name} ${ended.length === 1 ? "ends" : "end"}.`
          : `${state.heroName} - ${label}: could not end ${chosen.map((c) => c.name).join(", ")} on ${name}; remove it by hand.`,
      });
    }
  }

  async function applyMarkEffect(state, effect, targets) {
    const groupName = effect.target || state.currentGroup || "primary";
    const markTargets = effect.target ? getTargetGroup(state, effect.target) : targets;
    const target = (markTargets || []).find((item) => item?.id);
    if (!target?.id) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: no target to mark.`,
      });
      return;
    }
    if (typeof state.context.applyMark !== "function") {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: mark ${target.name || "target"} manually.`,
      });
      return;
    }
    const result = await state.context.applyMark({
      markType: effect.markType || "judgment",
      sourceId: state.sourcePlacement?.id || "",
      sourceName: state.heroName || state.sourcePlacement?.name || "Source",
      targetId: target.id,
      targetName: target.name || "",
      abilityId: state.action?.id || "",
      abilityName: state.action?.name || "Ability",
      duration: effect.duration || "endOfEncounter",
      exclusivePerSource: effect.exclusivePerSource !== false,
      exclusivePerTarget: effect.exclusivePerTarget !== false,
      transfer: effect.transfer !== false,
    });
    const oldText = result?.oldTargetName ? ` Previous ${effect.markType || "mark"} on ${result.oldTargetName} ends.` : "";
    const replacedText = result?.replacedSourceName ? ` It replaces ${result.replacedSourceName}'s mark.` : "";
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ${target.name || "target"} is judged.${oldText}${replacedText}`,
    });
    if (groupName) setTargetGroup(state, groupName, [target]);
  }

  async function applyEndMarkEffect(state, effect, targets) {
    if (typeof state.context.endMark !== "function") {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: end ${effect.markType || "mark"} manually.`,
      });
      return;
    }
    const markTargets = effect.target ? getTargetGroup(state, effect.target) : targets;
    const result = await state.context.endMark({
      markType: effect.markType || "judgment",
      sourceId: state.sourcePlacement?.id || "",
      targetId: markTargets?.[0]?.id || "",
      scope: effect.scope || "selfOwned",
      reason: "ability",
    });
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ended ${effect.markType || "mark"}${result?.targetName ? ` on ${result.targetName}` : ""}.`,
    });
  }

  function resolveScopedFlagIds(state, effect, targets) {
    const payload = state.triggerPayload?.payload || state.triggerPayload || {};
    const sourceId = effect.source === "eventSource"
      ? payload.sourceId || ""
      : state.sourcePlacement?.id || "";
    let targetId = "";
    if (effect.target === "eventTarget") {
      targetId = payload.targetId || payload.placementId || "";
    } else if (effect.target === "judgedTarget" && typeof state.context.getMarkedTarget === "function") {
      targetId = state.context.getMarkedTarget({ markType: "judgment", sourceId: state.sourcePlacement?.id || "" })?.id || "";
    }
    if (!targetId) targetId = (targets || []).find((t) => t?.id)?.id || payload.targetId || payload.placementId || "";
    return { sourceId, targetId };
  }

  async function applyIfScopedFlagEffect(state, effect, targets, ctx) {
    if (effect.afterTeleport && !state.teleported?.has(state.sourcePlacement?.id)) return;
    if (effect.key?.startsWith("use:")) {
      const present = state.localFlags?.has(effect.key) || false;
      const branch = (effect.mode === "set" ? present : !present) ? effect.then : effect.else;
      if (branch?.length) await applyEffects(state, branch, null, ctx);
      return;
    }
    if (typeof state.context.checkScopedFlag !== "function") return;
    const ids = resolveScopedFlagIds(state, effect, targets);
    const result = await state.context.checkScopedFlag({
      scope: effect.scope || "round",
      key: effect.key || "",
      sourceId: ids.sourceId,
      targetId: ids.targetId,
    });
    const isSet = Boolean(result?.set);
    const matched = effect.mode === "set" ? isSet : !isSet;
    const branch = matched ? effect.then : effect.else;
    if (!Array.isArray(branch) || !branch.length) return;
    await applyEffects(state, branch, null, ctx);
  }

  async function applySetScopedFlagEffect(state, effect, targets) {
    if (effect.key?.startsWith("use:")) {
      (state.localFlags ||= new Set()).add(effect.key);
      return;
    }
    if (typeof state.context.setScopedFlag !== "function") return;
    const ids = resolveScopedFlagIds(state, effect, targets);
    await state.context.setScopedFlag({
      scope: effect.scope || "round",
      key: effect.key || "",
      sourceId: ids.sourceId,
      targetId: ids.targetId,
    });
  }

  function resolveUsageLimitIds(state, limit) {
    const sourceId = state.sourcePlacement?.id || "";
    return {
      sourceId,
      targetId: limit?.target === "self" ? sourceId : sourceId,
    };
  }

  async function checkUsageLimit(state) {
    const limit = state.automation?.usageLimit;
    if (!limit || !limit.key || typeof state.context.checkScopedFlag !== "function") {
      return { allowed: true };
    }
    const ids = resolveUsageLimitIds(state, limit);
    if (!ids.sourceId || !ids.targetId) {
      return { allowed: true };
    }
    const result = await state.context.checkScopedFlag({
      scope: limit.scope || "round",
      key: limit.key,
      sourceId: ids.sourceId,
      targetId: ids.targetId,
    });
    if (result?.set) {
      const message = limit.message || `${state.action.name || "Ability"} has already been used this ${limit.scope || "round"}.`;
      // A warning, not a block: it can be used anyway.
      if (limit.warn === true) {
        const anyway = global.UIKit?.confirm
          ? await global.UIKit.confirm({ title: state.action.name || "Ability", message: `${message} Use it anyway?`, confirmText: "Use it anyway", cancelText: "Cancel" })
          : global.confirm(`${message} Use it anyway?`);
        if (anyway) { state.keepUsageMark = true; return { allowed: true, overridden: true }; }
      }
      return { allowed: false, message };
    }
    return { allowed: true };
  }

  // A refused ability never ran, so what was paid for it goes back: a monster's
  // Malice is taken before the runner opens, a hero's resource just after.
  // The ability has gone off: something was picked, rolled or applied. From here a cancel gives nothing back.
  function markCommitted(state) {
    if (!state || state.committed) return;
    state.committed = true;
    // Notify local observers once, before movement can change the caster's
    // position. The actionUsed rules event has its own (sometimes later) timing.
    if (state.sourcePlacement?.id && typeof document !== "undefined" && typeof CustomEvent === "function") {
      document.dispatchEvent?.(new CustomEvent("ability-automation:committed", {
        detail: { sourceId: state.sourcePlacement.id, actionName: state.action?.name || "" },
      }));
    }
  }

  // Cancelled before anything happened: everything it cost comes back (once).
  async function refundCanceledAbility(state) {
    if (!state || state.committed || state.canceledRefunded) return;
    state.canceledRefunded = true;
    const spends = [state.abilityResourceSpend, ...(state.uncommittedSpends || [])].filter((spend) => Number(spend?.spent) > 0);
    // The tracker consumes its refund receipt. Keep the amount for chat.
    const total = spends.map((spend) => `${spend.spent} ${spend.resource || "resource"}`).join(", ");
    const triggered = state.triggeredActionSpend?.consumed ? state.triggeredActionSpend : null;
    if (typeof state.context.refundAbility === "function" && (spends.length || triggered || state.context.resourceReservation?.maliceSpent > 0)) {
      const list = spends.length ? spends : [null];
      for (let index = 0; index < list.length; index += 1) {
        try {
          await state.context.refundAbility({
            resourceSpend: list[index],
            triggeredActionSpend: index === 0 ? triggered : null,
            action: state.action,
            sourcePlacementId: state.sourcePlacement?.id || "",
            canceled: true,
          });
        } catch (error) {
          console.warn("[AbilityAutomationRunner] refund failed", error);
        }
      }
    }
    try { await clearUsageLimit(state); } catch (error) { /* nothing was marked */ }
    if (spends.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: canceled before anything happened, ${total} given back.`,
      });
    }
  }

  async function refundRefusedAbility(state) {
    state.canceledRefunded = true;
    if (typeof state.context.refundAbility !== "function") return;
    await state.context.refundAbility({
      resourceSpend: state.abilityResourceSpend,
      triggeredActionSpend: state.triggeredActionSpend || null,
      action: state.action,
      sourcePlacementId: state.sourcePlacement?.id || "",
      refused: true,
    });
  }

  async function markUsageLimit(state) {
    const limit = state.automation?.usageLimit;
    if (!limit || !limit.key || typeof state.context.setScopedFlag !== "function") {
      return;
    }
    const ids = resolveUsageLimitIds(state, limit);
    if (!ids.sourceId || !ids.targetId) {
      return;
    }
    await state.context.setScopedFlag({
      scope: limit.scope || "round",
      key: limit.key,
      sourceId: ids.sourceId,
      targetId: ids.targetId,
    });
  }

  // Choose one effect to end on the user or a creature in its aura (Reorder).
  async function applyEndConditionChoiceEffect(state, effect) {
    const choose = state.context.chooseConditionToEnd || global.VTTBoardCallbacks?.chooseConditionToEnd;
    if (typeof choose !== "function" || !state.sourcePlacement?.id) {
      await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: end one save-ends or end-of-turn effect by hand.` });
      return;
    }
    const result = await choose({ sourceId: state.sourcePlacement.id, among: effect.among || {}, title: state.action.name || "End an effect", message: "Choose one effect to end." });
    await postChat(state.context, {
      message: result?.ended
        ? `${state.heroName} - ${state.action.name || "Ability"}: ${result.name}'s ${result.condition} ends.`
        : `${state.heroName} - ${state.action.name || "Ability"}: ${result?.reason === "none" ? "nothing to end" : "nothing ended"}.`,
    });
  }

  // A named aura of the user's grows or shrinks (Synapse Field: "the size of your Null Field increases by 1").
  async function applyAuraSizeEffect(state, effect) {
    const resize = state.context.resizeAura || global.VTTBoardCallbacks?.resizeAura;
    if (typeof resize !== "function" || !state.sourcePlacement?.id) {
      await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: ${effect.aura || "the aura"} ${effect.by > 0 ? "+" : ""}${effect.by} size, apply by hand.` });
      return;
    }
    const result = await resize({ placementId: state.sourcePlacement.id, aura: effect.aura, by: effect.by, until: effect.until || "combatEnd", key: state.action.name || "growth" });
    const until = effect.until === "turnStart" ? " until the start of your next turn" : " until the end of the encounter";
    await postChat(state.context, {
      message: result?.applied
        ? `${state.heroName} - ${state.action.name || "Ability"}: ${result.name || effect.aura} is now ${result.radius} square${result.radius === 1 ? "" : "s"}${until}.`
        : `${state.heroName} - ${state.action.name || "Ability"}: ${effect.aura} is not on, nothing to grow (switch it on first).`,
    });
  }

  async function applyAuraEffect(state, effect, targets) {
    const enabled = effect.enabled !== false;
    const fromAttribute = effect.radiusAttribute && typeof state.context.getAttributeBonus === "function"
      ? asInt(state.context.getAttributeBonus(effect.radiusAttribute), 0)
      : 0;
    const radius = Math.min(20, Math.max(1, effect.radiusAttribute ? fromAttribute : asInt(effect.radius, 1)));
    const targetMode = effect.target === "target" ? "target" : "self";
    let ids = [];
    if (targetMode === "target") {
      ids = (targets || []).map((t) => t?.id).filter(Boolean);
    } else if (state.sourcePlacement?.id) {
      ids = [state.sourcePlacement.id];
    }
    if (!ids.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} — apply manually (no token).`,
      });
      return;
    }
    if (typeof state.context.setAura === "function") {
      const attributeBonuses = {};
      if (typeof state.context.getAttributeBonus === "function") {
        for (const attr of ["Might", "Agility", "Reason", "Intuition", "Presence"]) {
          attributeBonuses[attr] = state.context.getAttributeBonus(attr) || 0;
        }
      }
      const timed = Array.isArray(effect.triggers) && effect.triggers.length && Array.isArray(effect.effects) && effect.effects.length;
      const automation = timed || effect.potency || effect.occupants || effect.marker
        ? {
            ...(effect.marker ? {marker:true} : {}),
            ...(effect.excludeCaster ? {excludeCaster:true} : {}),
            abilityId: state.action?.id || "",
            abilityName: state.action?.name || "Aura",
            sourceId: state.sourcePlacement?.id || "",
            sourceName: state.heroName || "",
            affects: effect.affects || "creature",
            triggers: timed ? effect.triggers : [],
            effects: timed ? effect.effects : [],
            potency: effect.potency || null,
            occupants: effect.occupants || null,
            expires: effect.expires || null,
            requires: effect.requires || null,
            followsAura: effect.followsAura || null,
            autoOn: effect.autoOn || null,
            attributeBonuses,
          }
        : null;
      let nowEnabled = enabled;
      for (const id of ids) {
        const answer = await state.context.setAura({
          placementId: id,
          enabled,
          radius,
          color: effect.color || "",
          automation,
          // A second aura of the same ability keeps its own place (the effect's `id`).
          ...(effect.id && automation ? { auraId: `${state.sourcePlacement?.id || id}:${String(state.action?.id || state.action?.name || "aura").toLowerCase().replace(/[^a-z0-9]+/g, "-")}:${effect.id}` } : {}),
          // Switched on by itself at a fight's start: never toggled off.
          toggle: effect.toggle === true && !state.action?._ensureAuraOn,
        });
        if (typeof answer?.enabled === "boolean") nowEnabled = answer.enabled;
      }
      const on = targetMode === "target" ? ` on ${(targets || []).map((t) => t?.name).filter(Boolean).join(", ") || "the target"}` : "";
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: aura ${nowEnabled ? `on, ${radius} ${radius === 1 ? "square" : "squares"}` : "off"}${on}.`,
      });
      return;
    }
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} — apply manually.`,
    });
  }

  // A spend decided before the roll (timing "preRoll") is known by what it is, so the same spend written into each
  // tier is asked about once.
  function spendSignature(effect) {
    // The cap changes what a tier delivers, never the price of this roll.
    return JSON.stringify([effect.resource || "", effect.amount || 1, effect.maxAmount || 0, !!effect.allCurrent, effect.prompt || "", effect.effects || []]);
  }

  // Before an ability's dice are rolled: every preRoll spend in it not yet decided is asked about now.
  async function offerPreRollSpends(state) {
    const spends = [];
    walkAutomationEffects(state.automation, (effect) => {
      if (effect?.kind === "spend" && effect.timing === "preRoll") spends.push(effect);
    });
    if (!spends.length) return;
    if (!state.preRollSpends) state.preRollSpends = new Map();
    for (const effect of spends) {
      if (state.aborted) return;
      const key = spendSignature(effect);
      if (state.preRollSpends.has(key)) continue;
      const decision = await askSpend(state, effect, " (before the roll)");
      state.preRollSpends.set(key, decision);
    }
  }

  async function applySpendEffect(state, effect, targets, ctx) {
    // Decided before the roll: its effects run now if it was spent, nothing if not, with no second question.
    const decided = effect.timing === "preRoll" ? state.preRollSpends?.get(spendSignature(effect)) : null;
    // In a per-target roll (ctx.rollSpends) the question belongs to the roll, not to each target: the first row to
    // reach it is asked and charged, later rows reuse that answer and only apply the effects to their own target.
    // It is known by what is asked (resource, amount, wording), not by its effects, so the same spend written into
    // each tier with that tier's own effects is still one question; a second spend with the same question in one
    // tier is its own (counted per row).
    let rollKey = "";
    if (!decided && ctx?.rollSpends instanceof Map) {
      const question = JSON.stringify([effect.resource || "", effect.amount || 1, effect.maxAmount || 0, !!effect.allCurrent, effect.prompt || ""]);
      const seen = ctx.rowSpendCounts instanceof Map ? ctx.rowSpendCounts : null;
      const nth = seen ? (seen.get(question) || 0) : 0;
      if (seen) seen.set(question, nth + 1);
      rollKey = `${question}#${nth}`;
    }
    let outcome = decided || (rollKey && ctx.rollSpends.has(rollKey) ? ctx.rollSpends.get(rollKey) : null);
    if (!outcome) {
      // A preRoll spend reached before any roll was opened (an ability with no roll of its own, such as a reaction
      // whose spend buys a free strike) is decided here. It is written down first, so a roll opened by its own
      // effects, which offers every undecided preRoll spend, never asks for it, or charges it, a second time.
      const reachedPreRoll = effect.timing === "preRoll";
      const preRollKey = reachedPreRoll ? spendSignature(effect) : "";
      if (reachedPreRoll) {
        if (!state.preRollSpends) state.preRollSpends = new Map();
        state.preRollSpends.set(preRollKey, { spent: 0, pending: true });
      }
      outcome = await askSpend(state, effect, "");
      if (reachedPreRoll) state.preRollSpends.set(preRollKey, outcome || { spent: 0 });
      if (rollKey) ctx.rollSpends.set(rollKey, outcome || { spent: 0 });
    }
    // "Spend 1 Essence: twice your Reason instead": `else` is what happens when nothing is spent.
    if (!outcome?.spent) {
      if (Array.isArray(effect.else) && effect.else.length) await applyEffects(state, effect.else, effect.target || null, ctx);
      return;
    }
    // "For each essence spent" (`perSpent`): the effects are written for one; N spent multiplies their numbers.
    let times = effect.perSpent ? Math.max(1, Math.floor(asInt(outcome.spent, 1) / Math.max(1, asInt(effect.amount, 1)))) : 1;
    if (effect.perSpent && effect.perSpentCap?.length) {
      let cap = 0;
      const parts = [];
      for (const ref of effect.perSpentCap) {
        const { value, label } = await readActionNumber(state, ref, "Limit");
        if (state.aborted) return;
        cap += value;
        parts.push(label || String(value));
      }
      if (times > cap) {
        const names = targets.map(t => t.name || t.id).join(", ");
        await postChat(state.context, { message: `${state.action.name} · ${names} · capped at ${cap} (${parts.join(" + ")}).` });
        times = cap;
      }
      if (!times) return;
    }
    await applyEffects(state, effectsTimes(effect.effects || [], times, effect.perSpent === "dice"), effect.target || null, ctx);
  }

  const PER_SPENT_FIELDS = { heal: ["recoveries", "amount"], damage: ["amount"], temporaryStamina: ["amount"], surgeGain: ["amount"], teleport: ["distance"], forcedMovement: ["distance"], shift: ["distance"] };
  function effectsTimes(effects, times, diceOnly = false) {
    if (!(times > 1)) return effects;
    return effects.map((inner) => {
      if (inner?.kind === "ifTarget") {
        return { ...inner, then: effectsTimes(inner.then || [], times, diceOnly), else: effectsTimes(inner.else || [], times, diceOnly) };
      }
      const fields = PER_SPENT_FIELDS[inner?.kind];
      if (!fields) return inner;
      const copy = { ...inner };
      if (!diceOnly) for (const field of fields) if (typeof copy[field] === "number" && copy[field]) copy[field] *= times;
      // Roll one combined damage pool. Applying each die as a separate
      // attack would count weakness, immunity and reactions repeatedly.
      if (copy.kind === "damage" && copy.amountDice) {
        copy.amountDice = copy.amountDice.replace(/^(\d+)d/i, (_, count) => (Number(count) * times) + "d");
      }
      return copy;
    });
  }

  // Asks for a spend and takes it: { spent, resource } when spent, { spent: 0 } when declined or not possible.
  async function askSpend(state, effect, when) {
    let amount = effect.amount || 1;
    let pool;
    if (effect.allCurrent) {
      pool = await state.context.peekHeroicResource?.({resource: effect.resource});
      // Use the actual pool. A hero who can go below zero has more spending
      // capacity than current resource and must not be pushed into debt.
      if (pool?.skipped && pool.reason === "resource-mismatch") return {spent:0};
      amount = Number.isSafeInteger(pool?.current) ? Math.max(0, pool.current)
        : (await readActionNumber(state, {source:"currentResource"}, "Spend")).value;
      if (state.aborted) return { spent: 0 };
      if (!amount) {
        await postChat(state.context, {message: state.action.name + " · no current resource to spend."});
        return {spent:0};
      }
    }
    const cost = `${amount} ${pool?.resource || effect.resource || "resource"}`;
    const inner = (effect.effects || []).map(P.describeEffect).filter(Boolean).join("; ");
    const spendResult = typeof state.context.spendHeroicResource === "function"
      ? await state.context.spendHeroicResource({
        amount,
        maxAmount: effect.allCurrent ? amount : effect.maxAmount || 0,
        ...(effect.allCurrent ? {allowOverride:true} : {}),
        resource: effect.resource || "",
        abilityName: state.action.name || "Ability",
        prompt: effect.prompt || `Spend ${cost} for ${state.action.name || "this ability"}?\n${inner || "(no listed effect)"}`,
      })
      : null;
    if (spendResult?.skipped) {
      if (spendResult.reason !== "insufficient") {
        await postChat(state.context, {
          message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} — apply manually.`,
        });
      }
      return { spent: 0 };
    }
    if (spendResult?.canceled) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: declined to spend ${cost}${when}.`,
      });
      return { spent: 0 };
    }
    if (!spendResult) {
      const question = `Spend ${cost} for ${state.action.name || "this ability"}?\n${inner || "(no listed effect)"}`;
      const proceed = global.UIKit
        ? await global.UIKit.confirm({
          title: "Spend Resource",
          message: question,
          // Not spending carries on with the ability; it never cancels it.
          confirmText: `Spend ${cost}`,
          cancelText: "Don't spend",
        })
        : global.confirm(question);
      if (!proceed) {
        await postChat(state.context, {
          message: `${state.heroName} - ${state.action.name || "Ability"}: declined to spend ${cost}${when}.`,
        });
        return { spent: 0 };
      }
    }
    if (effect.allCurrent && spendResult?.overrideAmount > 0) {
      const declared = asInt(spendResult.overrideAmount, 0);
      await postChat(state.context, {message: `${state.action.name} · counting ${declared} by override. The resource pool is unchanged.`});
      return {spent:declared, resource:spendResult.resource, declared:true};
    }
    const spent = spendResult?.spent ?? amount;
    if (spent < (effect.amount || 1)) return { spent: 0 };
    const resource = spendResult?.resource || effect.resource || "resource";
    if (spent > 0) (state.effectSpends ||= []).push({ resource, amount: spent });
    if (spent > 0 && state.committed) fireActionUsedEvent(state);
    else if (spent > 0) (state.uncommittedSpends ||= []).push({ spent, resource });
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: spent ${spent} ${resource}${when}.`,
    });
    return { spent, resource };
  }

  function chooseResourceShares(state, targets, pool, cap) {
    const host = makeHost(state.action.name || "Share a resource", state.heroName, "choice", state.context?.automationAnchor || null);
    const share = Math.floor(pool / targets.length);
    host.querySelector("[data-power-roll-body]").innerHTML = `
      <form class="power-roll-runner__section power-roll-runner__test" data-resource-shares>
        <p>Share ${pool} Heroic Resource. Each ally can gain up to ${cap}.</p>
        ${targets.map((target, i) => `<label>${escapeHtml(target.name || "Ally " + (i + 1))}
          <input type="number" min="0" step="1" required value="${Math.min(cap, share + Number(i < pool % targets.length))}">
        </label>`).join("")}
        <p role="status" data-total></p>
        <button type="submit" class="dice-btn dice-btn-primary">Apply shares</button>
      </form>`;
    const form = host.querySelector("[data-resource-shares]");
    const inputs = Array.from(form.querySelectorAll("input"));
    const update = () => {
      const shares = inputs.map(field => field.valueAsNumber);
      const total = shares.reduce((sum, n) => sum + n, 0);
      const over = total > pool || shares.some(n => n > cap);
      const valid = shares.every(n => Number.isSafeInteger(n) && n >= 0) && Number.isSafeInteger(total);
      const status = form.querySelector("[data-total]");
      status.textContent = !valid ? "Use whole numbers of 0 or more."
        : total + " of " + pool + " assigned. " + (over ? "The pool or an ally’s limit is exceeded." : (pool - total) + " left.");
      status.classList.toggle("power-roll-runner__warning", !valid || over);
      const button = form.querySelector("button");
      button.textContent = over ? "Override and apply shares" : "Apply shares";
      button.disabled = !valid || total < 1;
      return button.disabled ? null : shares;
    };
    form.addEventListener("input", update);
    update();
    return new Promise(resolve => {
      host.addEventListener("automation-cancel", () => resolve(null), { once: true });
      form.addEventListener("submit", event => {
        event.preventDefault();
        const shares = update();
        if (!shares) return;
        closeRunner();
        resolve(shares);
      });
    });
  }

  async function applyResourceGainEffect(state, effect, targets, _ctx) {
    const amount = asInt(effect.amount, 0);
    if (effect.split) {
      const recipients = Array.from(new Map((targets || []).filter(t => t?.id).map(t => [t.id, t])).values());
      if (!recipients.length || effect.who !== "target" || amount <= 0 || effect.maxEach <= 0) {
        state.aborted = true;
        await postChat(state.context, { message: "No eligible targets or resource pool. No shares applied." });
        return;
      }
      const shares = await chooseResourceShares(state, recipients, amount, effect.maxEach);
      if (!shares) { state.aborted = true; return; }
      markCommitted(state);
      fireActionUsedEvent(state);
      for (const [i, target] of recipients.entries()) {
        if (shares[i]) await applyResourceGainEffect(state, { ...effect, split: false, amount: shares[i] }, [target], _ctx);
      }
      return;
    }
    if (!amount) return;
    // "Each target gains 2 of their Heroic Resource" ("who": "target"): each creature's own bar, whatever it is
    // called. A creature with no sheet (a monster) gains nothing, and chat says so.
    if (effect.who === "target") {
      const give = boardFn(state, "giveHeroicResource");
      const who = `${state.heroName} - ${state.action.name || "Ability"}`;
      for (const target of (targets || []).filter((item) => item && item.id)) {
        let result = null;
        try { result = give ? await give({ placementId: target.id, amount, abilityName: state.action.name || "Ability" }) : null; } catch (error) { result = null; }
        if (result?.applied !== undefined) await postChat(state.context, { message: `${who}: ${result.name || target.name || "the target"} ${amount >= 0 ? "gains" : "loses"} ${Math.abs(amount)} ${result.resource || "of their Heroic Resource"}${Number.isFinite(result.current) ? ` (now ${result.current})` : ""}.` });
        else if (result?.reason === "not-pc") await postChat(state.context, { message: `${who}: ${target.name || "the target"} has no Heroic Resource.` });
        else if (result?.reason === "gain-declined") await postChat(state.context, { message: who + ": skipped the gain for " + (target.name || "the target") + "." });
        else await postChat(state.context, { message: `${who}: ${target.name || "the target"} ${amount >= 0 ? "gains" : "loses"} ${Math.abs(amount)} of their Heroic Resource (by hand).` });
      }
      return;
    }
    const resourceName = effect.resource || "";
    if (typeof state.context.applyResourceGain === "function") {
      const allow = boardFn(state, "allowResourceGain");
      if (amount > 0 && allow && !await allow({ placementId: state.sourcePlacement?.id, amount, resource: resourceName, title: state.context.hero?.resource?.title })) return;
      const result = await state.context.applyResourceGain({
        amount,
        resource: resourceName,
        abilityName: state.action.name || "Ability",
      });
      if (result?.skipped && result.reason === "resource-mismatch") {
        await postChat(state.context, {
          message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} — caster's resource is "${result.resource}", manual adjust needed.`,
        });
        return;
      }
      if (result?.applied !== undefined) {
        const sign = result.applied >= 0 ? "+" : "";
        await postChat(state.context, {
          message: `${state.heroName} - ${state.action.name || "Ability"}: ${sign}${result.applied} ${result.resource || resourceName || "resource"} (now ${result.current}).`,
        });
        return;
      }
    }
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} — apply manually.`,
    });
  }

  async function applySurgeGainEffect(state, effect, targets, _ctx) {
    const amount = effect.amount && typeof effect.amount === "object" ? (await readActionNumber(state, effect.amount, "Surges")).value : asInt(effect.amount, 0);
    if (state.aborted || !amount) return;
    if (!targets.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: ${P.describeEffect(effect)} (no target).`,
      });
      return;
    }
    if (typeof state.context.applySurgeGain !== "function") {
      await reminderEffect(state, effect, targets, "Surge");
      return;
    }
    const lines = [];
    for (const target of targets) {
      if (!target?.id) continue;
      const result = await state.context.applySurgeGain({
        placementId: target.id,
        amount,
        abilityName: state.action.name || "Ability",
      });
      if (result?.applied !== undefined) {
        if (
          target.id === state.sourcePlacement?.id
          && Number.isFinite(result.current)
          && state.hero
          && typeof state.hero === "object"
        ) {
          state.hero.surges = Math.max(0, asInt(result.current, 0));
        }
        const sign = result.applied >= 0 ? "+" : "";
        lines.push(`${result.name || target.name || "Target"}: ${sign}${result.applied} surge${Math.abs(result.applied) === 1 ? "" : "s"} (now ${result.current}).`);
      } else {
        lines.push(`${target.name || "Target"}: adjust ${amount} surge${Math.abs(amount) === 1 ? "" : "s"} manually.`);
      }
    }
    if (lines.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}:\n${lines.join("\n")}`,
      });
    }
  }

  // A token's squares as the board holds them now, or null when the board can't say.
  async function readTokenFootprint(state, placementId) {
    if (!placementId || typeof state.context.getPlacementById !== "function") return null;
    const token = await state.context.getPlacementById(placementId);
    const column = Number(token?.column);
    const row = Number(token?.row);
    if (!Number.isFinite(column) || !Number.isFinite(row)) return null;
    return {
      column,
      row,
      width: Math.max(1, Number(token.width) || 1),
      height: Math.max(1, Number(token.height) || 1),
      levelId: token.levelId || "level-0",
      flightHeight: Number.isFinite(token.flightHeight) ? token.flightHeight : null,
    };
  }

  // Squares between two footprints on the same floor (1 = adjacent); Infinity on different floors.
  function planarSquaresBetween(a, b) {
    if (!a || !b) return Infinity;
    if ((a.levelId || "level-0") !== (b.levelId || "level-0")) return Infinity;
    const dx = Math.max(0, a.column - (b.column + b.width - 1), b.column - (a.column + a.width - 1));
    const dy = Math.max(0, a.row - (b.row + b.height - 1), b.row - (a.row + a.height - 1));
    return Math.max(dx, dy);
  }

  // How many more squares each point spent on a teleport buys: a number, or the user's characteristic.
  function teleportSquaresPer(state, spend) {
    if (spend?.perAttribute) return Math.max(1, asInt(resolveAttribute(state, spend.perAttribute)?.bonus, 1));
    return Math.max(1, asInt(spend?.perAmount, 1));
  }

  // The squares of the move that set this trigger off, when it was this creature's move.
  function moveSquaresOfTrigger(state, targetId) {
    const event = state.triggerPayload || null;
    const payload = event?.payload && typeof event.payload === "object" ? event.payload : event;
    const type = String(event?.type || event?.eventType || payload?.eventType || "").toLowerCase();
    if (type && type !== "move") return null;
    if (!payload || payload.placementId !== targetId || !Array.isArray(payload.squares) || payload.squares.length < 2) return null;
    return payload.squares.map((square) => ({ column: asInt(square?.column, 0), row: asInt(square?.row, 0) }));
  }

  async function applyTeleportEffect(state, effect, targets, _ctx) {
    state.lastTeleport = null;
    const effectHasExplicitTarget = effect?.target !== undefined
      && effect?.target !== null
      && effect?.target !== "";
    const actionTargetsSelf = String(state.action?.target || "").trim().toLowerCase() === "self";
    // Trigger resolution commonly makes the triggering attacker the current
    // target group. A self-targeted action must not inherit that attacker for
    // an otherwise-unscoped teleport (for example, In All This Confusion).
    const teleportTargets = !effectHasExplicitTarget && actionTargetsSelf && state.sourcePlacement?.id
      ? [state.sourcePlacement]
      : targets;
    if (!teleportTargets.length) return;
    const opposite = effect.to === "opposite";
    const allowance = opposite ? { value: 1, label: "" } : await readActionNumber(state, effect.distance, "Teleport");
    if (state.aborted) return;
    let distance = allowance.value;
    if (allowance.label) await postChat(state.context, { message: allowance.label });
    // A teleport that goes farther for a price. On a board that shows the price on the map (teleportPaysByDistance),
    // nothing is asked first: the map offers the free squares and each price as a band of its own, a landing that
    // costs something is confirmed there, and what it cost is spent after the landing (Brandon, November 25, 2026).
    // Elsewhere, and for a spend with a minimum above 1 or a declared override, it is asked before the map as before.
    const price = await readTeleportPrice(state, effect);
    if (!price && effect.spend && typeof state.context.spendHeroicResource === "function") {
      const spendResult = await state.context.spendHeroicResource({
        amount: effect.spend.amount || 1,
        maxAmount: effect.spend.maxAmount || "available",
        resource: effect.spend.resource || "",
        abilityName: state.action.name || "Ability",
        prompt: effect.spend.prompt || `Spend ${effect.spend.resource || "resource"} to teleport farther?`,
        ...(effect.spend.allowOverride ? { allowOverride: true } : {}),
      });
      const declared = spendResult?.overrideAmount ?? spendResult?.spent;
      if (declared) {
        distance += declared * teleportSquaresPer(state, effect.spend);
        await postChat(state.context, {
          message: `${state.heroName} - ${state.action.name || "Ability"}: ${spendResult.overrideAmount ? "declared " + declared + " by override" : "spent " + declared} ${spendResult.resource || effect.spend.resource || "resource"} to increase teleport to ${distance}.`,
        });
      }
    }
    if (!distance && !(price && price.maxSpend > 0)) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: teleport 0 (skipped).`,
      });
      return;
    }
    if (typeof state.context.applyTeleport !== "function") {
      await reminderEffect(state, effect, targets, "Teleport");
      return;
    }
    const lines = [];
    for (const target of teleportTargets) {
      if (state.aborted) return;
      if (!target?.id) continue;
      // The square it leaves and the square it lands in are kept for a later `near: { teleport: true }` pick
      // (Burning Ash: "teleport away from or into a space adjacent to an enemy"). Brandon, November 10, 2026: "Check
      // Sharon's teleporting causing fire damage... When she teleported away from a creature."
      const before = await readTokenFootprint(state, target.id);
      const rangeOrigin = effect.rangeOrigin ? getRangeOriginPlacement(state, effect) : null;
      // "You can teleport them at any point during the move": the squares of the move that set this off.
      const walked = effect.duringMove && !rangeOrigin ? moveSquaresOfTrigger(state, target.id) : null;
      // Whether this ability teleported it, for a later `afterTeleport` push: known from the answer, not from where it stands.
      state.teleported?.delete(target.id);
      const result = await state.context.applyTeleport({
        ...(rangeOrigin ? { rangeOrigin } : {}),
        ...(walked ? { origins: walked } : {}),
        ...(opposite ? { opposite: { id: state.sourcePlacement?.id || "" } } : {}),
        ...(effect.previewTargets ? { previewTargets: effect.previewTargets } : {}),
        placementId: target.id,
        distance,
        ...(price ? { paid: { ...price } } : {}),
        abilityName: state.action.name || "Ability",
        sourcePlacement: state.sourcePlacement || null,
      });
      if (!result || result.skipped) {
        lines.push(opposite ? `${result?.name || target.name || "Target"} is not teleported${result?.why ? ` (${result.why})` : ""}.` : `${target.name || "Target"}: teleport ${distance} skipped.`);
        continue;
      }
      (state.teleported ||= new Set()).add(target.id);
      // The landing was past the free distance and its price was agreed to on the map: it is spent now.
      const owed = price ? Math.max(0, asInt(result.paid?.spend, 0)) : 0;
      if (owed > 0) {
        const paid = await state.context.spendHeroicResource({
          amount: owed,
          exact: true,
          resource: price.resource,
          abilityName: state.action.name || "Ability",
        });
        const spent = Math.max(0, asInt(paid?.spent, 0));
        if (spent > 0) {
          price.have = Math.max(0, price.have - spent);
          price.maxSpend = Math.max(0, price.maxSpend - spent);
          (state.effectSpends ||= []).push({ resource: paid.resource || price.resource, amount: spent });
          lines.push(`Spent ${spent} ${paid.resource || price.resource} to teleport ${asInt(result.paid.squares, 0)} square${asInt(result.paid.squares, 0) === 1 ? "" : "s"} farther.`);
          if (typeof state.context.showTokenNotice === "function") {
            state.context.showTokenNotice({ placementId: target.id, text: `-${spent} ${paid.resource || price.resource}`, tone: "spend" });
          }
          if (state.committed) fireActionUsedEvent(state);
          else (state.uncommittedSpends ||= []).push({ spent, resource: paid.resource || price.resource });
        } else {
          lines.push(`${price.resource} for the longer teleport could not be taken off (${paid?.reason || "not spent"}): take ${owed} off by hand.`);
        }
      }
      if (price && asInt(result.paid?.short, 0) > 0) {
        lines.push(`The landing was ${asInt(result.paid.short, 0)} ${price.resource} past what could be spent.`);
      }
      const after = await readTokenFootprint(state, target.id);
      if (before && after && (before.column !== after.column || before.row !== after.row || before.levelId !== after.levelId || before.flightHeight !== after.flightHeight)) {
        state.lastTeleport = { id: target.id, name: result.name || target.name || "", from: before, to: after };
      }
      const left = result.leftFrom && result.leftFrom.index >= 0 && result.leftFrom.index < result.leftFrom.of ? result.leftFrom : null;
      const moved = left ? left.squares : Number.isFinite(result.movedDistance) ? result.movedDistance : distance;
      lines.push(`${result.name || target.name || "Target"} teleports ${moved} square${moved === 1 ? "" : "s"}${left ? ` from ${left.index ? `square ${left.index} of its ${left.of}-square move` : "where its move began"}; the ${left.of - left.index} square${left.of - left.index === 1 ? "" : "s"} after that were not walked` : ""}.`);
    }
    if (lines.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}:\n${lines.join("\n")}`,
      });
    }
  }

  // The price of a teleport that goes farther for a spend, when the board shows it on the map: { resource, squaresPer,
  // maxSpend, have }. Null when it is asked before the map instead (no such board, a monster, a minimum spend above 1,
  // a declared override, or the hero's resource is not the one named).
  async function readTeleportPrice(state, effect) {
    const spend = effect?.spend;
    if (!spend || spend.allowOverride) return null;
    if (state.context.teleportPaysByDistance !== true) return null;
    if (typeof state.context.peekHeroicResource !== "function" || typeof state.context.spendHeroicResource !== "function") return null;
    if (Math.max(1, asInt(spend.amount, 1)) !== 1) return null;
    const peek = await state.context.peekHeroicResource({ resource: spend.resource || "" });
    if (!peek || peek.skipped) return null;
    const capacity = Math.max(0, asInt(peek.capacity, 0));
    const asked = String(spend.maxAmount ?? "available").trim().toLowerCase();
    const cap = asked === "available" || !asInt(spend.maxAmount, 0) ? capacity : Math.min(capacity, asInt(spend.maxAmount, 0));
    return {
      resource: peek.resource || spend.resource || "resource",
      squaresPer: teleportSquaresPer(state, spend),
      maxSpend: cap,
      have: Math.max(0, asInt(peek.current, 0)),
    };
  }

  function chooseTest(state, effect, recipient) {
    const host = makeHost(effect.label, state.heroName, "choice", state.context?.automationAnchor || null);
    const stats = ["Might", "Agility", "Reason", "Intuition", "Presence"];
    const skills = (state.context.getTrainedSkills?.() || []).filter(Boolean);
    const statOptions = showNumbers => stats.map(name =>
      `<option value="${name}">${name}${showNumbers ? " " + formatModifier(resolveAttribute(state, name).bonus) : ""}</option>`).join("");
    const helping = Boolean(effect.assist);
    const same = recipient?.id === state.sourcePlacement?.id;
    host.querySelector("[data-power-roll-body]").innerHTML = `
      <form class="power-roll-runner__section power-roll-runner__test" data-test-setup>
        ${effect.text ? `<p>${escapeHtml(effect.text)}</p>` : ""}
        <label>Your characteristic
          <select name="attribute" required><option value="">Choose a characteristic</option>${statOptions(true)}</select>
        </label>
        <label>Your skill
          <select name="skill"><option value="">No skill</option>${skills.map(skill => {
            const bonus = state.context.getSkillBonus?.(skill);
            return `<option value="${escapeHtml(skill)}">${escapeHtml(skill)} ${formatModifier(asInt(bonus?.bonus ?? bonus, 0))}</option>`;
          }).join("")}</select>
        </label>
        ${helping ? `<label>Test you are helping · ${escapeHtml(recipient?.name || "recipient")}
          <select name="helped" required><option value="">Choose their characteristic</option>${statOptions(false)}</select>
        </label><p class="power-roll-runner__warning" role="status" data-test-warning></p>` : ""}
        <button class="dice-btn dice-btn-primary" type="submit">Continue to roll</button>
      </form>`;
    const form = host.querySelector("[data-test-setup]");
    const field = name => form.elements.namedItem(name)?.value || "";
    const update = () => {
      const issues = [];
      if (same) issues.push("Assistance normally goes to another creature.");
      if (!field("skill")) issues.push("Assisting normally requires a trained skill.");
      form.querySelector("[data-test-warning]").textContent = issues.join(" ");
      form.querySelector("button").textContent = issues.length ? "Override and continue" : "Continue to roll";
    };
    if (helping) {
      form.addEventListener("change", update);
      update();
    }
    return new Promise(resolve => {
      host.addEventListener("automation-cancel", () => { state.aborted = true; resolve(null); }, { once: true });
      form.addEventListener("submit", event => {
        event.preventDefault();
        const result = { attribute: field("attribute"), skill: field("skill"), assisted: field("helped") };
        closeRunner();
        resolve(result);
      }, { once: true });
    });
  }

  async function applyAbilityTestEffect(state, effect, targets, ctx) {
    const recipient = effect.assist ? targets?.[0] : null;
    if (effect.assist && !recipient?.id) { state.aborted = true; return; }
    const choice = effect.choose ? await chooseTest(state, effect, recipient) : null;
    if (state.aborted) return;
    const testAction = {
      ...state.action,
      name: choice ? `${effect.label} · ${choice.attribute}${choice.skill ? " (" + choice.skill + ")" : ""}` : effect.label || "Test",
      description: effect.text || state.action.description || "",
      range: "",
      cost: "",
    };
    const testState = {
      ...state,
      action: testAction,
      selectedTier: null,
      baseTier: null,
      edgeCount: 0,
      baneCount: 0,
      manualBonus: 0,
      rollSuggestions: [],
      roll: null,
      resultText: "",
    };
    const block = {
      type: "powerRoll",
      attribute: choice?.attribute || effect.attribute || "Strongest",
      skill: choice ? choice.skill : effect.skill || effect.label || "",
      noSkill: Boolean(choice && !choice.skill),
      bonus: asInt(effect.bonus, 0),
      rollFormula: effect.rollFormula || "2d10",
      rollEvent: "abilityTest",
      target: "self",
      tiers: {
        tier1: { effects: [] },
        tier2: { effects: [] },
        tier3: { effects: [] },
      },
    };
    await runPowerRollBlock(testState, block);
    if (testState.actionUsedFired) state.actionUsedFired = true;
    if (testState.committed) markCommitted(state);
    if (testState.aborted) { state.aborted = true; return; }
    const modifier = effect.assist?.[testState.selectedTier];
    if (!modifier || !choice?.assisted || !recipient) return;
    const label = `Help from ${state.heroName} · ${choice.assisted} test`;
    await applyConditionEffect(state, {
      kind: "condition", name: "hiddenEffect", shown: true, label,
      duration: "endOfEncounter", consume: "nextMatchingRoll",
      rider: {
        type: "rollBuff", modifier, consume: "nextMatchingRoll",
        appliesTo: { rollEvent: "abilityTest", attribute: choice.assisted, ...(choice.skill ? { exceptSkill: choice.skill } : {}) },
      },
    }, [recipient], ctx);
    const description = { doubleEdge: "a double edge", doubleBane: "a double bane", edge: "an edge", bane: "a bane" }[modifier];
    await postChat(state.context, { message: `${state.heroName} assists ${recipient.name || "the target"} with ${description} on their next ${choice.assisted} test.` });
  }

  // ---------- hiding (Draw Steel, Chapter 9: Hide and Sneak) ----------
  // Brandon, November 29, 2026: hidden is from the opposing side; whether a creature may hide is the Director's to
  // say ("can I hide here"), and the Director may ask for the Hide test; a monster the Director clicks Hide for is
  // hidden at once. Hidden comes off after the creature uses an ability, unless the ability says it does not
  // (top-level "keepsHidden": true) or hides the creature again itself (a "hide" effect with "mode": "auto").
  function conditionOnPlacement(placement, name) {
    const list = Array.isArray(placement?.conditions) ? placement.conditions : placement?.condition ? [placement.condition] : [];
    return list.find((condition) => String(condition?.name || "").trim().toLowerCase() === name) || null;
  }

  async function rollHideTest(state, effect) {
    const testState = {
      ...state,
      action: { ...state.action, name: effect.label || "Hide test", description: effect.text || "Agility test using the Hide skill: how well hidden you are.", range: "", cost: "" },
      selectedTier: null, baseTier: null, edgeCount: 0, baneCount: 0, manualBonus: 0, rollSuggestions: [], roll: null, resultText: "",
    };
    const block = {
      type: "powerRoll", attribute: effect.attribute || "Agility", skill: effect.skill || "Hide", bonus: 0,
      rollFormula: "2d10", rollEvent: "abilityTest", target: "self",
      tiers: { tier1: { effects: [] }, tier2: { effects: [] }, tier3: { effects: [] } },
    };
    await runPowerRollBlock(testState, block);
    if (testState.aborted || !testState.roll) return null;
    return getPowerRollTotal(testState, block).total;
  }

  async function applyHideEffect(state, effect, targets, _ctx) {
    const list = targets.length ? targets : (state.sourcePlacement ? [state.sourcePlacement] : []);
    const who = `${state.heroName} - ${state.action.name || "Ability"}`;
    for (const target of list) {
      if (state.aborted) return;
      if (!target?.id) continue;
      const name = target.name || target.label || state.heroName || "The creature";
      let withTest = false;
      if (effect.mode !== "auto" && typeof state.context.askTokenOwner === "function") {
        let outcome = null;
        try {
          outcome = await state.context.askTokenOwner({
            placementId: target.id, to: "director",
            question: `${name} wants to hide. Is ${name} hidden?`,
            yesLabel: "Hidden", altLabel: "Hidden, with a test", noLabel: "Not hidden",
            wayOut: "Never mind",
            title: state.action.name || "Hide", askedByName: state.heroName || "",
            sourcePlacement: state.sourcePlacement ? { id: state.sourcePlacement.id, name: state.sourcePlacement.name } : null,
          });
        } catch (error) { outcome = null; }
        if (outcome?.routed) {
          if (outcome.answer !== true) {
            await postChat(state.context, { message: `${who}: the Director says ${name} cannot hide here.` });
            continue;
          }
          withTest = outcome.choice === "alt";
        } else if (outcome?.reason === "asker") {
          await postChat(state.context, { message: `${who}: taken back before the Director answered. ${name} is not hidden.` });
          continue;
        }
        // Otherwise this is the Director's own page (the click is the ruling), or there was no way to ask.
      }
      let total = null;
      if (withTest && state.sourcePlacement?.id === target.id) {
        total = await rollHideTest(state, effect);
        if (total == null) {
          await postChat(state.context, { message: `${who}: the Hide test was not rolled. ${name} is not hidden.` });
          continue;
        }
      }
      await applyConditionEffect(state, { kind: "condition", name: "hidden", duration: effect.duration || "" }, [target], {});
      if (!state.hidThisAbility) state.hidThisAbility = new Set();
      state.hidThisAbility.add(target.id);
      // The condition says in chat that it was applied; only the test's total is added here.
      if (total != null) await postChat(state.context, { message: `${who}: ${name} is hidden (Hide test ${total}).` });
    }
  }

  // After an ability the user is no longer hidden; the edge stays until the end of the turn they stopped hiding in.
  async function endHiddenAfterAbility(state) {
    if (!state || state.armingOnly || !state.committed) return;
    if (state.automation?.keepsHidden === true) return;
    const id = state.sourcePlacement?.id || "";
    if (!id || state.hidThisAbility?.has(id)) return;
    if (typeof state.context.getPlacementById !== "function" || typeof state.context.removeCondition !== "function") return;
    const hidden = conditionOnPlacement(await state.context.getPlacementById(id), "hidden");
    if (!hidden) return;
    const result = await state.context.removeCondition({ placementId: id, condition: hidden, abilityName: state.action?.name || "Ability" });
    if (!result?.removed) return;
    const isTurnOf = boardFn(state, "isTurnOf");
    const ownTurn = isTurnOf ? Boolean(await isTurnOf(id)) : false;
    if (ownTurn) {
      await applyConditionEffect(state, {
        kind: "condition", name: "hiddenEffect", label: "Was hidden this turn", duration: "endOfTurn",
        rider: { type: "rollModifier", modifier: "edge", appliesTo: { rollEvent: "powerRoll" }, consume: "manual" },
      }, [{ id, name: state.sourcePlacement.name || state.heroName || "" }], {});
    }
    await postChat(state.context, { message: `${state.heroName} is no longer hidden (used ${state.action?.name || "an ability"})${ownTurn ? "; the edge stays until the end of this turn" : ""}.` });
  }

  // Search for Hidden Creatures: the searcher's Intuition test (Search skill) against an Agility test (Hide skill) by
  // each hidden creature of the other side within 10 squares; a higher total finds it, a tie changes nothing.
  async function applySearchHiddenEffect(state, effect) {
    const self = state.sourcePlacement;
    const who = `${state.heroName} - ${state.action.name || "Search"}`;
    if (!self?.id || typeof state.context.getActiveScenePlacements !== "function") {
      await postChat(state.context, { message: `${who}: compare an Intuition test (Search) with each hidden creature's Agility test (Hide).` });
      return;
    }
    const within = Math.max(1, asInt(effect.within, 10));
    const isHero = (id) => (typeof state.context.isHeroPlacement === "function" ? Boolean(state.context.isHeroPlacement(id)) : false);
    const mine = isHero(self.id);
    const found = [];
    for (const placement of (await state.context.getActiveScenePlacements()) || []) {
      if (!placement?.id || placement.id === self.id || !conditionOnPlacement(placement, "hidden")) continue;
      if (isHero(placement.id) === mine) continue;
      const squares = typeof state.context.getDistanceBetween === "function" ? Number(await state.context.getDistanceBetween(self.id, placement.id)) : 0;
      if (Number.isFinite(squares) && squares > within) continue;
      found.push({ id: placement.id, name: placement.name || placement.label || "a hidden creature" });
    }
    if (!found.length) {
      await postChat(state.context, { message: `${who}: nobody is hidden within ${within} squares.` });
      return;
    }
    const group = "__searchHidden";
    setTargetGroup(state, group, found);
    await runRequestedTestBlock(state, {
      type: "requestedTest", id: "search-hidden", target: group, attribute: effect.hideAttribute || "Agility", skill: effect.hideSkill || "Hide",
      rollMode: "individual", rollFormula: "2d10", label: "Hide test", prompt: `${state.heroName} is searching for hidden creatures.`,
      bonus: 0, edge: 0, bane: 0, autoRollUnowned: true,
      tiers: { tier1: { effects: [] }, tier2: { effects: [] }, tier3: { effects: [] } },
      opposed: {
        attribute: effect.attribute || "Intuition", skill: effect.skill || "Search", label: "Search test", win: [], lose: [], tie: [],
        nameFor: (outcome, opponent) => (outcome === "win" ? opponent.name : "a hidden creature"),
        onOutcome: async (outcome, opponent) => {
          if (outcome !== "win" || typeof state.context.removeCondition !== "function") return;
          const hidden = conditionOnPlacement(await state.context.getPlacementById?.(opponent.id), "hidden");
          if (hidden) await state.context.removeCondition({ placementId: opponent.id, condition: hidden, abilityName: state.action?.name || "Search" });
        },
      },
    });
  }

  async function applySwapEffect(state, effect, targets, _ctx) {
    if (!targets.length) return;
    if (typeof state.context.applySwap !== "function") {
      await reminderEffect(state, effect, targets, "Swap");
      return;
    }
    const lines = [];
    for (const target of targets) {
      if (state.aborted) return;
      if (!target?.id) continue;
      const result = await state.context.applySwap({
        targetId: target.id,
        sourcePlacement: state.sourcePlacement || null,
        abilityName: state.action.name || "Ability",
      });
      if (!result || result.skipped) {
        lines.push(`${target.name || "Target"}: swap skipped${result?.reason ? ` (${result.reason})` : ""}.`);
        if (effect.then?.length && !state.committed) state.aborted = true;
        continue;
      }
      lines.push(`${state.heroName} and ${result.name || target.name || "Target"} swap places.`);
      if (effect.then?.length) {
        markCommitted(state);
        await applyPotencyBranch(state, [target], effect.then, _ctx);
      }
    }
    if (lines.length) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}:\n${lines.join("\n")}`,
      });
    }
  }

  async function applyFreeStrikeEffect(state, effect, targets, ctx) {
    if (effect.each && !effect.asPowerRoll) {
      // Resolve one optional strike at a time. Declining one does not cancel
      // the rest and an empty group never grants a strike to the caster.
      const seen = new Set();
      for (const actor of targets) {
        if (state.aborted) return;
        if (!actor?.id || seen.has(actor.id)) continue;
        seen.add(actor.id);
        await applyFreeStrikeEffect(state, { ...effect, each: false }, [actor], ctx);
      }
      return;
    }
    if (effect.asPowerRoll) {
      await applyFreeStrikePowerRollEffect(state, effect);
      return;
    }
    if (typeof state.context.runFreeStrike !== "function") {
      await reminderEffect(state, effect, targets, "Free Strike");
      return;
    }
    // "by" = the entity *making* the free strike. By default this is whoever
    // the parent ability most recently targeted (e.g., "the target makes a
    // free strike against an ally" → the parent target is the by-entity).
    // If there's no target group yet, fall back to the caster.
    const byIds = targets.length
      ? targets.map((t) => t?.id).filter(Boolean)
      : state.sourcePlacement?.id
        ? [state.sourcePlacement.id]
        : [];
    if (!byIds.length) {
      await reminderEffect(state, effect, targets, "Free Strike");
      return;
    }
    const result = await state.context.runFreeStrike({
      byCandidateIds: byIds,
      // "ask": "target": the creature that strikes is another player's, and that player picks whom it strikes.
      ...(effect.ask === "target" ? { ask: "target" } : {}),
      againstPredicate: effect.against || "creature",
      text: effect.text || "",
      abilityName: state.action.name || "Ability",
      casterName: state.heroName,
    });
    if (result?.skipped) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: free strike skipped.`,
      });
      return;
    }
    // A rider belongs to the victim picked in the strike window, never
    // the token that earned the strike or an earlier target group.
    if (result?.againstId && effect.then?.length) {
      const victim = liveTokenFor(state, { id: result.againstId });
      if (victim?.id) await applyPotencyBranch(state, [victim], effect.then, ctx);
    }
  }

  async function applyFreeStrikePowerRollEffect(state, effect) {
    if (typeof state.context.selectTarget !== "function") {
      await reminderEffect(state, effect, [state.sourcePlacement].filter(Boolean), "Free Strike");
      return;
    }
    const groupName = `freeStrikeTarget_${Date.now().toString(36)}`;
    // What set the trigger off. The board hands a ready trigger over as { eventType, payload }; the harness and older
    // callers hand over the payload itself. (Reading only the second, the strike never aimed itself on the board.)
    const triggerEvent = (state.triggerPayload?.payload && typeof state.triggerPayload.payload === "object"
      ? state.triggerPayload.payload : state.triggerPayload) || {};
    const promptConfig = {
      mode: "token",
      predicate: effect.against || "creature",
      creature: effect.against || "creature",
      affects: effect.against || "creature",
      showPrompt: true,
      promptTitle: "Free Strike",
      promptText: effect.text || "Choose a target for your free strike.",
      count: { value: 1, mode: "exact" },
      distance: { form: "melee", value: 1 },
      pickIndex: 1,
      pickTotal: 1,
      allowDone: false,
      suggestedTargetId: triggerEvent.sourceId || state.suggestedTargetId || "",
      sourcePlacement: state.sourcePlacement || null,
    };
    // autoTarget "eventSource": whoever caused the trigger is the target, with nothing to pick ("a free strike against
    // a creature who damaged you"). When it cannot be told who that was, the target is picked as usual.
    const causeId = effect.autoTarget === "eventSource" ? String(triggerEvent.sourceId || "") : "";
    const cause = causeId && causeId !== state.sourcePlacement?.id
      ? (typeof state.context.getPlacementById === "function" ? await state.context.getPlacementById(causeId) : null) || null
      : null;
    const result = cause?.id
      ? { id: cause.id, name: cause.name || triggerEvent.sourceName || "Target", placement: cause }
      : await state.context.selectTarget(promptConfig);
    if (result?.canceled) {
      state.context.cancelTargetSelection?.();
      state.aborted = true;
      return;
    }
    if (result?.skipped || result?.done || !result?.id) {
      state.context.cancelTargetSelection?.();
      if (state.followUp) state.aborted = true;
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: free strike skipped.`,
      });
      return;
    }
    if (!state.followUp) markCommitted(state);
    setTargetGroup(state, groupName, [result]);
    const block = {
      type: "powerRoll",
      id: "free-strike-power-roll",
      attribute: ["Might", "Agility"],
      target: groupName,
      tiers: {
        tier1: { effects: [{ kind: "damage", amount: 2, attribute: ["Might", "Agility"], damageType: "" }] },
        tier2: { effects: [{ kind: "damage", amount: 5, attribute: ["Might", "Agility"], damageType: "" }] },
        tier3: { effects: [{ kind: "damage", amount: 7, attribute: ["Might", "Agility"], damageType: "" }] },
      },
    };
    const previousAction = state.action;
    state.action = {
      ...previousAction,
      name: "Free Strike",
      description: effect.text || previousAction?.description || "",
      cost: "",
      actionLabel: "Free Strike",
    };
    // A melee weapon free strike, whatever ability granted it: the user's kit and other features apply to it by its
    // own keywords (it used to roll bare: Cal's free strike from a trigger was 2 short).
    const strike = { keywords: ["Charge", "Melee", "Strike", "Weapon"], cards: [block] };
    const previousAutomation = state.automation;
    const previousKeywords = state.executionKeywords;
    const strikeScope = { ...state, automation: strike, executionKeywords: null };
    const strikeModifiers = collectMatchingModifiers(strike, state.action, state.context.features, strikeScope);
    if (strikeModifiers.length) applyModifiersInPlace(strike, strikeModifiers, strikeScope);
    state.automation = strike;
    state.executionKeywords = null;
    try {
      await runPowerRollBlock(state, block);
    } finally {
      state.automation = previousAutomation;
      state.executionKeywords = previousKeywords;
      state.action = previousAction;
    }
  }

  async function reminderEffect(state, effect, targets, label) {
    const targetLabel = targets.length
      ? targets.map((t) => t.name).filter(Boolean).join(", ") || `${targets.length} target(s)`
      : "(no target)";
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ${label} — ${P.describeEffect(effect)} → ${targetLabel}.`,
    });
  }

  async function noteEffect(state, effect, targets) {
    if (!effect.text) return;
    const turns = effect.eligibleTurns && state.context.eligibleTurns?.({
      sourceId: state.sourcePlacement?.id,
      selected: effect.eligibleTurns === "targets" ? (targets || []).map(token => token.id) : null,
    });
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ${effect.text}${turns ? "\n" + turns : ""}`,
    });
  }

  // ---------- distance helpers (Layer 2) ----------

  // Resolve a distance endpoint keyword to a placement id.
  // Keywords: "self" (caster), "source"/"eventSource" (trigger payload source),
  // "eventTarget" (trigger payload target), "target" (current target group),
  // or any other string treated as a named target group.
  function resolveDistanceEndpointId(state, which, groupName) {
    const payload = state.triggerPayload?.payload || state.triggerPayload || {};
    const key = String(which == null ? "self" : which).toLowerCase();
    if (key === "self") return state.sourcePlacement?.id || "";
    if (key === "source" || key === "eventsource") return payload.sourceId || "";
    if (key === "eventtarget") return payload.targetId || payload.placementId || "";
    const resolvedGroup = groupName || (key === "target" ? (state.currentGroup || "primary") : which);
    const targets = getTargetGroup(state, resolvedGroup);
    return (targets || []).find((t) => t && t.id)?.id || "";
  }

  // Returns the square distance between the two resolved endpoints, or null when
  // it cannot be determined (missing host callback, missing placement, etc.).
  async function measureDistanceBetween(state, spec) {
    if (typeof state.context.getDistanceBetween !== "function") return null;
    const fromId = resolveDistanceEndpointId(state, spec.from || "self", spec.fromGroup);
    const toId = resolveDistanceEndpointId(state, spec.to || "target", spec.toGroup);
    if (!fromId || !toId) return null;
    const result = await state.context.getDistanceBetween(fromId, toId);
    const squares = Number(result);
    return Number.isFinite(squares) ? squares : null;
  }

  function distanceWithinBand(squares, spec) {
    if (squares == null) return false;
    if (spec.max != null && squares > Number(spec.max)) return false;
    if (spec.min != null && squares < Number(spec.min)) return false;
    return true;
  }

  // ---------- branch block ----------

  async function evaluateBranchCondition(state, condition) {
    const c = condition && typeof condition === "object" ? condition : { kind: "prompt" };
    switch (c.kind) {
      case "heroLevel": {
        const level = Number(state.hero?.level);
        if (Number.isInteger(level) && level > 0) return level >= c.min;
        return askAutomationPrompt(state, { question: `Level is missing. Is this hero level ${c.min} or higher?` }, []);
      }
      case "strained":
        return isCasterStrained(state);
      case "winded":
        return isActorWinded(state);
      case "resource": {
        const level = typeof state.context.getResourceLevel === "function" ? await state.context.getResourceLevel() : null;
        return Number(level) >= (Number(c.min) || 0);
      }
      case "keyword":
        return P.keywordsMatch
          ? P.keywordsMatch(getAbilityKeywords(state), { all: c.all, any: c.any, none: c.none })
          : true;
      case "prompt": {
        const targets = getTargetGroup(state, c.target || state.currentGroup || "primary");
        const answer = await askAutomationPrompt(state, {
          question: c.question || "Use the first branch?",
          yesLabel: c.yesLabel || "Yes",
          noLabel: c.noLabel || "No",
        }, targets);
        if (!state.aborted) {
          await postChat(state.context, {
            message: `${state.heroName} - ${state.action.name || "Ability"}: ${formatPromptQuestion(c, targets)} ${answer ? c.yesLabel || "Yes" : c.noLabel || "No"}.`,
          });
        }
        return answer;
      }
      case "mark": {
        if (typeof state.context.checkMark !== "function") return false;
        const checkTargets = c.target ? getTargetGroup(state, c.target) : getTargetGroup(state, state.currentGroup || "primary");
        for (const target of checkTargets || []) {
          if (!target?.id) continue;
          const result = await state.context.checkMark({
            predicate: c.predicate || "targetJudgedBySelf",
            markType: c.markType || "judgment",
            sourceId: state.sourcePlacement?.id || "",
            targetId: target.id,
            triggerPayload: state.triggerPayload || null,
          });
          if (result?.matched) return true;
        }
        return false;
      }
      case "scopedFlag": {
        if (typeof state.context.checkScopedFlag !== "function") return false;
        const targets = getTargetGroup(state, c.target || state.currentGroup || "primary");
        const ids = resolveScopedFlagIds(state, c, targets);
        const result = await state.context.checkScopedFlag({
          scope: c.scope || "round",
          key: c.key || "",
          sourceId: ids.sourceId,
          targetId: ids.targetId,
        });
        const isSet = Boolean(result?.set);
        return c.mode === "set" ? isSet : !isSet;
      }
      case "distance": {
        const squares = await measureDistanceBetween(state, c);
        if (squares == null) return false;
        return distanceWithinBand(squares, c);
      }
      case "target": {
        const targets = getTargetGroup(state, c.target || state.currentGroup || "primary");
        const result = await resolveTargetTest(state, c, targets);
        if (!state.aborted && !result.nobody) await postChat(state.context, { message: targetTestChatLine(state, c, result) });
        return result.passed.length > 0;
      }
      case "roll":
        return rollTestPasses(state, c);
      case "counter": {
        if (c.who === "target") {
          const subjects = getTargetGroup(state, c.target || state.currentGroup || "primary");
          return subjects.some((subject) => counterInBand(counterValueOf(state, subject, c.name), c));
        }
        return counterInBand(counterValueOf(state, state.sourcePlacement, c.name), c);
      }
      case "zone": {
        const targets = getTargetGroup(state, c.target || state.currentGroup || "primary");
        const result = await resolveZoneCondition(state, c, targets);
        if (!state.aborted && !result.nobody) await postChat(state.context, { message: zoneChatLine(state, c, result) });
        return result.inside.length > 0;
      }
      default:
        return false;
    }
  }

  async function runBranchBlock(state, block) {
    const matched = await evaluateBranchCondition(state, block.condition);
    if (state.aborted) return;
    const branch = matched ? block.then : block.else;
    if (!Array.isArray(branch) || !branch.length) return;
    if (block.note) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: ${block.note}`,
      });
    }
    for (let index = 0; index < branch.length; index += 1) {
      if (state.aborted) break;
      await runBlockAt(state, branch, index);
    }
  }

  // ---------- choice block ----------

  function getSelectedChoice(state, block) {
    return state.choices?.[block.name || block.id || "choice"] || null;
  }

  function setSelectedChoice(state, block, option) {
    if (!state.choices) state.choices = {};
    const key = block.name || block.id || "choice";
    state.choices[key] = option?.id || "";
    if (Array.isArray(option?.keywords) && option.keywords.length) {
      state.executionKeywords = option.keywords;
    }
  }

  async function askChoice(state, block) {
    const options = Array.isArray(block.options) ? block.options : [];
    if (!options.length) return null;
    if (options.length === 1) return options[0];
    const host = makeHost("Choose", state.action.name || "Ability Automation", "choice", state.context?.automationAnchor || null);
    host.querySelector("[data-power-roll-body]").innerHTML = `
      <section class="power-roll-runner__section power-roll-runner__section--compact">
        <div class="power-roll-runner__ability">
          <h3>${escapeHtml(state.action.name || "Unnamed Ability")}</h3>
          <p>${escapeHtml(block.prompt || "Choose one option.")}</p>
        </div>
        <div class="power-roll-runner__actions">
          ${options.map((option) => `
            <button type="button" class="dice-btn dice-btn-primary" data-choice-option="${escapeHtml(option.id)}">
              ${escapeHtml(option.label || option.id)}
              ${option.description ? `<span class="muted">${escapeHtml(option.description)}</span>` : ""}
            </button>
          `).join("")}
        </div>
      </section>
    `;
    return new Promise((resolve) => {
      const finish = (option) => {
        host.removeEventListener("click", onClick);
        host.removeEventListener("automation-cancel", onCancel);
        closeRunner();
        resolve(option);
      };
      const onClick = (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const id = target?.closest("[data-choice-option]")?.getAttribute("data-choice-option");
        if (!id) return;
        finish(options.find((option) => option.id === id) || null);
      };
      const onCancel = () => {
        state.aborted = true;
        finish(null);
      };
      host.addEventListener("click", onClick);
      host.addEventListener("automation-cancel", onCancel);
    });
  }

  async function preflightChoiceBlock(state, block) {
    if (getSelectedChoice(state, block)) return;
    const track = block.fromHero === "classTrack" ? String(state.hero?.classTrack || "").trim().toLowerCase() : "";
    const known = track && block.options.find(option => String(option.id || "").toLowerCase() === track);
    const option = known || await askChoice(state, block);
    if (state.aborted || !option) return;
    setSelectedChoice(state, block, option);
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: ${known ? "from sheet" : "chose"} ${option.label || option.id}.`,
    });
  }

  async function payOptionCost(state, cost, label) {
    const payment = await state.context.payChoiceCost?.({ ...cost, abilityName: state.action.name, label });
    if (!payment?.approved) {
      if (!payment) await postChat(state.context, { message: label + " requires " + cost.amount + " " + cost.resource + ". No tracker is available." });
      state.aborted = true;
      return false;
    }
    if (!state.committed && payment.spent > 0) (state.uncommittedSpends ||= []).push(payment);
    return true;
  }

  async function runChoiceBlock(state, block) {
    let selectedId = getSelectedChoice(state, block);
    if (!selectedId) {
      await preflightChoiceBlock(state, block);
      selectedId = getSelectedChoice(state, block);
    }
    if (state.aborted || !selectedId) return;
    const option = (block.options || []).find((item) => item.id === selectedId);
    if (!option) return;
    if (option.cost && !await payOptionCost(state, option.cost, option.label)) return;
    setSelectedChoice(state, block, option);
    for (let index = 0; index < (option.cards || []).length; index += 1) {
      if (state.aborted) break;
      await runBlockAt(state, option.cards, index);
    }
  }

  function getTriggerPayloadEventType(state) {
    const payload = state.triggerPayload || null;
    if (!payload || typeof payload !== "object") return "";
    return String(payload.eventType || payload.event || payload.payload?.eventType || payload.payload?.event || "").trim();
  }

  function findReadyTriggerBlock(blocks, state) {
    const structured = (blocks || []).filter((block) => block?.type === "trigger" && block.match);
    if (!structured.length) return { block: null, index: -1 };
    const eventType = getTriggerPayloadEventType(state).toLowerCase();
    const triggerIndex = state.triggerPayload?.triggerIndex ?? state.triggerPayload?.payload?.triggerIndex;
    const exact = Number.isInteger(triggerIndex) ? structured[triggerIndex] : null;
    const matches = block => String(block?.match?.event || "").toLowerCase() === eventType;
    const block = exact && (!eventType || matches(exact)) ? exact : (eventType && structured.find(matches)) || structured[0];
    return { block, index: (blocks || []).indexOf(block) };
  }

  async function runReadyTriggerResolution(state, blocks) {
    const { block, index } = findReadyTriggerBlock(blocks, state);
    if (!block) return false;
    const radius = block.match?.filter?.withinSquares;
    if (radius && typeof radius === "object") {
      const range = await readActionNumber(state, radius, "Trigger range");
      if (state.aborted) return false;
      const event = state.triggerPayload?.payload || state.triggerPayload || {};
      const toTarget = block.match.filter.rangeToTarget || block.match.filter.rangeToMover;
      const subject = toTarget ? "Target" : "Source";
      const other = toTarget ? event.targetId || event.placementId || event.actorId : event.sourceId || event.actorId;
      const position = block.match.filter.rangeAtStart ? event.moveStart : undefined;
      const distance = await state.context.getDistanceBetween?.(state.sourcePlacement?.id, other, position);
      if (!Number.isFinite(distance) || distance > range.value) {
        if (!await askAutomationPrompt(state, { question: range.label + ". " + subject + (Number.isFinite(distance) ? " is " + distance + " squares away." : " distance is unknown.") + " Use the trigger anyway?" }, [])) {
          state.aborted = true;
          return false;
        }
      }
    }
    if (Array.isArray(block.effects) && block.effects.length) {
      await applyEffects(state, block.effects, block.effectTarget || block.resolveTarget || "eventActor", {
        sourceLabel: `${state.action.name || "Ability"} trigger`,
      });
    }
    for (let cursor = index + 1; cursor < blocks.length; cursor += 1) {
      if (state.aborted) break;
      const next = blocks[cursor];
      if (next?.type === "trigger") continue;
      await runBlockAt(state, blocks, cursor);
    }
    return true;
  }

  // ---------- main loop ----------

  async function runBlock(state, block) {
    // Apply optional whenWinded override before dispatch. Universal — works for
    // any actor that exposes HP/stamina via state.hero or state.context.
    const effective = applyWhenWindedToBlock(state, block);
    switch (effective.type) {
      case "target":
        return runTargetBlock(state, effective);
      case "powerRoll":
        return runPowerRollBlock(state, effective);
      case "requestedTest":
        return runRequestedTestBlock(state, effective);
      case "effect":
        return runEffectBlock(state, effective);
      case "trigger":
        return runTriggerBlock(state, effective);
      case "persistent":
        return runPersistentBlock(state, effective);
      case "branch":
        return runBranchBlock(state, effective);
      case "choice":
        return runChoiceBlock(state, effective);
      default:
        return null;
    }
  }

  // Single source of truth for ability keywords. Priority:
  //   1. automation.keywords (LLM-authored JSON) — most specific
  //   2. action.keywords (character sheet)
  //   3. action.tags (legacy field name)
  function getAbilityKeywords(state) {
    if (Array.isArray(state?.executionKeywords) && state.executionKeywords.length) {
      return state.executionKeywords;
    }
    const auto = state?.automation;
    if (auto && Array.isArray(auto.keywords) && auto.keywords.length) return auto.keywords;
    const action = state?.action;
    if (action && Array.isArray(action.keywords) && action.keywords.length) return action.keywords;
    if (action && Array.isArray(action.tags) && action.tags.length) return action.tags;
    return [];
  }

  async function runBlockAt(state, blocks, index) {
    const block = blocks[index];
    // Leave the trigger before its resolution cards so ready uses can find
    // them. Only the setup branch actually installs this delayed watch.
    if (block?.type === "trigger" && block.armAfter && !state.resolvingTrigger) {
      (state.pendingWatches ||= new Set()).add(block);
      return;
    }
    const current = block?.type === "target"
      ? withTargetPromptDefaults(block, inferTargetPrompt(block, blocks, index))
      : block;
    let preparesChoice = block?.type === "target" && blocks[index + 1]?.effects?.some(e =>
      (e.kind === "abilityTest" && e.choose) || (e.kind === "resourceGain" && e.split));
    // Selecting victims only sets up a pre-roll spend. A canceled roll can
    // still return the payment until the dice or another real effect commit.
    if (block?.type === "target" && blocks[index + 1]?.type === "powerRoll") {
      walkBlockEffects(blocks[index + 1], e => {
        if (e.kind === "spend" && e.timing === "preRoll") preparesChoice = true;
      });
    }
    await runBlock(state, preparesChoice ? { ...current, preparesChoice } : current);
    if (state.aborted || !block?.id || !state.pendingWatches?.size) return;
    for (const watch of state.pendingWatches) {
      if (watch.armAfter !== block.id) continue;
      state.pendingWatches.delete(watch);
      await runBlock(state, watch);
    }
  }

  function isNonFreeTriggeredAction(action) {
    const label = String(action?.actionLabel || action?.type || action?.kind || "").toLowerCase();
    return label.includes("triggered") && !label.includes("free");
  }

  function getActionKind(state) {
    // Switched on by itself at a fight's start (an aura's autoOn): no action used.
    if (state.action?._ensureAuraOn) return "free";
    // An ability another creature's ability lets it use now (grantAbility): it takes none of its own turn's actions.
    if (state.action?._granted) return "free";
    // A trigger this ability left behind when it was cast: resolving it uses no action of its own.
    if (state.embeddedTriggerResolve) return "free";
    if (state.triggerPayload && state.automation?.cards?.some(card => card.type === "trigger" && card.usesTriggeredAction === false)) return "free";
    // A maintained persistent ability used again at the start of the turn costs what its "Persistent N:" words say,
    // not its own action (November 10, 2026): The Flesh, a Crucible "(no action required)", Conflagration "you can use
    // a maneuver to use this ability again". Words that name neither leave the ability's own action.
    if (state.action?._maintainRerun) {
      const rerun = state.automation?.maintenance?.action || getPersistentRerunActionKind(state.action);
      if (rerun) return rerun;
    }
    // "No action required" (Mantle of Essence switched on or off): it uses neither the main action nor the maneuver.
    if (/no action|free maneuver|free triggered/i.test(String(state.action?.actionLabel || ""))) return "free";
    const text = String(
      state.action?.actionKind ||
        state.action?.kind ||
        state.action?.type ||
        state.context?.actionType ||
        "main"
    ).toLowerCase();
    if (text === "mains" || text.includes("main")) return "main";
    if (text === "maneuvers" || text.includes("maneuver")) return "maneuver";
    if (text.includes("trigger")) return "triggered";
    return text || "main";
  }

  // ---------- feature modifier application (pre-roll) ----------

  // Collect every modifier from every feature on the source character that
  // matches THIS ability's keywords/damage/attribute. Returns an array of
  // matching `apply` blocks (already extracted from features).
  function collectMatchingModifiers(automation, action, features, state = null) {
    if (!Array.isArray(features) || !features.length) return [];
    const keywords = state
      ? getAbilityKeywords(state)
      : Array.isArray(automation?.keywords) && automation.keywords.length
        ? automation.keywords
        : Array.isArray(action?.keywords)
          ? action.keywords
          : Array.isArray(action?.tags) ? action.tags : [];
    const matched = [];
    for (const feature of features) {
      const featureAutomation = feature?.automation;
      const featureMods = Array.isArray(featureAutomation?.modifiers) ? featureAutomation.modifiers : null;
      if (!featureMods?.length) continue;
      for (const mod of featureMods) {
        if (modifierMatches(mod, keywords, automation, action)) {
          matched.push({ apply: mod.apply || {}, reach: mod.match?.reach || "", source: feature.title || feature.name || "Feature", label: mod.label || "" });
        }
      }
    }
    return matched;
  }

  function modifierMatches(modifier, abilityKeywords, automation, action) {
    if (!modifier || !modifier.match) return false;
    const match = modifier.match;
    // Keyword filters.
    if (P.keywordsMatch) {
      const ok = P.keywordsMatch(abilityKeywords, {
        all: match.keywordsAll,
        any: match.keywordsAny,
        none: match.keywordsNone,
      });
      if (!ok) return false;
    }
    // Damage-type filter — match if ANY damage effect in the automation uses
    // this type (or no type filter set).
    if (match.damageType) {
      let foundType = false;
      walkAutomationEffects(automation, (effect) => {
        if (effect.kind === "damage" && String(effect.damageType || "").toLowerCase() === match.damageType.toLowerCase()) {
          foundType = true;
        }
      });
      if (!foundType) return false;
    }
    // Attribute filter — match against the power roll's attribute.
    if (match.attribute) {
      const prAttr = findPowerRollAttribute(automation);
      if (!prAttr) return false;
      const ok = P.normalizeAttribute
        ? P.normalizeAttribute(prAttr).toLowerCase() === P.normalizeAttribute(match.attribute).toLowerCase()
        : prAttr.toLowerCase() === match.attribute.toLowerCase();
      if (!ok) return false;
    }
    return true;
  }

  function findPowerRollAttribute(automation) {
    let found = "";
    walkAutomationBlocks(automation, (block) => {
      if (block?.type === "powerRoll" && block.attribute) return block.attribute;
      return "";
    }, (attribute) => {
      if (!found && attribute) found = attribute;
    });
    return found;
  }

  function walkAutomationBlocks(automation, visit, onReturn) {
    const blocks = automation?.cards || [];
    walkBlockList(blocks, visit, onReturn);
  }

  function walkBlockList(blocks, visit, onReturn) {
    if (!Array.isArray(blocks)) return;
    for (const block of blocks) {
      if (!block || typeof block !== "object") continue;
      const result = visit(block);
      if (result !== undefined && result !== "") onReturn?.(result);
      if (block.type === "branch") {
        walkBlockList(block.then || [], visit, onReturn);
        walkBlockList(block.else || [], visit, onReturn);
      } else if (block.type === "choice") {
        (block.options || []).forEach((option) => walkBlockList(option.cards || [], visit, onReturn));
      }
    }
  }

  function walkAutomationEffects(automation, visit) {
    walkAutomationBlocks(automation, (block) => {
      walkBlockEffects(block, visit);
    });
  }

  // "Persistent N" in an ability's own words (an Elementalist's persistent magic), 0 when it has none. Its automation
  // JSON is not read: the rules text is where the number is.
  function getPersistentValue(action) {
    const texts = [];
    const walk = (value, depth) => {
      if (value == null || depth > 4) return;
      if (typeof value === "string") texts.push(value);
      else if (Array.isArray(value)) value.forEach((item) => walk(item, depth + 1));
      else if (typeof value === "object") Object.entries(value).forEach(([key, item]) => { if (key !== "automation") walk(item, depth + 1); });
    };
    walk(action, 0);
    const match = texts.join("\n").match(/\bPersistent\s+(\d+)\b/i);
    return match ? Number(match[1]) : 0;
  }

  // What the "Persistent N: ..." entry says using it again takes: "free" (no action required), "maneuver", "main", or
  // "" when its words name none of them.
  function getPersistentRerunActionKind(action) {
    const texts = [];
    const walk = (value, depth) => {
      if (value == null || depth > 4) return;
      if (typeof value === "string") texts.push(value);
      else if (Array.isArray(value)) value.forEach((item) => walk(item, depth + 1));
      else if (typeof value === "object") Object.entries(value).forEach(([key, item]) => { if (key !== "automation") walk(item, depth + 1); });
    };
    walk(action, 0);
    const plain = texts.join("\n").replace(/<[^>]*>/g, " ");
    const entry = plain.match(/\bPersistent\s+\d+\s*:\s*([^\n]*)/i);
    if (!entry) return "";
    const words = entry[1].split(/\.(?:\s|$)/)[0];   // its first sentence: what using it again takes
    if (/no action/i.test(words)) return "free";
    if (/\bmaneuver\b/i.test(words)) return "maneuver";
    if (/\bmain action\b/i.test(words)) return "main";
    return "";
  }

  async function offerResolvedMaintenance(state) {
    const plan = state.automation?.maintenance;
    if (!plan || state.aborted || state.action?._maintainRerun || !state.context.fireTriggerEvent) return;
    const threshold = plan.breakOnTurnDamage == null ? null : await readActionNumber(state, plan.breakOnTurnDamage, "Damage threshold");
    if (state.aborted) return;
    const groups = Object.fromEntries(Object.entries(state.groups).map(([name, tokens]) => [name, tokens.map(t => t.id).filter(Boolean)]));
    state.context.fireTriggerEvent({ eventType: "maintenanceCastResolved", payload: {
      actorId: state.sourcePlacement?.id, actionId: state.action?.id || state.action?._stableActionId || "",
      actionName: state.action?.name, persistent: plan.cost, castId: state.castId, maintenance: plan,
      ...(threshold ? { damageThreshold: threshold.value, thresholdSource: threshold.label } : {}),
      targetIds: state.pickedTokenTargetIds || [], ...(plan.mode === "steps" ? { bindings: { groups, areas: state.areas } } : {}),
    } });
  }

  function fireActionUsedEvent(state, force = false) {
    if (state.actionUsedFired || (state.deferActionUsed && !force)) return;
    if (typeof state.context.fireTriggerEvent !== "function") return;
    // Reserve once before dispatch: an uncertain/partial execution is never replayed.
    state.actionUsedFired = true;
    state.context.fireTriggerEvent({
      eventType: "actionUsed",
      payload: {
        actorId: state.context.actionPayer?.id || state.sourcePlacement?.id || "",
        useId: globalThis.crypto?.randomUUID?.() || "use-" + Date.now().toString(36) + "-" + (++undoGroupCount),
        ...(state.action?.universalId ? { universalId: state.action.universalId } : {}),
        actionId: state.action?.id || "",
        actionName: state.action?.name || "Ability",
        actionKind: getActionKind(state),
        cost: state.action?.cost || state.action?.resource_cost || state.action?.resourceCost || "",
        keywords: getAbilityKeywords(state),
        persistent: state.automation?.maintenance?.cost || getPersistentValue(state.action),
        ...(state.automation?.maintenance ? { castId: state.castId, maintenance: state.automation.maintenance } : {}),
        // Used again for free because it is maintained (VTTCharacterAbilities.runFree): not asked to maintain again.
        maintainRerun: Boolean(state.action?._maintainRerun),
        // The creatures it was used on, picked one by one (a maintained persistent ability is marked on them).
        targetIds: Array.isArray(state.pickedTokenTargetIds) ? state.pickedTokenTargetIds.slice() : [],
      },
    });
  }

  // This use of the ability has finished: said once, after everything in it has happened, with the kind of action it
  // is and the characteristics its accepted rolls were made with. Rules that come "after the action is resolved" hang
  // on it (bleeding: Brandon, December 1, 2026: "whenever they do one of the thigns bleeding causes damage for, it
  // should automatically deal the damage after an ask"). Nothing is said for an ability canceled before anything
  // happened, for a trigger only being set to watch, or for a trigger an earlier use left behind (that use said it).
  // The kind is the ability's own: one another creature lets it use now is still the main action it is.
  function fireActionResolvedEvent(state) {
    if (!state || state.armingOnly || state.embeddedTriggerResolve || state.retryStrike || state.followUp) return;
    if (!state.committed && (state.aborted || !state.actionUsedFired)) return;
    if (typeof state.context.fireTriggerEvent !== "function") return;
    const actorId = state.context.actionPayer?.id || state.sourcePlacement?.id || "";
    const rolled = Array.isArray(state.rolledWith) ? state.rolledWith : [];
    const rolledBy = (id) => rolled.filter((roll) => (roll.actorId || actorId) === id).map((roll) => roll.attribute).filter(Boolean);
    const actionKind = state.action?._granted ? getActionKind({ ...state, action: { ...state.action, _granted: false } }) : getActionKind(state);
    const said = { actionId: state.action?.id || "", actionName: state.action?.name || "Ability" };
    state.context.fireTriggerEvent({ eventType: "actionResolved", payload: { actorId, ...said, actionKind, rolledWith: rolledBy(actorId) } });
    // Another creature that rolled inside this ability (it used an ability of its own): its rolls are its own.
    for (const otherId of [...new Set(rolled.map((roll) => roll.actorId).filter((id) => id && id !== actorId))]) {
      state.context.fireTriggerEvent({ eventType: "actionResolved", payload: { actorId: otherId, ...said, actionKind: "", rolledWith: rolledBy(otherId) } });
    }
  }

  async function clearUsageLimit(state) {
    if (state.keepUsageMark) return;
    const limit = state.automation?.usageLimit;
    if (!limit || !limit.key || typeof state.context.clearScopedFlag !== "function") return;
    const ids = resolveUsageLimitIds(state, limit);
    if (!ids.sourceId || !ids.targetId) return;
    await state.context.clearScopedFlag({
      scope: limit.scope || "round",
      key: limit.key,
      sourceId: ids.sourceId,
      targetId: ids.targetId,
    });
  }

  async function preflightDamageTypeChoices(state, activeBlocks = state.automation?.cards) {
    const groups = new Map();
    const collectEffects = (effects, path) => {
      if (!Array.isArray(effects)) return;
      effects.forEach((effect, index) => {
        if (!effect || typeof effect !== "object") return;
        const effectPath = `${path}.${index}`;
        collectEffect(effect, effectPath);
        for (const nested of ["then", "else", "effects", "onFail", "onResist"]) {
          if (Array.isArray(effect[nested])) collectEffects(effect[nested], `${effectPath}.${nested}`);
        }
      });
    };
    const collectEffect = (effect, path) => {
      if (effect?.kind !== "damage" || !Array.isArray(effect.damageTypeOptions)) return;
      const options = [...new Set(effect.damageTypeOptions
        .map((value) => String(value || "").trim().toLowerCase())
        .filter(Boolean))];
      if (options.length < 2) return;
      const key = `${path}|${[...options].sort().join("|")}`;
      if (!groups.has(key)) groups.set(key, { options, effects: [] });
      groups.get(key).effects.push(effect);
    };
    const collectBlocks = (blocks, path = "cards") => {
      if (!Array.isArray(blocks)) return;
      blocks.forEach((block, index) => {
        if (!block || typeof block !== "object") return;
        const blockPath = `${path}.${index}`;
        if (block.type === "powerRoll" && block.tiers) {
          // The same effect position in each outcome tier is one authored
          // effect family, so it gets one choice before the roll.
          for (const tier of P.TIER_KEYS) {
            collectEffects(block.tiers[tier]?.effects, `${blockPath}.tiers.*.effects`);
            collectEffects(block.oncePerRoll?.[tier], `${blockPath}.oncePerRoll.*`);
          }
        } else {
          collectEffects(block.effects, `${blockPath}.effects`);
        }
        if (block.type === "branch") {
          collectBlocks(block.then, `${blockPath}.then`);
          collectBlocks(block.else, `${blockPath}.else`);
        } else if (block.type === "choice") {
          const selected = getSelectedChoice(state, block);
          (block.options || []).forEach((option, optionIndex) => {
            if (selected && selected !== option.id) return;
            collectBlocks(option?.cards, `${blockPath}.options.${optionIndex}.cards`);
          });
        }
      });
    };
    collectBlocks(activeBlocks);
    for (const group of groups.values()) {
      const choice = typeof state.context.chooseDamageType === "function"
        ? await state.context.chooseDamageType({
          abilityName: state.action.name || "Ability",
          actionId: state.action?.id || "",
          options: group.options,
        })
        : null;
      const selected = String(choice?.damageType ?? choice ?? "").trim().toLowerCase();
      if (!group.options.includes(selected)) {
        state.aborted = true;
        return false;
      }
      for (const effect of group.effects) {
        effect.damageType = selected;
        // This is an execution-only normalized clone. Narrowing the options
        // prevents a second prompt when the chosen tier/effect is resolved.
        effect.damageTypeOptions = [selected];
      }
    }
    return true;
  }

  async function applyPowerRollEdgeCostDiscount(state) {
    if (state.edgeCostDiscountHandled) return;
    state.edgeCostDiscountHandled = true;
    const enabled = Boolean(state.hero?.resource?.discountOnPowerRollEdge);
    const spent = Math.max(0, asInt(state.abilityResourceSpend?.spent, 0));
    if (!enabled || !state.acceptedPowerRollWithEdge || spent < 1) return;
    const resource = state.abilityResourceSpend?.resource
      || state.hero?.resource?.title
      || "";
    if (typeof state.context.applyResourceGain !== "function") {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: edge reduces the cost by 1 ${resource || "resource"}; refund it manually.`,
      });
      return;
    }
    const result = await state.context.applyResourceGain({
      amount: 1,
      resource,
      abilityName: state.action.name || "Ability",
      reason: "powerRollEdgeCostDiscount",
    });
    if (result?.skipped) {
      await postChat(state.context, {
        message: `${state.heroName} - ${state.action.name || "Ability"}: edge cost discount could not update ${resource || "the resource"} automatically; refund 1 manually.`,
      });
      return;
    }
    await postChat(state.context, {
      message: `${state.heroName} - ${state.action.name || "Ability"}: edge reduces the cost by 1 ${result?.resource || resource || "resource"} (${result?.current ?? "refunded"}).`,
    });
  }

  function walkBlockEffects(block, visit) {
    if (!block || typeof block !== "object") return;
    if ((block.type === "powerRoll" || block.type === "requestedTest") && block.tiers) {
      for (const key of P.TIER_KEYS) {
        const effects = block.tiers[key]?.effects || [];
        walkEffectList(effects, visit);
        // The tiers used while the actor is winded.
        walkEffectList(block.whenWinded?.tiers?.[key]?.effects || [], visit);
      }
    } else if (Array.isArray(block.effects)) {
      walkEffectList(block.effects, visit);
    }
  }

  function walkEffectList(list, visit) {
    if (!Array.isArray(list)) return;
    for (const effect of list) {
      if (!effect || typeof effect !== "object") continue;
      visit(effect);
      // Recurse into wrapper effects.
      if (effect.kind === "potency" && Array.isArray(effect.onFail)) walkEffectList(effect.onFail, visit);
      if (effect.kind === "potency" && Array.isArray(effect.onResist)) walkEffectList(effect.onResist, visit);
      if (effect.kind === "spend" && Array.isArray(effect.effects)) walkEffectList(effect.effects, visit);
      if (effect.kind === "ifKeyword") {
        walkEffectList(effect.then || [], visit);
        walkEffectList(effect.else || [], visit);
      }
      if (effect.kind === "ifPrompt") {
        walkEffectList(effect.then || [], visit);
        walkEffectList(effect.else || [], visit);
      }
      if (effect.kind === "ifMark") {
        walkEffectList(effect.then || [], visit);
        walkEffectList(effect.else || [], visit);
      }
      if (effect.kind === "ifScopedFlag") {
        walkEffectList(effect.then || [], visit);
        walkEffectList(effect.else || [], visit);
      }
      if (effect.kind === "ifDistance" || effect.kind === "ifZone" || effect.kind === "ifStrained" || effect.kind === "ifTarget" || effect.kind === "ifRoll" || effect.kind === "ifCounter") {
        walkEffectList(effect.then || [], visit);
        walkEffectList(effect.else || [], visit);
      }
      if (effect.kind === "aura" && Array.isArray(effect.effects)) walkEffectList(effect.effects, visit);
      if (effect.kind === "move" && Array.isArray(effect.then)) walkEffectList(effect.then, visit);
    }
  }

  // Mutate the (pre-cloned) automation by applying each matched modifier's
  // bonus fields. Runs ONCE at the start of open() so all UI rendering and
  // damage calculations see the post-modifier values.
  function applyModifiersInPlace(automation, matchedModifiers, state) {
    if (!matchedModifiers.length) return;
    // Melee- or ranged-only modifiers: their damage bonus waits on each damage effect (reachBonuses) to be judged per
    // target when it lands; their distance bonus goes to the matching distance only.
    const reachModifiers = matchedModifiers.filter((m) => m.reach === "melee" || m.reach === "ranged");
    const totals = matchedModifiers.filter((m) => !reachModifiers.includes(m)).reduce((acc, m) => {
      const a = m.apply || {};
      acc.damageBonus += Number.parseInt(a.damageBonus, 10) || 0;
      acc.rangeBonus += Number.parseInt(a.rangeBonus, 10) || 0;
      acc.forcedMovementBonus += Number.parseInt(a.forcedMovementBonus, 10) || 0;
      if (a.damageType) acc.damageTypeOverride = String(a.damageType).trim().toLowerCase();
      return acc;
    }, { damageBonus: 0, rangeBonus: 0, forcedMovementBonus: 0, damageTypeOverride: "" });

    for (const modifier of reachModifiers) {
      const bonus = Number.parseInt(modifier.apply?.rangeBonus, 10) || 0;
      if (!bonus) continue;
      walkAutomationBlocks(automation, (block) => {
        const distance = block?.type === "target" ? block.distance : null;
        if (!distance) return;
        if (modifier.reach === "melee" && (distance.form === "melee" || distance.form === "meleeOrRanged") && Number.isFinite(distance.value)) {
          distance.value = Math.max(0, distance.value + bonus);
        }
        if (modifier.reach === "ranged" && distance.form === "ranged" && Number.isFinite(distance.value)) {
          distance.value = Math.max(0, distance.value + bonus);
        }
        if (modifier.reach === "ranged" && distance.form === "meleeOrRanged" && Number.isFinite(distance.secondary)) {
          distance.secondary = Math.max(0, distance.secondary + bonus);
        }
      });
    }
    // Add range bonus to every target block's distance.value.
    if (totals.rangeBonus) {
      walkAutomationBlocks(automation, (block) => {
        if (block?.type === "target" && block.distance && Number.isFinite(block.distance.value)) {
          block.distance.value = Math.max(0, block.distance.value + totals.rangeBonus);
        }
      });
    }

    // Add damage / forced-movement bonuses to every relevant effect. The
    // `rolled` flag tracks whether the effect lives inside a powerRoll block,
    // because a damage *bonus* only buffs ROLLED damage — flat or triggered
    // damage (reflected damage, self-backlash, amountFrom riders) is not a
    // "damage roll", so a "+N to rolled damage" augmentation must skip it.
    walkAutomationBlocks(automation, (block) => {
      const rolled = block?.type === "powerRoll";
      walkBlockEffects(block, (effect) => {
        if (effect.kind === "damage") {
          // `raw` damage opts out of feature modifiers entirely (no damage
          // bonus, no damage-type override).
          if (effect.raw) return;
          if (totals.damageBonus && rolled) {
            effect.amount = (Number.parseInt(effect.amount, 10) || 0) + totals.damageBonus;
          }
          if (rolled) {
            for (const modifier of reachModifiers) {
              const amount = Number.parseInt(modifier.apply?.damageBonus, 10) || 0;
              if (amount) (effect.reachBonuses ||= []).push({ reach: modifier.reach, amount, source: modifier.source });
            }
          }
          if (totals.damageTypeOverride) {
            effect.damageType = totals.damageTypeOverride;
          }
        } else if (effect.kind === "forcedMovement") {
          if (totals.forcedMovementBonus && Number.isFinite(effect.distance)) {
            effect.distance = Math.max(0, effect.distance + totals.forcedMovementBonus);
          }
        }
      });
    });

    // A kit's weapon damage is a number for each tier: it goes on the first damage of that tier of each power roll
    // (`raw` damage is left alone: a kit's own signature ability already includes it).
    const tiered = matchedModifiers.filter((m) => Array.isArray(m.apply?.damageBonusByTier) && m.apply.damageBonusByTier.some((n) => Number.parseInt(n, 10)));
    if (tiered.length) {
      walkAutomationBlocks(automation, (block) => {
        if (block?.type !== "powerRoll" || !block.tiers) return;
        ["tier1", "tier2", "tier3"].forEach((key, index) => {
          const first = (Array.isArray(block.tiers[key]?.effects) ? block.tiers[key].effects : []).find((effect) => effect?.kind === "damage" && !effect.raw);
          if (!first) return;
          for (const modifier of tiered) {
            const amount = Number.parseInt(modifier.apply.damageBonusByTier[index], 10) || 0;
            if (!amount) continue;
            if (modifier.reach === "melee" || modifier.reach === "ranged") (first.reachBonuses ||= []).push({ reach: modifier.reach, amount, source: modifier.source });
            else first.amount = (Number.parseInt(first.amount, 10) || 0) + amount;
          }
        });
      });
    }

    // Stash a summary on state for the inspector / chat to reference.
    state.appliedModifiers = matchedModifiers;
  }

  // Turn undo (Brandon, October 2026): everything one ability use changes is one Ctrl+Z. The board's commands carry
  // this group (services/undo-client.js); an ability run inside another (useAbility) belongs to the outer one.
  // A page hook may ask first whether to start the creature's turn (vttBeforeAbilityRun).
  let undoGroupCount = 0;
  async function open(options) {
    try {
      if (typeof globalThis.vttBeforeAbilityRun === "function") await globalThis.vttBeforeAbilityRun(options || {});
    } catch (error) {
      console.warn("[AbilityAutomationRunner] before-run hook failed", error);
    }
    if (globalThis.vttUndoGroup?.id) return openRun(options);
    // Not from Math.random: that would use up a die meant for the roll.
    undoGroupCount += 1;
    // A triggered action goes with the action it answers when that one is undone (services/undo-client.js): the
    // ready trigger carries that action's group. An unidentified trigger stays independent.
    const trigger = options?.triggerPayload && typeof options.triggerPayload === "object" ? options.triggerPayload : null;
    const cause = String(trigger?.undoGroup || trigger?.payload?.undoGroup || "");
    const id = trigger?.reactionGroup || (globalThis.crypto?.randomUUID ? `ug-${globalThis.crypto.randomUUID()}` : `ug-${Date.now().toString(36)}-${undoGroupCount.toString(36)}`);
    const kind = String(options?.actionType || options?.action?.actionType || options?.action?.kind || options?.action?.type || "").toLowerCase();
    const triggered = Boolean(trigger || options?.manualTriggerResolution || kind.includes("trigger"));
    globalThis.vttUndoGroup = { id, label: options?.action?.name || "", ...(cause ? { cause } : {}), ...(triggered ? { triggered: true } : {}) };
    try {
      return await openRun(options);
    } finally {
      if (globalThis.vttUndoGroup?.id === id) globalThis.vttUndoGroup = null;
    }
  }

  // Only a recorded, recognized recipe. No target picker, sheet search, or
  // fallback to an unrelated strike. The original resource price is a filter,
  // never a second payment. Keep the copyist's own stats, kit and action.
  async function prepareRecordedStrike(state, spec) {
    const clock = boardFn(state, "combatClock");
    const when = clock?.();
    const follow = state.triggerPayload?.copyCatalogId || "";
    let records;
    try { records = await boardFn(state, "getRecordedStrikes")?.({ follow }); }
    catch { records = null; }
    const choices = (Array.isArray(records) ? records : []).filter(entry =>
      entry?.name && Number.isInteger(entry.cost) && entry.cost >= 0 && entry.cost <= spec.maxCost
      && Array.isArray(entry.automation?.keywords) && entry.automation.keywords.some(word => String(word).toLowerCase() === "strike")
      && entry.automation.cards?.length && !entry.automation.cards.some(card => card.effects?.some(e => e.kind === "copyStrike"))
      && (!follow || (entry.catalogId === follow && entry.automation.cards[0].type === "trigger")));
    if (!choices.length) {
      await postChat(state.context, { message: state.action.name + (records ? " has no eligible recorded strikes this round." : " could not read this round’s strikes.") + " No action or resource spent. Resolve missed or custom strikes by hand." });
      return false;
    }
    const choice = follow ? { entry: choices[0] } : await askChoice(state, {
      prompt: "Choose a strike you saw this round. Roll with " + spec.attribute + " and deal " + spec.damageType + " damage.",
      options: [...choices.map((entry, i) => ({ id: "strike-" + i, label: entry.name, description: entry.actor + " · Cost " + entry.cost, entry })),
        { id: "cancel", label: "Cancel" }],
    });
    if (!choice?.entry) return false;
    if (when) {
      const now = clock();
      if (!now?.active || now.round !== when.round || now.encounterId !== when.encounterId) {
        await postChat(state.context, { message: "The round has changed. Choose a strike again." });
        return false;
      }
    }
    const copy = schema.normalizeAutomation(JSON.parse(JSON.stringify(choice.entry.automation)));
    if (!follow && copy.cards[0]?.type === "trigger") {
      // The strike already happened. A copied triggered action runs now
      // instead of registering a new standing reaction. Ask for the creature
      // referenced by the original event when the effect needs one.
      const watch = copy.cards.shift();
      if (watch.effects?.length) copy.cards.unshift({ type: "effect", target: watch.effectTarget || "eventActor", effects: watch.effects });
      const names = new Set();
      const inspect = node => {
        if (!node || typeof node !== "object") return;
        for (const name of [].concat(node.target || [])) if (/^(?:event|trigger)(?:Target|Source|Actor)$/.test(name)) names.add(name);
        Object.values(node).forEach(inspect);
      };
      inspect(copy.cards);
      for (const name of names) copy.cards.unshift({ type: "target", mode: "token", predicate: "creature", name,
        count: { mode: "exact", value: 1 }, promptTitle: choice.entry.name, promptText: "Pick the original " + name.replace(/^(event|trigger)/, "").toLowerCase() + " for the copied effect." });
    }
    const adapt = value => {
      if (!value || typeof value !== "object") return;
      if (value.type === "powerRoll") { value.attribute = spec.attribute; delete value.flatBonus; }
      if (value.kind === "damage") { value.damageType = spec.damageType; delete value.damageTypeOptions; }
      if (value.type === "choice") value.options = value.options.filter(o => String(o.cost?.resource || "").toLowerCase() !== "malice");
      if (value.type === "target" && value.extraCost) {
        value.count = { mode: "upTo", value: value.extraCost.after };
        value.promptText = "Choose up to " + value.extraCost.after + " targets. No Malice may be spent.";
        delete value.extraCost;
      }
      Object.values(value).forEach(adapt);
    };
    adapt(copy.cards);
    state.copyStrike = spec;
    if (copy.cards.some(card => card.type === "trigger")) state.copyCatalogId = choice.entry.catalogId;
    state.action.name += " · " + choice.entry.name;
    state.automation.cards = copy.cards;
    state.automation.keywords = copy.keywords;
    return true;
  }

  async function openRun(options, followUp = null) {
    const automation = schema.normalizeAutomation(options?.automation);
    // On the board this check comes before the server claim. A direct
    // invocation must also decide before payment, use tracking or cleanup.
    const needsDamage = automation.cards.some(card => card.match?.event === "damage")
      && automation.cards.some(card => card.effects?.some(e => ["halveTriggeringDamage", "reduceTriggeringDamage"].includes(e.kind)));
    if ((automation.confirmTrigger || needsDamage) && (options?.triggerPayload || options?.manualTriggerResolution)) {
      const notice = automation.confirmTrigger;
      const hit = options.triggerPayload?.payload || options.triggerPayload;
      if (!hit || (automation.cards.some(card => card.match?.event === "damage")
          && (!(Number(hit.amount) > 0) || !(hit.placementId || hit.targetId)))) {
        await postChat(options, { message: (options.action?.name || "Reaction") + " needs the original event. Select a pending trigger or resolve it by hand." });
        return;
      }
      if (notice && options.triggerPayload?.confirmedQuestion !== notice.question &&
          !await askAutomationPrompt({ action: options.action || {}, context: options }, notice)) return;
    }
    // Feature modifiers are applied after leading choices so execution-scoped
    // keywords (for melee/ranged mode, etc.) can control modifier matching.
    const features = Array.isArray(options?.features) ? options.features : [];
    // "Your level" is read like a characteristic ("attribute": "level"): the hero's from the sheet, a monster's
    // from its stat block. Every effect that adds a characteristic can add it.
    if (options && typeof options === "object") {
      const characteristic = typeof options.getAttributeBonus === "function" ? options.getAttributeBonus : null;
      const levelOf = () => asInt(options.hero?.level ?? options.sourcePlacement?.monster?.level ?? options.sourceToken?.monster?.level, 0);
      options = { ...options, getAttributeBonus: (name) => (String(name || "").trim().toLowerCase() === "level" ? levelOf() : characteristic ? characteristic(name) : 0) };
    }
    const state = {
      // (A name typed with a space after it showed in chat as "Heal : ...".)
      action: options?.action ? { ...options.action, ...(typeof options.action.name === "string" ? { name: options.action.name.trim() } : {}) } : {},
      followUp,
      castId: automation.maintenance ? options?.maintenanceCastId || globalThis.crypto?.randomUUID?.() || ("cast-" + Date.now().toString(36) + "-" + (++undoGroupCount)) : null,
      automation,
      context: options || {},
      hero: options?.hero || {},
      heroName: options?.hero?.name || options?.heroName || "Hero",
      sourcePlacement: options?.sourcePlacement || options?.sourceToken || null,
      sourceTraits: options?.sourceTraits || {},
      // Pre-suggested target id from a triggered action (e.g. the mover
      // that triggered an opp-attack). Threaded into every target picker
      // config so the board can paint a continuous red pulse on it.
      suggestedTargetId: options?.suggestedTargetId || "",
      // Creatures a maintained persistent ability used again goes to (their marking); see pickTargetBlock.
      presetTargetIds: Array.isArray(options?.presetTargetIds) ? options.presetTargetIds.filter(Boolean).map(String) : [],
      // Captured firing-event payload from a triggered action. Set when the
      // panel resolves a ready trigger; consumed by `halveTriggeringDamage`
      // and similar trigger-context-aware effects. Null for non-triggered
      // ability runs.
      triggerPayload: options?.triggerPayload || null,
      groups: {},
      currentGroup: null,
      choices: {},
      executionKeywords: null,
      shiftPools: {},
      // Area templates placed by area-target blocks. Keyed by the target
      // block's `name`. Persistent zone registration looks here to find the
      // cells the zone should occupy.
      areas: {},
      currentArea: null,
      selectedTier: null,
      baseTier: null,
      edgeCount: 0,
      baneCount: 0,
      manualBonus: 0,
      roll: null,
      resultText: "",
      aborted: false,
      appliedModifiers: [],
      abilityResourceSpend: null,
      triggeredActionSpend: null,
      acceptedPowerRollWithEdge: false,
      edgeCostDiscountHandled: false,
    };

    try {
      const copy = automation.cards.length === 1 && automation.cards[0].effects?.length === 1
        && automation.cards[0].effects[0].kind === "copyStrike" ? automation.cards[0].effects[0] : null;
      if (copy && !await prepareRecordedStrike(state, copy)) { state.aborted = true; return; }
      let blocks = automation.cards || [];
      if (state.action?._maintainRerun && automation.maintenance) {
        const { mode, steps } = automation.maintenance;
        if (mode === "extend") return;
        if (mode === "steps") {
          blocks = [...blocks.filter(card => steps?.includes(card.id)), ...(automation.maintenance.cards || [])];
          const bindings = options.maintenanceBindings || {};
          for (const [name, ids] of Object.entries(bindings.groups || {})) {
            setTargetGroup(state, name, ids.map(id => state.context.getPlacementById?.(id)).filter(Boolean));
          }
          state.areas = { ...(bindings.areas || {}) };
        }
      }
      if (!blocks.length) {
        await postChat(state.context, {
          message: `${state.action.name || "Ability"} has no automation configured.`,
        });
        return;
      }

      const structuredTriggerBlocks = blocks.filter((block) => block?.type === "trigger" && block.match);
      const isResolvingReadyTrigger = Boolean(state.triggerPayload);
      const isManualTriggerResolution = Boolean(options?.manualTriggerResolution);
      const actionType = String(state.context?.actionType || state.action?.actionType || state.action?.kind || state.action?.type || "").toLowerCase();
      const triggerOnlyAction = actionType.includes("trigger") || isNonFreeTriggeredAction(state.action);
      const isArmingOnly = triggerOnlyAction && structuredTriggerBlocks.length > 0 && !isResolvingReadyTrigger && !isManualTriggerResolution;
      state.armingOnly = isArmingOnly;
      state.resolvingTrigger = isResolvingReadyTrigger || isManualTriggerResolution;
      // A trigger a main action or a maneuver left behind ("the next time the target moves...") is being resolved:
      // the ability was paid for and its action used when it was cast, so neither is asked for again (Brandon,
      // November 30, 2026: the recipe writers found it charged twice).
      const embeddedResolve = isResolvingReadyTrigger && !triggerOnlyAction && structuredTriggerBlocks.length > 0;
      state.embeddedTriggerResolve = embeddedResolve;
      const defersActionUsed = blocks.some((block) => block?.type === "requestedTest");
      state.deferActionUsed = defersActionUsed;

      if (!isArmingOnly) {
        for (const block of blocks) {
          if (block?.type !== "choice") break;
          await preflightChoiceBlock(state, block);
          if (state.aborted) return;
        }
        if (!await preflightDamageTypeChoices(state, blocks)) {
          closeRunner();
          return;
        }
      }

      const matchedModifiers = collectMatchingModifiers(automation, options?.action, features, state);
      // Said in chat only when it changed something: a kit that matches an ability's keywords but has nothing to add
      // to it (Knockback has no damage) used to be announced as applied.
      const beforeModifiers = matchedModifiers.length ? JSON.stringify(automation.cards) : "";
      if (matchedModifiers.length) applyModifiersInPlace(automation, matchedModifiers, state);
      if (matchedModifiers.length && JSON.stringify(automation.cards) !== beforeModifiers) {
        await postChat(state.context, {
          message: `${state.heroName} - ${state.action.name || "Ability"}: applied ${matchedModifiers.length} feature modifier${matchedModifiers.length === 1 ? "" : "s"} (${matchedModifiers.map((m) => m.source).join(", ")}).`,
        });
      }

      if (!isArmingOnly) {
        const usageLimit = await checkUsageLimit(state);
        if (!usageLimit.allowed) {
          await postChat(state.context, {
            message: `${state.heroName} - ${state.action.name || "Ability"}: ${usageLimit.message}`,
          });
          await refundRefusedAbility(state);
          closeRunner();
          return;
        }
        const startTurnPreflight = await preflightStartTurnEffects(state, blocks);
        if (!startTurnPreflight) {
          closeRunner();
          return;
        }
      }

      if (!isArmingOnly && !embeddedResolve && blocks.some(b => b.effects?.some(e => e.kind === "moveThenStrike"))) {
        const pending = await state.context.checkScopedFlag?.(strikeFlag(state));
        if (pending?.set) {
          const choice = await askChoice(state, { prompt: "You already moved this turn. Finish the strike?", options: [
            { id: "retry", label: "Finish the strike", description: "No new movement or action cost" },
            { id: "again", label: "Start a new " + state.action.name, description: "Use another action" },
          ] });
          if (!choice) return;
          state.retryStrike = choice.id === "retry";
          if (state.retryStrike) state.actionUsedFired = true;
        }
      }
      if (!isArmingOnly && !embeddedResolve && !state.retryStrike) {
        const actor = liveTokenFor(state, state.context.actionPayer || state.sourcePlacement);
        const kind = getActionKind(state);
        const used = kind === "main" ? actor?.mainActionUsedThisTurn : kind === "maneuver" && actor?.maneuverUsedThisTurn;
        // Asked on the creature's own turn only (Brandon, November 23, 2026): off its turn (an ability an ally grants,
        // a second use the Director allows) it goes through without a question. A page that cannot tell whose turn
        // it is asks, as before.
        const isTurnOf = typeof state.context.isTurnOf === "function" ? state.context.isTurnOf
          : (typeof window !== "undefined" && typeof window.VTTBoardCallbacks?.isTurnOf === "function" ? window.VTTBoardCallbacks.isTurnOf : null);
        const ownTurn = !isTurnOf || isTurnOf(actor?.id || state.sourcePlacement?.id) !== false;
        let extra = null;
        if (used && ownTurn) {
          const take = boardFn(state, "takeExtraAction");
          try { extra = take ? await take({ placementId: actor?.id || state.sourcePlacement?.id || "", kind }) : null; } catch (error) { extra = null; }
          if (extra?.taken) {
            state.reservedExtra = { placementId:actor?.id || state.sourcePlacement?.id || "", kind, amount:1 };
            await postChat(state.context, { message: `${state.heroName} - ${state.action.name || "Ability"}: uses an extra ${kind === "main" ? "main action" : kind} (${extra.left} left).` });
          }
        }
        if (used && ownTurn && !extra?.taken && !await askAutomationPrompt(state, { question: "You already used your " + kind + " action this turn. Use this ability anyway?", yesLabel: "Use anyway", noLabel: "Cancel" }, [])) return;
      }
      if (!isArmingOnly && !embeddedResolve && !state.retryStrike && typeof state.context.spendResource === "function") {
        const spendResult = await state.context.spendResource(state.action, { abilityCost: true });
        if (spendResult?.canceled) {
          closeRunner();
          return;
        }
        state.abilityResourceSpend = spendResult || null;
      }

      if (isArmingOnly) {
        for (const block of structuredTriggerBlocks) {
          if (state.aborted) break;
          await runBlock(state, block);
        }
        return;
      }

      if (isResolvingReadyTrigger || isManualTriggerResolution) {
        const stopped = boardFn(state, "triggeredActionsStopped");
        let why = "";
        try { why = stopped ? String(await stopped(state.sourcePlacement?.id || "") || "") : ""; } catch (error) { why = ""; }
        if (why && !await askAutomationPrompt(state, { question: `${state.heroName} can't use triggered actions (${why}). Use this ability anyway?`, yesLabel: "Use anyway", noLabel: "Cancel" }, [])) {
          await refundRefusedAbility(state);
          return;
        }
      }
      if ((isResolvingReadyTrigger || isManualTriggerResolution) && getActionKind(state) !== "free" && isNonFreeTriggeredAction(state.action) && typeof state.context.consumeTriggeredAction === "function") {
        const consumeResult = await state.context.consumeTriggeredAction({
          placementId: state.sourcePlacement?.id || "",
          abilityName: state.action.name || "Ability",
        });
        let override = false;
        if (consumeResult?.blocked && consumeResult.reason === "already-used") {
          override = await askAutomationPrompt(state, { question: "Your triggered action has already been used this round. Use this ability anyway?", yesLabel: "Use anyway", noLabel: "Cancel" }, []);
        }
        if (consumeResult?.blocked && !override) {
          await postChat(state.context, {
            message: `${state.heroName} - ${state.action.name || "Ability"}: ${consumeResult.reason === "already-used" ? "triggered action already used this round" : "could not resolve the acting token"}.`,
          });
          await refundRefusedAbility(state);
          return;
        }
        state.triggeredActionSpend = override ? null : consumeResult || { consumed: true };
      }
      if (!state.retryStrike) await markUsageLimit(state);
      if ((isResolvingReadyTrigger || isManualTriggerResolution) && structuredTriggerBlocks.length) {
        await runReadyTriggerResolution(state, blocks);
        if (!state.aborted) { fireActionUsedEvent(state, defersActionUsed); await offerResolvedMaintenance(state); }
        else if (state.committed) fireActionUsedEvent(state, defersActionUsed);
        else await refundCanceledAbility(state);
        return;
      }
      for (let index = 0; index < blocks.length; index += 1) {
        const block = blocks[index];
        if (state.aborted) break;
        if (isResolvingReadyTrigger && block?.type === "trigger") continue;
        await runBlockAt(state, blocks, index);
      }
      // Manual/narrative effects still represent a successfully used ability.
      // Earlier concrete attempts reserve this once; canceled selection does not.
      if (followUp && !state.aborted) followUp.completed = true;
      if (!state.aborted) { fireActionUsedEvent(state, defersActionUsed); await offerResolvedMaintenance(state); }
      if (state.aborted) {
        if (state.committed) fireActionUsedEvent(state, defersActionUsed);
        await postChat(state.context, {
          message: `${state.heroName} - ${state.action.name || "Ability"} automation canceled.`,
        });
        await refundCanceledAbility(state);
      }
      if (state.context.actionPayer) return { skipped: state.aborted && !state.committed };
    } catch (error) {
      closeRunner();
      console.error("[AbilityAutomationRunner] error", error);
      if (!state.committed) await refundCanceledAbility(state);
      await postChat(state.context, {
        message: `${state.action.name || "Ability"} automation stopped: ${error?.message || "unknown error"}.`,
      });
    } finally {
      if (state.reservedExtra && !state.committed && !state.actionUsedFired) {
        try { await boardFn(state, "grantExtraAction")?.(state.reservedExtra); }
        catch (error) { console.warn("[AbilityAutomationRunner] extra action could not be returned", error); }
      }
      if (state.context.resourceReservation?.maliceSpent > 0 && !state.committed && !state.actionUsedFired && !state.canceledRefunded && !state.armingOnly) {
        await refundRefusedAbility(state);
      }
      try {
        if (followUp && state.committed) followUp.completed = true;
        await applyPowerRollEdgeCostDiscount(state);
      } catch (discountError) {
        console.warn("[AbilityAutomationRunner] edge cost discount failed", discountError);
      }
      try {
        await endHiddenAfterAbility(state);
      } catch (hiddenError) {
        console.warn("[AbilityAutomationRunner] hidden could not be ended", hiddenError);
      }
      try {
        fireActionResolvedEvent(state);
      } catch (resolvedError) {
        console.warn("[AbilityAutomationRunner] actionResolved could not be said", resolvedError);
      }
      try {
        // Waited for: it must be sent while this ability's undo group is still open (see the board's note).
        await recordAbilityUse(state);
      } catch (recordError) {
        console.warn("[AbilityAutomationRunner] the ability's record could not be written", recordError);
      }
    }
  }

  // What this ability did, handed to the board when it has finished, which keeps it on the user's token for every page
  // (ability-log.js). Only an ability that went off: not one that was canceled before anything happened, nor a
  // trigger being set to watch.
  async function recordAbilityUse(state) {
    if (!state || state.armingOnly || !state.committed) return;
    if (typeof state.context.recordAbilityUse !== "function") return;
    const sourceId = state.sourcePlacement?.id || "";
    if (!sourceId) return;
    const targets = [];
    for (const group of Object.values(state.groups || {})) {
      for (const target of Array.isArray(group) ? group : []) if (target?.id && target.id !== sourceId) targets.push(target.id);
    }
    const roll = state.lastPowerRoll && Number.isFinite(Number(state.lastPowerRoll.total))
      ? { total: state.lastPowerRoll.total, tier: state.lastPowerRoll.tier || state.selectedTier || "" }
      : null;
    const cost = state.abilityResourceSpend?.spent > 0 ? [{ resource: state.abilityResourceSpend.resource || "", amount: state.abilityResourceSpend.spent }] : [];
    await state.context.recordAbilityUse({
      id: globalThis.vttUndoGroup?.id || "",
      sourceId,
      name: state.action?.name || "Ability",
      actionId: state.action?.id || "",
      kind: getActionKind(state),
      cost: state.action?.cost ?? state.action?.resource_cost ?? "",
      ...(state.action?._fromCatalog && !state.copyStrike && !state.aborted && !state.embeddedTriggerResolve ? { catalogId: state.action.catalogId } : {}),
      ...(state.copyCatalogId && !state.aborted && !state.embeddedTriggerResolve ? { copyCatalogId: state.copyCatalogId } : {}),
      ...(state.aborted || state.embeddedTriggerResolve ? { excludeFromReplay: true } : {}),
      keywords: getAbilityKeywords(state),
      targets,
      roll,
      damage: asInt(state.damageDealt, 0),
      damageTo: state.damageTo || {},
      moved: state.forcedMoved || {},
      spent: [...cost, ...(state.effectSpends || [])],
      reaction: state.resolvingTrigger === true,
    });
  }

  global.AbilityAutomationRunner = {
    open,
    close: closeRunner,
    cancelRequestedTestRoll() {
      const host = document.getElementById(RUNNER_ID);
      host?.dispatchEvent(new CustomEvent("automation-cancel"));
      closeRunner();
    },
    async rollRequestedTest(options = {}) {
      const profile = options.profile && typeof options.profile === "object" ? options.profile : {};
      const stats = profile.stats && typeof profile.stats === "object" ? profile.stats : {};
      const attribute = String(options.attribute || "Might");
      const target = options.target || { id: options.targetId || "", name: options.targetName || "Creature" };
      const state = {
        action: { name: options.label || `${attribute} test`, skill: "" },
        automation: {},
        context: {
          ...(options.context || {}),
          getAttributeBonus: (name) => asInt(stats[String(name || "").trim().toLowerCase()], 0),
          // A test that names a skill (a Hide test against a search): the roller's own, read from their sheet.
          getSkillBonus: () => (options.skill ? { skill: options.skill, bonus: asInt(options.skillBonus, 0) } : 0),
          getStrongestAttribute: () => ({ attribute, bonus: asInt(stats[attribute.toLowerCase()], 0) }),
        },
        hero: { name: profile.name || options.targetName || "Creature", stats, surges: 0 },
        heroName: profile.name || options.targetName || "Creature",
        sourcePlacement: target,
        sourceTraits: {},
        groups: { self: [target] },
        currentGroup: "self",
        choices: {}, executionKeywords: null, shiftPools: {}, areas: {}, currentArea: null,
        selectedTier: null, baseTier: null, edgeCount: 0, baneCount: 0, manualBonus: 0,
        roll: null, resultText: "", aborted: false, appliedModifiers: [], abilityResourceSpend: null,
        acceptedPowerRollWithEdge: false, edgeCostDiscountHandled: true,
      };
      const block = {
        type: "powerRoll",
        target: "self",
        attribute,
        skill: options.skill || "",
        flatBonus: asInt(options.flatBonus, asInt(stats[attribute.toLowerCase()], 0)),
        bonus: asInt(options.bonus, 0),
        edge: asInt(options.edge, 0),
        bane: asInt(options.bane, 0),
        rollFormula: options.rollFormula || "2d10",
        rollEvent: "abilityTest",
        resistanceTest: options.resistanceTest !== false,
        label: options.prompt || options.label || `${attribute} test`,
        tiers: { tier1: { effects: [] }, tier2: { effects: [] }, tier3: { effects: [] } },
      };
      await runPowerRollBlock(state, block);
      if (state.aborted || !state.selectedTier || !state.roll) return { canceled: true };
      const total = getPowerRollTotal(state, block);
      return {
        canceled: false,
        tier: state.selectedTier,
        total: total.total,
        dice: state.roll.rolls,
        rollFormula: state.roll.notation,
        attribute,
        attributeBonus: total.attributeBonus,
        bonus: total.bonus + total.manualBonus,
        edge: total.edgeState.edge,
        bane: total.edgeState.bane,
      };
    },
    async applyRequestedTestContinuation(record, context = {}) {
      const continuation = record?.continuation || {};
      const state = {
        action: continuation.action || { name: record?.abilityName || "Ability" },
        automation: {},
        context,
        hero: continuation.hero || {},
        heroName: continuation.heroName || "",
        sourcePlacement: continuation.sourcePlacement || null,
        triggerPayload: continuation.triggerPayload || null,
        sourceTraits: continuation.sourceTraits || {},
        groups: {}, currentGroup: continuation.targetGroup || "primary", choices: {}, executionKeywords: null,
        shiftPools: {}, areas: continuation.areas || {}, currentArea: continuation.currentArea || null, aborted: false,
      };
      await applyRequestedTestTier(state, { tiers: continuation.tiers || {} }, {
        ...(record?.result || {}), requestId: record?.id, targetIds: record?.targetIds || [],
      });
      return { applied: true };
    },
    __testing: {
      rollFormulaKeeping,
      withMinimumTier,
      suggestedExtraDie,
      refreshPowerRollSuggestions,
      setRollSuggestionActive,
      watchPowerRollSuggestions,
      getActiveEdgeControl,
      getEdgeState,
      getManualEdgeBaneCounts,
      getTotalEdgeBaneCounts,
      refreshPowerRollSurges,
      renderPowerRollSurgeControls,
      setManualEdgeBaneSelection,
    },
  };
})(window);
