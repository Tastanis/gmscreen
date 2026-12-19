<?php
declare(strict_types=1);

function renderVttTokenLibrary(bool $isGm = false): string
{
    ob_start();
    ?>
    <section class="vtt-token-library" data-module="vtt-token-library">
        <header class="vtt-token-library__header">
            <h2 class="vtt-token-library__title">Token Library</h2>
            <div class="vtt-token-library__actions">
                <label class="visually-hidden" for="token-search">Search tokens</label>
                <input id="token-search" type="search" placeholder="Search tokens" />
                <label class="visually-hidden" for="token-library-filter">Token collection</label>
                <select id="token-library-filter" title="Favorites and recent tokens are remembered for this user in this browser.">
                    <option value="all">All tokens</option>
                    <option value="favorites">Favorites</option>
                    <option value="recent">Recently added to board</option>
                </select>
            </div>
        </header>
        <div class="vtt-token-library__content">
            <div role="status" data-token-library-warning hidden>
                <span>Token library unavailable.</span>
                <button type="button" class="btn" data-retry-tokens>Retry</button>
            </div>
            <?php if ($isGm): ?>
                <button class="btn" type="button" data-action="import-monster">Import Monster</button>
                <p class="token-maker__feedback" data-token-feedback hidden></p>
                <details class="vtt-prep-disclosure" data-token-creation>
                    <summary class="btn">Create a token</summary>
                <section class="token-maker" data-module="vtt-token-maker" aria-label="Token image builder">
                    <div class="token-maker__preview" data-token-preview>
                        <span class="token-maker__preview-hint" data-token-placeholder>Drop an image or browse to begin.</span>
                        <img
                            class="token-maker__preview-image"
                            data-token-image
                            alt=""
                            hidden
                        />
                    </div>
                    <div class="token-maker__controls">
                        <div class="token-maker__dropzone" data-token-dropzone>
                            <p class="token-maker__dropzone-title">Drag &amp; Drop</p>
                            <p class="token-maker__dropzone-hint">PNG or JPG up to 10MB</p>
                        </div>
                        <input
                            id="token-image-input"
                            class="visually-hidden"
                            type="file"
                            accept="image/*"
                            data-token-input
                        />
                        <button class="btn" type="button" data-action="browse-token-image">Browse Images</button>
                        <p class="token-maker__controls-hint">
                            Scroll to zoom. Right-click and drag inside the circle to reposition.
                        </p>
                        <div class="token-maker__field">
                            <label for="token-name-input">Token Name</label>
                            <input
                                id="token-name-input"
                                type="text"
                                name="token-name"
                                placeholder="Name this token"
                                autocomplete="off"
                                data-token-name-input
                            />
                        </div>
                        <div class="token-maker__field token-maker__field--inline">
                            <div class="token-maker__field-group">
                                <label for="token-folder-select">Folder</label>
                                <select id="token-folder-select" name="token-folder" data-token-folder-select>
                                    <option value="">Unsorted</option>
                                </select>
                                <p class="token-maker__hint">Keep tokens organized by adventure or encounter.</p>
                            </div>
                            <button class="btn" type="button" data-action="create-token-folder">New Folder</button>
                        </div>
                        <div class="token-maker__field">
                            <label class="token-maker__checkbox" for="token-team-toggle">
                                <input
                                    id="token-team-toggle"
                                    type="checkbox"
                                    name="token-team"
                                    data-token-team-toggle
                                />
                                Make Ally
                            </label>
                            <p class="token-maker__hint">Tokens dropped on the board use this team automatically.</p>
                        </div>
                        <div class="token-maker__actions">
                            <button class="btn btn--primary" type="button" data-action="create-token">Create Token</button>
                        </div>
                    </div>
                </section>
                </details>
            <?php else: ?>
                <p class="token-library-hint">Drag a token onto the map. Your available player tokens are shown below.</p>
            <?php endif; ?>
            <ul id="token-template-list" class="token-template-list" aria-live="polite">
                <li class="token-template-list__empty">No tokens saved yet.</li>
            </ul>
        </div>
    </section>
    <?php
    return trim((string) ob_get_clean());
}
