<?php
declare(strict_types=1);

function renderVttSceneBoard(bool $isGm = false): string
{
    ob_start();
    ?>
    <section class="vtt-board" data-module="vtt-board" aria-label="Virtual tabletop board">
        <header class="vtt-board__header">
            <div class="vtt-board__scene-meta" data-viewer-role="<?= $isGm ? 'gm' : 'player' ?>">
                <h1 id="active-scene-name" class="vtt-board__title">No Active Scene</h1>
                <p
                    class="vtt-board__level-indicator"
                    data-map-level-indicator
                    hidden
                    aria-hidden="true"
                    aria-live="polite"
                >
                    <span class="vtt-board__level-indicator-label">Viewing:</span>
                    <span class="vtt-board__level-indicator-value" data-map-level-indicator-value>&mdash;</span>
                </p>
                <div
                    class="vtt-board__level-nav"
                    data-map-level-nav
                    hidden
                    aria-hidden="true"
                    role="group"
                    aria-label="<?= $isGm ? 'GM viewing height' : 'Viewing height' ?>"
                >
                    <button
                        class="vtt-board__level-button"
                        type="button"
                        data-action="view-map-level-down"
                        aria-label="Lower viewing height"
                        title="Lower viewing height"
                    >
                        <span aria-hidden="true">&#9660;</span>
                    </button>
                    <span class="vtt-board__level-name" data-map-level-nav-name>Height 0</span>
                    <button
                        class="vtt-board__level-button"
                        type="button"
                        data-action="view-map-level-up"
                        aria-label="Raise viewing height"
                        title="Raise viewing height"
                    >
                        <span aria-hidden="true">&#9650;</span>
                    </button>
                    <?php if ($isGm): ?>
                    <button
                        class="vtt-board__level-activate"
                        type="button"
                        data-action="activate-map-level"
                        aria-label="Show players this floor"
                        title="Show this floor to players without moving their tokens"
                    >Show players</button>
                    <?php endif; ?>
                </div>
                <?php if (!$isGm): ?>
                <select aria-label="Floor following" data-floor-follow-mode title="For this scene: Browse keeps your floor when your token moves. The GM can still show everyone a floor.">
                    <option value="follow">Follow token</option>
                    <option value="browse">Browse floors</option>
                </select>
                <button type="button" class="vtt-board__level-return" data-action="return-token-floor"
                    title="Center your view on your linked token and its floor. This does not move the token." aria-label="Center on my token">My token</button>
                <?php else: ?>
                <button type="button" class="vtt-board__level-return" data-action="return-token-floor"
                    title="Center your view on the selected token. This does not move the token." aria-label="Center on the selected token">Find token</button>
                <?php endif; ?>
                <div class="vtt-party-tokens" data-party-tokens role="group" aria-label="Party Hero Tokens" hidden>
                    <span class="vtt-party-tokens__label">Hero Tokens</span>
                    <button type="button" aria-label="Hero Token 1" disabled></button>
                    <button type="button" aria-label="Hero Token 2" disabled></button>
                    <span role="status" hidden></span>
                </div>
                <div class="vtt-board__round-tracker" data-round-tracker hidden>
                    <span class="vtt-board__round-label">Round</span>
                    <span class="vtt-board__round-value" data-round-value>1</span>
                </div>
                <p
                    class="vtt-board__turn-indicator"
                    data-turn-indicator
                    hidden
                    aria-live="polite"
                >Waiting for turn</p>
                <p
                    id="active-scene-status"
                    class="vtt-board__status visually-hidden"
                    aria-live="polite"
                >
                    Select or create a scene to begin.
                </p>
            </div>
            <div class="vtt-board__tracker" data-combat-tracker data-combat-active="false">
                <div class="vtt-combat-tracker" role="group" aria-label="Scene combat tracker">
                    <div class="vtt-combat-tracker__segment">
                        <p id="vtt-combat-tracker-waiting-label" class="vtt-combat-tracker__heading">
                            Waiting for turn
                        </p>
                        <div
                            class="vtt-combat-tracker__section vtt-combat-tracker__section--waiting"
                            data-combat-tracker-waiting
                            role="list"
                            aria-labelledby="vtt-combat-tracker-waiting-label"
                            data-empty="true"
                            data-empty-label="No combatants waiting"
                        ></div>
                    </div>
                    <div class="vtt-combat-tracker__divider" data-combat-tracker-current role="list" aria-label="Current turn" aria-live="polite" aria-atomic="true"></div>
                    <div class="vtt-combat-tracker__segment">
                        <p id="vtt-combat-tracker-completed-label" class="vtt-combat-tracker__heading">
                            Turn completed
                        </p>
                        <div
                            class="vtt-combat-tracker__section vtt-combat-tracker__section--completed"
                            data-combat-tracker-completed
                            role="list"
                            aria-labelledby="vtt-combat-tracker-completed-label"
                            data-empty="true"
                            data-empty-label="No turns completed"
                        ></div>
                    </div>
                </div>
            </div>
            <div class="vtt-board__actions">
                <div class="vtt-board__quick-launch">
                    <button
                        class="btn"
                        type="button"
                        id="vtt-dice-roller-btn"
                        aria-haspopup="dialog"
                        title="Open the dice roller"
                    >
                        Dice Roller
                    </button>
                    <button
                        class="btn"
                        type="button"
                        id="vtt-damage-heal-btn"
                        data-action="damage-heal"
                        title="Adjust token hit points"
                    >
                        Damage/Heal
                    </button>
                    <?php if ($isGm): ?>
                    <button
                        class="btn"
                        type="button"
                        id="vtt-ask-test-btn"
                        data-ask-test-open
                        data-ask-test-from="map"
                        aria-haspopup="dialog"
                        title="Ask heroes for a test"
                    >
                        Test
                    </button>
                    <?php endif; ?>
                </div>
                <?php if ($isGm): ?>
                <div class="vtt-board__coming-soon">
                    <button class="btn" type="button" data-action="start-combat">Start Combat</button>
                    <button class="btn btn--warning" type="button" data-action="end-round" hidden title="End the current round early">End Round</button>
                </div>
                <?php endif; ?>
                <div class="vtt-board__controls">
                    <button class="btn" type="button" data-action="measure-distance" aria-pressed="false">Measure</button>
                    <button
                        class="btn"
                        type="button"
                        data-action="open-templates"
                        aria-haspopup="true"
                        aria-expanded="false"
                    >
                        Templates
                    </button>
                    <button class="btn" type="button" data-action="toggle-draw" aria-pressed="false">Draw</button>
                    <button class="btn" type="button" data-action="undo-token-move" title="Undo your selected token or group's last movement (Ctrl+Z)">Undo move</button>
                </div>
            </div>
        </header>
        <div class="vtt-board__canvas-wrapper">
            <button type="button" class="vtt-connection-warning" data-connection-status aria-live="polite" hidden>Connecting</button>
            <details class="vtt-save-warning" data-save-feedback data-has-failure="false" hidden>
                <summary aria-live="polite">Save issue</summary>
                <div data-save-feedback-list></div>
                <button type="button" class="btn" data-dismiss-save-issues>Dismiss</button>
            </details>
            <?php if ($isGm): ?>
                <details class="vtt-save-warning vtt-stamina-review" data-stamina-review hidden>
                    <summary></summary>
                    <div data-stamina-differences></div>
                    <p role="status"></p>
                    <button type="button" class="btn" data-dismiss-stamina-review>Dismiss</button>
                </details>
            <?php endif; ?>
            <div id="vtt-board-canvas" class="vtt-board__canvas" tabindex="0" role="application">
                <div id="vtt-map-surface" class="vtt-board__map-surface" aria-live="polite">
                    <div id="vtt-map-transform" class="vtt-board__map-transform" hidden>
                        <div id="vtt-map-backdrop" class="vtt-board__map-backdrop">
                            <img id="vtt-map-image" class="vtt-board__map-image" alt="Scene map" hidden />
                        </div>
                        <div
                            id="vtt-token-layer"
                            class="vtt-board__tokens"
                            aria-live="off"
                            hidden
                        ></div>
                    </div>
                </div>
                <p class="vtt-board__empty"><?= $isGm
                    ? 'Drag a scene map here or create a scene from the settings panel.'
                    : 'Waiting for the Director to share a map.' ?></p>
            </div>
            <div
                class="vtt-board__condition-banner-region"
                data-condition-banner-region
                aria-live="polite"
            ></div>
            <div
                class="vtt-board__turn-timer"
                data-turn-timer
                hidden
            >
                <div class="vtt-board__turn-timer-image" data-turn-timer-image></div>
                <span
                    class="vtt-board__turn-timer-display"
                    data-turn-timer-display
                    role="timer"
                    aria-live="polite"
                >1:00</span>
            </div>
            <div id="vtt-distance-ruler" class="vtt-board__ruler" hidden>
                <span class="vtt-board__ruler-value">0 squares</span>
            </div>
            <div id="vtt-drawing-settings" class="vtt-drawing-settings" hidden>
                <div class="vtt-drawing-settings__row vtt-drawing-settings__mode-row">
                    <button
                        type="button"
                        class="btn vtt-drawing-settings__mode-btn is-active"
                        data-action="draw-mode-draw"
                        title="Draw"
                    >Draw</button>
                    <button
                        type="button"
                        class="btn vtt-drawing-settings__mode-btn"
                        data-action="draw-mode-erase"
                        title="Eraser"
                    >Eraser</button>
                </div>
                <div class="vtt-drawing-settings__row" data-draw-color-row>
                    <label class="vtt-drawing-settings__label" for="vtt-draw-color">Color</label>
                    <input
                        type="color"
                        id="vtt-draw-color"
                        class="vtt-drawing-settings__color"
                        value="#ff0000"
                    />
                </div>
                <div class="vtt-drawing-settings__row">
                    <label class="vtt-drawing-settings__label" for="vtt-draw-stroke">Size</label>
                    <input
                        type="range"
                        id="vtt-draw-stroke"
                        class="vtt-drawing-settings__stroke"
                        min="1"
                        max="20"
                        value="3"
                    />
                    <span id="vtt-draw-stroke-value" class="vtt-drawing-settings__stroke-value">3</span>
                </div>
                <button type="button" class="btn vtt-drawing-settings__clear" data-action="clear-drawings">
                    Clear All
                </button>
            </div>
            <div class="vtt-board__malice" data-malice hidden>
                <button
                    class="vtt-malice"
                    type="button"
                    data-malice-button
                    aria-label="Adjust Malice"
                >
                    <span class="vtt-malice__pips" data-malice-pips></span>
                </button>
            </div>
            <div class="vtt-malice-panel" data-malice-panel hidden aria-hidden="true">
                <div class="vtt-malice-panel__backdrop" data-malice-panel-backdrop></div>
                <div class="vtt-malice-panel__content" role="dialog" aria-modal="true" aria-label="Adjust Malice">
                    <div class="vtt-malice-panel__header">
                        <h2 class="vtt-malice-panel__title">Malice</h2>
                        <button class="btn" type="button" data-malice-close>Done</button>
                    </div>
                    <div class="vtt-malice-panel__pips" data-malice-panel-pips></div>
                    <div class="vtt-malice-panel__controls">
                        <button class="btn vtt-malice-panel__add" type="button" data-malice-add>
                            + Add
                        </button>
                        <div class="vtt-malice-panel__counts">
                            <span data-malice-remove-count>0</span> off
                            <span class="vtt-malice-panel__divider">•</span>
                            <span data-malice-add-count>0</span> to add
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </section>
    <?php
    return trim((string) ob_get_clean());
}
