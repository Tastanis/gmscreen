// Character Sheet Inventory Tab
// Renders items as compact icons that expand in place into detail cards.
// Cards are read-only until the sheet's Edit Mode toggle is enabled.
(function () {
  "use strict";

  var HANDLER_URL = "inventory_handler.php";
  var SYNC_INTERVAL_MS = 4000;
  var SAVE_DEBOUNCE_MS = 800;
  // The players who are on (window.dndPlayers, includes/players.php); an off player's tab is kept, not shown.
  var CHARACTER_TABS = Array.isArray(window.dndPlayers)
    ? window.dndPlayers.filter(function (p) { return p && p.active; }).map(function (p) { return p.id; })
    : ["cal", "sharon", "indigo", "zepha"];

  var ciData = {};
  var ciFolder = "";
  var ciOpen = {};
  var ciExpandedTables = {};
  var ciCostFields = {};
  var ciContentRevision = null;
  var ciEditGeneration = 0;
  var ciFailedFields = {};
  var ciFieldSaveGenerations = {};
  var ciFieldSavesInFlight = {};
  var ciQueuedFieldSaves = {};
  var ciLoaded = false;
  var ciSaveTimeouts = {};
  var ciPendingSaves = 0;
  var ciUploadItemId = "";
  var ciSyncTimer = null;

  var pane = null;
  var activeCharacter = "";
  var currentUser = "";
  var isGM = false;

  function escapeHtml(text) {
    if (typeof text !== "string") return "";
    return text.replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[m];
    });
  }

  function isEditMode() {
    return document.body.classList.contains("edit-mode");
  }

  function canEditFolder(folder) {
    if (isGM) return true;
    if (folder === currentUser) return true;
    if (folder === "shared") return true;
    return false;
  }

  function folderLabel(folder) {
    if (folder === "gm") return "GM";
    if (folder === "shared") return "Shared";
    var player = Array.isArray(window.dndPlayers) && window.dndPlayers.find(function (p) { return p && p.id === folder; });
    if (player && player.name) return player.name;
    if (/^player[ _-]*\d+$/i.test(folder)) return "Hero";
    return folder.charAt(0).toUpperCase() + folder.slice(1);
  }

  function getFolders() {
    var folders = [];
    if (CHARACTER_TABS.indexOf(activeCharacter) !== -1) {
      folders.push(activeCharacter);
    } else if (isGM) {
      folders = folders.concat(CHARACTER_TABS);
    }
    folders.push("shared");
    folders.push("gm");
    return folders;
  }

  function getItems(folder) {
    if (!ciData[folder] || !Array.isArray(ciData[folder].items)) return [];
    return ciData[folder].items;
  }

  function findItem(folder, itemId) {
    var items = getItems(folder);
    for (var i = 0; i < items.length; i++) {
      if (items[i] && items[i].id === itemId) return items[i];
    }
    return null;
  }

  function createSectionId() {
    return "effect_" + Date.now() + "_" + Math.random().toString(36).substr(2, 8);
  }

  function normalizeSections(item) {
    if (!item) return [];
    var raw = Array.isArray(item.effectSections) ? item.effectSections : [];
    var sections = [];
    raw.forEach(function (section) {
      if (!section || typeof section !== "object") return;
      sections.push({
        id: String(section.id || createSectionId()),
        title: String(section.title || ""),
        cost: String(section.cost || ""),
        text: String(section.text || ""),
        ...(Object.prototype.hasOwnProperty.call(section, "hasCharges") ? { hasCharges: !!section.hasCharges, charges: normalizeChargeCount(section.charges) } : {}),
        ...(Object.prototype.hasOwnProperty.call(section, "table") ? { table: section.table } : {})
      });
    });
    if (!sections.length && item.effect) {
      sections.push({ id: createSectionId(), title: "Effect", cost: "", text: String(item.effect) });
    }
    item.effectSections = sections;
    return sections;
  }

  function meaningfulSections(item) {
    return normalizeSections(item).filter(function (section) {
      return section.title.trim() || section.cost.trim() || section.text.trim() || section.table || section.hasCharges;
    });
  }

  function normalizeChargeCount(value) {
    var number = parseInt(value, 10);
    if (!Number.isFinite(number) || number < 0) return 0;
    return Math.min(number, 999);
  }

  function fieldSaveValue(item, field) {
    if (field === "effectSections") return JSON.stringify(item.effectSections || []);
    if (field === "hasCharges") return item.hasCharges ? "true" : "false";
    if (field === "charges") return String(normalizeChargeCount(item.charges));
    return String(item[field] || "");
  }

  // ---------------------------------------------------------------------
  // Server communication
  // ---------------------------------------------------------------------

  function inventoryRequest(options) {
    var controller = new AbortController();
    var timer;
    var deadline = new Promise(function (resolve, reject) {
      timer = setTimeout(function () {
        reject(new Error("Inventory request timed out; its result is unconfirmed."));
        controller.abort();
      }, 15000);
    });
    return Promise.race([deadline, Promise.resolve().then(function () {
      return fetch(HANDLER_URL, Object.assign({}, options, {signal:controller.signal}));
    }).then(function (response) { return response.json(); })]).finally(function () {
      clearTimeout(timer);
    });
  }

  function post(body, onDone) {
    if (body.get("action") !== "load") ciEditGeneration++;
    ciPendingSaves++;
    inventoryRequest({
      method: "POST",
      headers: body instanceof FormData ? {} : { "Content-Type": "application/x-www-form-urlencoded" },
      credentials: "same-origin",
      body: body instanceof FormData ? body : body.toString()
    })
      .then(function (result) {
        ciPendingSaves--;
        if (!result.success) {
          showStatus("Error: " + (result.error || "Unknown error"), "error");
        }
        if (onDone) onDone(result);
      })
      .catch(function (error) {
        ciPendingSaves--;
        console.error("Inventory request failed", error);
        showStatus(error.message || "Network error", "error");
        if (onDone) onDone({ success: false, error: error.message || "network" });
      });
  }

  function loadData(options) {
    options = options || {};
    var requestedAtGeneration = ciEditGeneration;
    var params = new URLSearchParams();
    params.append("action", "load");

    post(params, function (result) {
      if (!result.success || !result.data) return;
      if (requestedAtGeneration !== ciEditGeneration || hasUnsavedEdits()) return;
      if (options.onlyIfModified && result.content_revision && ciContentRevision === result.content_revision) {
        return;
      }
      ciContentRevision = result.content_revision || null;
      ciData = result.data;
      ciLoaded = true;
      render();
    });
  }

  function queueFieldSave(folder, itemId, field, value) {
    ciEditGeneration++;
    var key = folder + ":" + itemId + ":" + field;
    if (ciSaveTimeouts[key]) clearTimeout(ciSaveTimeouts[key]);
    ciSaveTimeouts[key] = setTimeout(function () {
      delete ciSaveTimeouts[key];
      saveFieldNow(folder, itemId, field, value());
    }, SAVE_DEBOUNCE_MS);
  }

  function saveFieldNow(folder, itemId, field, value) {
    ciEditGeneration++;
    var key = folder + ":" + itemId + ":" + field;
    var generation = (ciFieldSaveGenerations[key] || 0) + 1;
    ciFieldSaveGenerations[key] = generation;
    ciQueuedFieldSaves[key] = { folder: folder, itemId: itemId, field: field, value: value, generation: generation };
    sendQueuedFieldSave(key);
  }

  function fieldSaveGroup(save) {
    var field = save.field;
    if (field === "charges" || field === "hasCharges") field = "charges";
    if (field === "effect" || field === "effectSections") field = "effectSections";
    return save.folder + ":" + save.itemId + ":" + field;
  }

  function sendQueuedFieldSave(key) {
    if (!ciQueuedFieldSaves[key]) return;
    var save = ciQueuedFieldSaves[key];
    var group = fieldSaveGroup(save);
    if (ciFieldSavesInFlight[group]) return;
    delete ciQueuedFieldSaves[key];
    ciFieldSavesInFlight[group] = true;
    var params = new URLSearchParams();
    params.append("action", "update_item_field");
    params.append("tab", save.folder);
    params.append("item_id", save.itemId);
    params.append("field", save.field);
    params.append("value", save.value);
    var item = findItem(save.folder, save.itemId);
    var revision = item && item._fieldRevisions && item._fieldRevisions[save.field];
    if (revision) params.append("expected_revision", revision);
    post(params, function (result) {
      delete ciFieldSavesInFlight[group];
      if (!result.success) {
        // An uncertain response must not release another automatic write.
        if (ciSaveTimeouts[key]) clearTimeout(ciSaveTimeouts[key]);
        delete ciSaveTimeouts[key];
        delete ciQueuedFieldSaves[key];
        ["charges", "hasCharges", "effect", "effectSections", save.field].forEach(function (field) {
          if (fieldSaveGroup({folder:save.folder,itemId:save.itemId,field:field}) !== group) return;
          var relatedKey = save.folder + ":" + save.itemId + ":" + field;
          if (ciSaveTimeouts[relatedKey]) clearTimeout(ciSaveTimeouts[relatedKey]);
          delete ciSaveTimeouts[relatedKey];
        });
        Object.keys(ciQueuedFieldSaves).forEach(function (pendingKey) {
          if (fieldSaveGroup(ciQueuedFieldSaves[pendingKey]) === group) delete ciQueuedFieldSaves[pendingKey];
        });
        ciFailedFields[key] = true;
        return;
      }
      var currentItem = findItem(save.folder, save.itemId);
      if (currentItem && result.field_revisions) {
        currentItem._fieldRevisions = Object.assign({}, currentItem._fieldRevisions || {}, result.field_revisions);
      }
      if (ciFieldSaveGenerations[key] === save.generation) delete ciFailedFields[key];
      Object.keys(ciQueuedFieldSaves).forEach(sendQueuedFieldSave);
    });
  }

  function flushPendingSaves() {
    Object.keys(ciSaveTimeouts).forEach(function (key) {
      clearTimeout(ciSaveTimeouts[key]);
      delete ciSaveTimeouts[key];
      var parts = key.split(":");
      var folder = parts[0];
      var itemId = parts[1];
      var field = parts.slice(2).join(":");
      var item = findItem(folder, itemId);
      if (!item) return;
      saveFieldNow(folder, itemId, field, fieldSaveValue(item, field));
    });
  }

  function hasUnsavedEdits() {
    return Object.keys(ciSaveTimeouts).length > 0 || ciPendingSaves > 0 || Object.keys(ciFailedFields).length > 0 || Object.keys(ciQueuedFieldSaves).length > 0;
  }

  async function finishItemEdits(folder, itemId) {
    var prefix = folder + ":" + itemId + ":";
    var belongs = function (key) { return key.indexOf(prefix) === 0; };
    Object.keys(ciSaveTimeouts).filter(belongs).forEach(function (key) {
      clearTimeout(ciSaveTimeouts[key]);
      delete ciSaveTimeouts[key];
      var item = findItem(folder, itemId);
      if (item) {
        var field = key.slice(prefix.length);
        saveFieldNow(folder, itemId, field, fieldSaveValue(item, field));
      }
    });
    var deadline = Date.now() + 15000;
    while ([ciSaveTimeouts, ciFieldSavesInFlight, ciQueuedFieldSaves].some(function (entries) {
      return Object.keys(entries).some(belongs);
    })) {
      if (Date.now() >= deadline) {
        showStatus("This item's edits are still saving. Try again when they finish.", "error");
        return false;
      }
      await new Promise(function (resolve) { setTimeout(resolve, 40); });
    }
    if (Object.keys(ciFailedFields).some(belongs)) {
      showStatus("This item has unsaved edits. Keep a copy before reloading.", "error");
      return false;
    }
    return Boolean(findItem(folder, itemId));
  }

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------

  function render() {
    if (!pane || !ciLoaded) return;

    var folders = getFolders();
    if (folders.indexOf(ciFolder) === -1) {
      ciFolder = folders[0];
    }

    var editMode = isEditMode();
    var canEdit = canEditFolder(ciFolder);
    var items = getItems(ciFolder);

    var folderButtons = folders
      .map(function (folder) {
        return (
          '<button type="button" class="ci-folder' +
          (folder === ciFolder ? " ci-folder--active" : "") +
          '" data-ci-action="folder" data-folder="' + escapeHtml(folder) + '">' +
          escapeHtml(folderLabel(folder)) +
          "</button>"
        );
      })
      .join("");

    var hiddenCount = isGM
      ? items.filter(function (item) { return item && item.visible === false; }).length
      : 0;
    var countText = items.length + " item" + (items.length !== 1 ? "s" : "");
    if (hiddenCount > 0) {
      countText += " (" + hiddenCount + " hidden)";
    }

    var toolButtons = "";
    if (editMode && canEdit) {
      toolButtons += '<button type="button" class="ci-btn ci-btn--add" data-ci-action="add">+ Add Item</button>';
      toolButtons += '<button type="button" class="ci-btn" data-ci-action="import-item">Import JSON</button>';
    }

    var grid = items.map(function (item) { return renderItem(item, editMode, canEdit); }).join("");
    if (!items.length) {
      grid = '<div class="ci-empty">No items in ' + escapeHtml(folderLabel(ciFolder)) + " yet.</div>";
    }

    pane.innerHTML =
      '<div class="ci">' +
      '<div class="ci__bar">' +
      '<div class="ci__folders">' + folderButtons + "</div>" +
      '<div class="ci__tools">' + toolButtons + '<span class="ci__count">' + escapeHtml(countText) + "</span></div>" +
      "</div>" +
      '<div class="ci__grid">' + grid + "</div>" +
      '<input type="file" class="ci__file" accept="image/*" hidden />' +
      "</div>";
  }

  function renderItem(item, editMode, canEdit) {
    if (!item || !item.id) return "";
    if (ciOpen[item.id]) {
      return renderCard(item, editMode, canEdit);
    }
    return renderTile(item);
  }

  function renderTile(item) {
    var hidden = isGM && item.visible === false;
    var icon = item.image
      ? '<img class="ci-tile__img" src="' + escapeHtml(item.image) + '" alt="" loading="lazy" />'
      : '<span class="ci-tile__placeholder">' + escapeHtml((item.name || "?").trim().charAt(0).toUpperCase() || "?") + "</span>";

    return (
      '<button type="button" class="ci-tile' + (hidden ? " ci-tile--hidden" : "") +
      '" data-ci-action="open" data-item-id="' + escapeHtml(item.id) + '" title="' + escapeHtml(item.name || "Unnamed Item") + '">' +
      '<span class="ci-tile__icon">' + icon + "</span>" +
      '<span class="ci-tile__name">' + escapeHtml(item.name || "Unnamed Item") + "</span>" +
      (item.hasCharges ? '<span class="ci-tile__charges">' + normalizeChargeCount(item.charges) + "</span>" : "") +
      (hidden ? '<span class="ci-tile__badge">Hidden</span>' : "") +
      "</button>"
    );
  }

  function renderCard(item, editMode, canEdit) {
    var editable = editMode && canEdit;
    var sections = editable ? normalizeSections(item) : meaningfulSections(item);
    if (editable && !sections.length) {
      sections.push({ id: createSectionId(), title: "", cost: "", text: "" });
      item.effectSections = sections;
    }
    var wide = sections.length >= 3;
    var hidden = isGM && item.visible === false;

    var classes = "ci-card";
    if (wide) classes += " ci-card--wide";
    if (hidden) classes += " ci-card--hidden";
    if (editable) classes += " ci-card--editing";

    var html = '<div class="' + classes + '" data-item-id="' + escapeHtml(item.id) + '">';

    // Header — clicking it collapses the card (except on the name input).
    html +=
      '<div class="ci-card__header" data-ci-action="close" data-item-id="' + escapeHtml(item.id) + '" title="Click to collapse">' +
      (item.image ? '<img class="ci-card__thumb" src="' + escapeHtml(item.image) + '" alt="" draggable="true" />' : "") +
      '<div class="ci-card__title">' +
      (editable
        ? '<input type="text" class="ci-input ci-card__name-input" data-ci-field="name" value="' + escapeHtml(item.name || "") + '" placeholder="Item name" />'
        : '<span class="ci-card__name">' + escapeHtml(item.name || "Unnamed Item") + "</span>") +
      (hidden ? '<span class="ci-card__badge">Hidden</span>' : "") +
      "</div>" +
      '<span class="ci-card__collapse" aria-hidden="true">&#9650;</span>' +
      "</div>";

    html += '<div class="ci-card__body">';

    // Keywords
    if (editable) {
      html +=
        '<div class="ci-field"><label>Keywords</label>' +
        '<input type="text" class="ci-input" data-ci-field="keywords" value="' + escapeHtml(item.keywords || "") + '" placeholder="fire, sword, magical" /></div>';
    } else if ((item.keywords || "").trim()) {
      var chips = item.keywords
        .split(",")
        .map(function (keyword) { return keyword.trim(); })
        .filter(Boolean)
        .map(function (keyword) { return '<span class="ci-chip">' + escapeHtml(keyword) + "</span>"; })
        .join("");
      html += '<div class="ci-card__keywords">' + chips + "</div>";
    }

    if (editable) {
      var checked = item.hasCharges ? " checked" : "";
      html +=
        '<div class="ci-field ci-field--inline ci-field--charges-toggle">' +
        '<label class="ci-check"><input type="checkbox" data-ci-field="hasCharges"' + checked + ' /> <span>Charges</span></label>' +
        (item.hasCharges
          ? '<input type="number" class="ci-input ci-charge-input" data-ci-field="charges" min="0" max="999" step="1" value="' + normalizeChargeCount(item.charges) + '" aria-label="Charges" />'
          : "") +
        "</div>";
    } else if (item.hasCharges) {
      html +=
        '<div class="ci-charges" aria-label="Item charges">' +
        '<span class="ci-charges__label">Charges</span>' +
        '<input type="number" class="ci-input ci-charge-input" data-ci-field="charges" min="0" max="999" step="1" value="' + normalizeChargeCount(item.charges) + '" aria-label="Charges" />' +
        "</div>";
    }

    // Description
    if (editable) {
      html +=
        '<div class="ci-field"><label>Description</label>' +
        '<textarea class="ci-input ci-textarea" data-ci-field="description" placeholder="Description">' + escapeHtml(item.description || "") + "</textarea></div>";
    } else if ((item.description || "").trim()) {
      html += '<div class="ci-card__description">' + escapeHtml(item.description) + "</div>";
    }

    // Effects
    if (sections.length || editable) {
      html += '<div class="ci-card__effects-head"><span>Effects</span>' +
        (editable ? '<button type="button" class="ci-btn ci-btn--small" data-ci-action="add-effect" data-item-id="' + escapeHtml(item.id) + '">+ Add Effect</button>' : "") +
        "</div>";
      html += '<div class="ci-card__effects">';
      sections.forEach(function (section) {
        html += renderEffectSection(section, editable);
      });
      html += "</div>";
    }

    html += "</div>"; // body

    // Footer actions
    var actions = "";
    if (editable) {
      actions += '<button type="button" class="ci-btn ci-btn--small" data-ci-action="automation" data-item-id="' + escapeHtml(item.id) + '">' + (item.automation ? "Edit VTT JSON" : "Add VTT JSON") + "</button>";
      actions += '<button type="button" class="ci-btn ci-btn--small" data-ci-action="upload-image" data-item-id="' + escapeHtml(item.id) + '">' + (item.image ? "Change Image" : "Add Image") + "</button>";
      if (isGM) {
        actions += '<button type="button" class="ci-btn ci-btn--small" data-ci-action="toggle-visibility" data-item-id="' + escapeHtml(item.id) + '">' + (item.visible === false ? "Show" : "Hide") + "</button>";
        actions += '<button type="button" class="ci-btn ci-btn--small" data-ci-action="duplicate" data-item-id="' + escapeHtml(item.id) + '">Copy Item</button>';
      }
      if (isGM) {
        if (ciFolder !== "shared") {
          actions += '<button type="button" class="ci-btn ci-btn--small" data-ci-action="share" data-to-tab="shared" data-item-id="' + escapeHtml(item.id) + '">Send to Shared</button>';
        }
        if (ciFolder !== "gm") {
          actions += '<button type="button" class="ci-btn ci-btn--small" data-ci-action="share" data-to-tab="gm" data-item-id="' + escapeHtml(item.id) + '">Move to GM</button>';
        }
      } else if (ciFolder === currentUser) {
        actions += '<button type="button" class="ci-btn ci-btn--small" data-ci-action="share" data-to-tab="shared" data-item-id="' + escapeHtml(item.id) + '">Send to Shared</button>';
      }
      actions += '<button type="button" class="ci-btn ci-btn--small ci-btn--danger" data-ci-action="delete" data-item-id="' + escapeHtml(item.id) + '">Delete</button>';
    }
    if (!isGM && (ciFolder === "gm" || ciFolder === "shared")) {
      actions += '<button type="button" class="ci-btn ci-btn--small ci-btn--take" data-ci-action="take" data-item-id="' + escapeHtml(item.id) + '">Take Item</button>';
    }
    if (actions) {
      html += '<div class="ci-card__actions">' + actions + "</div>";
    }

    html += "</div>";
    return html;
  }

  function renderEffectSection(section, editable) {
    if (editable) {
      return (
        '<div class="ci-effect ci-effect--editing" data-section-id="' + escapeHtml(section.id) + '">' +
        '<div class="ci-effect__head">' +
        '<input type="text" class="ci-input ci-effect__title" data-ci-sfield="title" value="' + escapeHtml(section.title) + '" placeholder="Effect title" />' +
        (section.cost || ciCostFields[section.id] ? '<input type="text" class="ci-input ci-effect__cost" data-ci-sfield="cost" value="' + escapeHtml(section.cost) + '" placeholder="Cost (optional)" aria-label="Effect cost" />' : '<button type="button" class="ci-btn ci-btn--small" data-ci-action="effect-cost">+ Cost</button>') +
        '<button type="button" class="ci-effect__remove" data-ci-action="remove-effect" data-section-id="' + escapeHtml(section.id) + '" aria-label="Remove effect">&times;</button>' +
        "</div>" +
        '<textarea class="ci-input ci-textarea ci-effect__text" data-ci-sfield="text" placeholder="Effect text">' + escapeHtml(section.text) + "</textarea>" +
        '<label class="ci-effect-charge-toggle"><input type="checkbox" data-ci-effect-charges-toggle' + (section.hasCharges ? ' checked' : '') + '>Track charges</label>' + renderEffectCharges(section) +
        renderEffectTable(section) + '<button type="button" class="ci-btn ci-btn--small" data-ci-action="table-edit">' + (section.table ? 'Edit table' : '+ Table') + '</button></div>'
      );
    }

    return (
      '<div class="ci-effect" data-section-id="' + escapeHtml(section.id) + '">' +
      '<div class="ci-effect__head"><strong>' + escapeHtml(section.title || "Effect") + "</strong>" +
      (section.cost ? '<span class="ci-effect__cost-label">' + escapeHtml(section.cost) + "</span>" : "") +
      "</div>" +
      '<div class="ci-effect__body">' + escapeHtml(section.text) + "</div>" + renderEffectCharges(section) + renderEffectTable(section) +
      "</div>"
    );
  }

  function renderEffectCharges(section) {
    if (!section.hasCharges) return '';
    return '<label class="ci-effect-charges">Charges <input type="number" class="ci-input ci-charge-input" min="0" max="999" step="1" data-ci-effect-charges value="' + normalizeChargeCount(section.charges) + '"' + (canEditFolder(ciFolder) ? '' : ' disabled') + '></label>';
  }

  function renderEffectTable(section) {
    var table = section.table;
    if (!table || !Array.isArray(table.headers) || !Array.isArray(table.rows)) return "";
    var selected = table.selectedRow || 0;
    var expanded = !!ciExpandedTables[section.id];
    return '<div class="ci-effect-table"><label>Level <select class="ci-input" data-ci-table-level' +
      (canEditFolder(ciFolder) ? '' : ' disabled') + '>' + table.rows.map(function (row, index) {
        return '<option value="' + index + '"' + (index === selected ? ' selected' : '') + '>' + escapeHtml(row[0]) + '</option>';
      }).join('') + '</select></label><div class="ci-effect-table__scroll"><table><thead><tr>' +
      table.headers.map(function (cell) { return '<th scope="col">' + escapeHtml(cell) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + table.rows.map(function (row, index) {
        if (!expanded && index !== selected) return '';
        return '<tr' + (index === selected ? ' aria-current="true"' : '') + '>' + row.map(function (cell) {
          return '<td>' + escapeHtml(cell) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div><button type="button" class="ci-btn ci-btn--small" data-ci-action="table-expand" aria-expanded="' + expanded + '">' +
      (expanded ? 'Show selected level' : 'Show full table') + '</button></div>';
  }

  async function editEffectTable(target) {
    var folder = ciFolder;
    var card = target.closest('.ci-card');
    var item = findItem(folder, card.getAttribute('data-item-id'));
    var sectionId = target.closest('[data-section-id]').getAttribute('data-section-id');
    if (!item || !isEditMode() || !canEditFolder(folder)) return;
    syncSectionsFromCard(card, item);
    var section = item.effectSections.find(function (entry) { return entry.id === sectionId; });
    target.disabled = true;
    try {
      var helpers = await import('./inventory/effect-table.mjs');
      var editor = await import('./inventory/effect-table-editor.mjs');
      editor.openEffectTableEditor({ table: section.table, helpers: helpers, onApply: function (table) {
        section.table = table;
        saveFieldNow(folder, item.id, 'effectSections', JSON.stringify(item.effectSections));
        render();
      }});
    } catch (error) { showStatus(error.message, 'error'); }
    finally { target.disabled = false; }
  }

  // ---------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------

  function openItem(itemId) {
    ciOpen[itemId] = true;
    render();
  }

  function closeItem(itemId) {
    flushPendingSaves();
    delete ciOpen[itemId];
    render();
  }

  function addItem() {
    var folder = ciFolder;
    var params = new URLSearchParams();
    params.append("action", "add_item");
    params.append("tab", folder);
    post(params, function (result) {
      if (!result.success || !result.item) return;
      if (!ciData[folder]) ciData[folder] = { items: [] };
      ciData[folder].items.push(result.item);
      ciOpen[result.item.id] = true;
      render();
      var nameInput = pane.querySelector('.ci-card[data-item-id="' + result.item.id + '"] .ci-card__name-input');
      if (nameInput) {
        nameInput.focus();
        nameInput.select();
      }
    });
  }

  function editItemAutomation(folder, id) {
    var item = findItem(folder, id);
    if (!item || !isEditMode() || !canEditFolder(folder)) return;
    window.AbilityAutomation.open(id, "items", item.automation, function (automation) {
      if (automation && (!automation.cards.length || automation.warnings?.length)) return false;
      return new Promise(function (resolve) {
        var params = new URLSearchParams({ action: "update_item_field", tab: folder,
          item_id: id, field: "automation", value: JSON.stringify(automation || null) });
        if (item._fieldRevisions?.automation) params.set("expected_revision", item._fieldRevisions.automation);
        post(params, function (result) {
          if (result.success) {
            item.automation = automation;
            item._fieldRevisions = Object.assign({}, item._fieldRevisions, result.field_revisions);
            render();
          }
          resolve(result.success);
        });
      });
    });
  }

  function importItem() {
    var folder = ciFolder;
    if (!isEditMode() || !canEditFolder(folder)) return;
    var input = document.createElement('input');
    input.type = 'file'; input.accept = '.json,application/json';
    input.addEventListener('change', async function () {
      var file = input.files[0];
      if (!file) return;
      try {
        if (file.size > 1000000) throw new Error('Use an item JSON file smaller than 1 MB.');
        var json = await file.text();
        var item = JSON.parse(json);
        if (!item || typeof item.name !== 'string' || !item.name.trim()) throw new Error('Item JSON needs a name.');
        var params = new FormData();
        if (item.automation != null) {
          var checked = window.AbilityAutomationSchema.normalizeAutomation(item.automation);
          if (checked.warnings?.length || !checked.cards.length) throw new Error(checked.warnings?.[0] || 'Add an automation card.');
        }
        if (item.imageData != null) {
          if (typeof item.imageData !== 'string' || !/^data:image\/png;base64,/.test(item.imageData)) throw new Error('Expected embedded PNG artwork.');
          var bytes = Uint8Array.from(atob(item.imageData.split(',')[1]), function (c) { return c.charCodeAt(0); });
          params.append('image', new Blob([bytes], {type: 'image/png'}), 'item.png');
          delete item.imageData;
          json = JSON.stringify(item);
        }
        params.append('action', 'import_item'); params.append('tab', folder); params.append('item_data', json);
        post(params, function (result) {
          if (!result.success || !result.item) return;
          if (!ciData[folder]) ciData[folder] = { items: [] };
          ciData[folder].items.push(result.item);
          ciOpen[result.item.id] = true;
          render(); showStatus('Imported ' + result.item.name, 'success');
        });
      } catch (error) { showStatus(error.message || 'Invalid item JSON.', 'error'); }
    }, { once: true });
    input.click();
  }

  async function deleteItem(itemId) {
    var folder = ciFolder;
    var item = findItem(folder, itemId);
    if (!item) return;
    if (!await finishItemEdits(folder, itemId)) return;
    if (!confirm('Delete "' + (item.name || "Unnamed Item") + '"?')) return;

    var params = new URLSearchParams();
    params.append("action", "delete_item");
    params.append("tab", folder);
    params.append("item_id", itemId);
    if (item._fieldRevisions) params.append("expected_item_fields", JSON.stringify(item._fieldRevisions));
    post(params, function (result) {
      if (!result.success) return;
      ciData[folder].items = getItems(folder).filter(function (entry) { return entry.id !== itemId; });
      delete ciOpen[itemId];
      render();
      showStatus("Item deleted", "success");
    });
  }

  async function duplicateItem(itemId) {
    var folder = ciFolder;
    if (!await finishItemEdits(folder, itemId)) return;
    var item = findItem(folder, itemId);
    var params = new URLSearchParams();
    params.append("action", "duplicate_item");
    params.append("tab", folder);
    params.append("item_id", itemId);
    if (item._fieldRevisions) params.append("expected_item_fields", JSON.stringify(item._fieldRevisions));
    post(params, function (result) {
      if (!result.success || !result.item) return;
      ciData[folder].items.push(result.item);
      ciOpen[result.item.id] = true;
      render();
      showStatus("Item copied", "success");
    });
  }

  function toggleVisibility(itemId) {
    var item = findItem(ciFolder, itemId);
    if (!item) return;
    var newVisible = item.visible === false;
    item.visible = newVisible;
    render();
    saveFieldNow(ciFolder, itemId, "visible", newVisible ? "true" : "false");
  }

  async function shareItem(itemId, toTab) {
    var folder = ciFolder;
    var item = findItem(folder, itemId);
    if (!item) return;
    if (!await finishItemEdits(folder, itemId)) return;
    var target = toTab === "gm" ? "GM folder" : "shared folder";
    if (!confirm('Move "' + (item.name || "Unnamed Item") + '" to the ' + target + "?")) return;

    var params = new URLSearchParams();
    params.append("action", "share_item");
    params.append("from_tab", folder);
    params.append("to_tab", toTab);
    params.append("item_id", itemId);
    if (item._fieldRevisions) params.append("expected_item_fields", JSON.stringify(item._fieldRevisions));
    post(params, function (result) {
      if (!result.success || !result.item) return;
      ciData[folder].items = getItems(folder).filter(function (entry) { return entry.id !== itemId; });
      delete ciOpen[itemId];
      var toTab = result.to_tab;
      if (!ciData[toTab]) ciData[toTab] = { items: [] };
      ciData[toTab].items.push(result.item);
      render();
      showStatus('Moved "' + (result.item.name || "item") + '" to ' + target, "success");
    });
  }

  async function takeItem(itemId) {
    var folder = ciFolder;
    var item = findItem(folder, itemId);
    if (!item) return;
    if (!await finishItemEdits(folder, itemId)) return;
    if (!confirm('Take "' + (item.name || "Unnamed Item") + '" to your inventory?')) return;

    var params = new URLSearchParams();
    params.append("action", "take_item");
    params.append("from_tab", folder);
    params.append("item_id", itemId);
    if (item._fieldRevisions) params.append("expected_item_fields", JSON.stringify(item._fieldRevisions));
    post(params, function (result) {
      if (!result.success || !result.item) return;
      ciData[folder].items = getItems(folder).filter(function (entry) { return entry.id !== itemId; });
      delete ciOpen[itemId];
      var toTab = result.to_tab;
      if (!ciData[toTab]) ciData[toTab] = { items: [] };
      ciData[toTab].items.push(result.item);
      render();
      showStatus('"' + (result.item.name || "Item") + '" added to your inventory', "success");
    });
  }

  function uploadImage(itemId) {
    var fileInput = pane.querySelector(".ci__file");
    if (!fileInput) return;
    ciUploadItemId = itemId;
    fileInput.value = "";
    fileInput.click();
  }

  function handleFileSelected(event) {
    var file = event.target.files && event.target.files[0];
    if (!file || !ciUploadItemId) return;

    if (file.size > 5 * 1024 * 1024) {
      showStatus("File too large. Maximum size is 5MB.", "error");
      return;
    }

    var formData = new FormData();
    var imageItem = findItem(ciFolder, ciUploadItemId);
    if (!imageItem) return;
    var imageKey = ciFolder + ":" + ciUploadItemId + ":image";
    if (ciFieldSavesInFlight[imageKey]) return;
    ciFieldSavesInFlight[imageKey] = true;
    ciEditGeneration++;
    formData.append("action", "upload_image");
    formData.append("item_id", ciUploadItemId);
    formData.append("image", file);
    if (imageItem._fieldRevisions && imageItem._fieldRevisions.image) formData.append("expected_revision", imageItem._fieldRevisions.image);

    showStatus("Uploading image...", "loading");
    ciPendingSaves++;
    inventoryRequest({ method: "POST", body: formData, credentials: "same-origin" })
      .then(function (result) {
        ciPendingSaves--;
        delete ciFieldSavesInFlight[imageKey];
        if (!result.success) {
          ciFailedFields[imageKey] = true;
          showStatus("Error uploading image: " + (result.error || "unknown"), "error");
          return;
        }
        var item = findItem(result.tab, result.item_id);
        if (item) {
          item.image = result.image_path;
          item._fieldRevisions = Object.assign({}, item._fieldRevisions || {}, result.field_revisions || {});
        }
        delete ciFailedFields[imageKey];
        render();
        showStatus("Image uploaded", "success");
      })
      .catch(function (error) {
        ciPendingSaves--;
        delete ciFieldSavesInFlight[imageKey];
        ciFailedFields[imageKey] = true;
        console.error("Image upload failed", error);
        showStatus(error.message || "Network error uploading image", "error");
      });
  }

  // ---------------------------------------------------------------------
  // Field editing
  // ---------------------------------------------------------------------

  function handleFieldInput(target) {
    var card = target.closest(".ci-card");
    if (!card) return;
    var itemId = card.getAttribute("data-item-id");
    var item = findItem(ciFolder, itemId);
    if (!item) return;

    var field = target.getAttribute("data-ci-field");
    if (field) {
      if (field === "hasCharges") {
        if (Boolean(item.hasCharges) === Boolean(target.checked)) return;
        item.hasCharges = !!target.checked;
        if (item.hasCharges && typeof item.charges === "undefined") {
          item.charges = 0;
        }
        saveFieldNow(ciFolder, itemId, "hasCharges", item.hasCharges ? "true" : "false");
        render();
        return;
      }
      if (field === "charges") {
        if (normalizeChargeCount(item.charges) === normalizeChargeCount(target.value)) return;
        item.charges = normalizeChargeCount(target.value);
        target.value = item.charges;
      } else {
        if (String(item[field] || "") === target.value) return;
        item[field] = target.value;
      }
      if (field === "name") {
        // keep tooltip/labels consistent on next render
      }
      queueFieldSave(ciFolder, itemId, field, function () { return fieldSaveValue(item, field); });
      return;
    }

    var sectionField = target.getAttribute("data-ci-sfield");
    if (sectionField) {
      var previousSections = JSON.stringify(item.effectSections || []);
      syncSectionsFromCard(card, item);
      if (JSON.stringify(item.effectSections || []) === previousSections) return;
      queueFieldSave(ciFolder, itemId, "effectSections", function () {
        return JSON.stringify(item.effectSections || []);
      });
    }
  }

  function syncSectionsFromCard(card, item) {
    var sectionElements = card.querySelectorAll(".ci-effect--editing[data-section-id]");
    var sections = [];
    sectionElements.forEach(function (element) {
      var sectionId = element.getAttribute("data-section-id") || createSectionId();
      var previous = (item.effectSections || []).find(function (section) { return section.id === sectionId; });
      sections.push({
        id: sectionId,
        title: (element.querySelector('[data-ci-sfield="title"]') || {}).value || "",
        cost: (element.querySelector('[data-ci-sfield="cost"]') || {}).value || "",
        text: (element.querySelector('[data-ci-sfield="text"]') || {}).value || "",
        ...(previous && Object.prototype.hasOwnProperty.call(previous, "hasCharges") ? {hasCharges: previous.hasCharges, charges: previous.charges} : {}),
        ...(previous && Object.prototype.hasOwnProperty.call(previous, "table") ? { table: previous.table } : {})
      });
    });
    item.effectSections = sections;
  }

  function addEffectSection(itemId) {
    var item = findItem(ciFolder, itemId);
    if (!item) return;
    var card = pane.querySelector('.ci-card[data-item-id="' + itemId + '"]');
    if (card) syncSectionsFromCard(card, item);
    normalizeSections(item).push({ id: createSectionId(), title: "", cost: "", text: "" });
    saveFieldNow(ciFolder, itemId, "effectSections", JSON.stringify(item.effectSections));
    render();
  }

  function removeEffectSection(itemId, sectionId) {
    var item = findItem(ciFolder, itemId);
    if (!item) return;
    var card = pane.querySelector('.ci-card[data-item-id="' + itemId + '"]');
    if (card) syncSectionsFromCard(card, item);
    item.effectSections = normalizeSections(item).filter(function (section) { return section.id !== sectionId; });
    saveFieldNow(ciFolder, itemId, "effectSections", JSON.stringify(item.effectSections));
    render();
  }

  // ---------------------------------------------------------------------
  // Status toast
  // ---------------------------------------------------------------------

  function showStatus(message, type) {
    var existing = document.getElementById("ci-status");
    if (existing) existing.remove();

    var toast = document.createElement("div");
    toast.id = "ci-status";
    toast.className = "ci-status ci-status--" + (type || "info");
    toast.textContent = message;
    document.body.appendChild(toast);

    if (type !== "loading") {
      setTimeout(function () {
        if (toast.parentNode) toast.remove();
      }, 3000);
    }
  }

  // ---------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------

  function handleClick(event) {
    var target = event.target.closest("[data-ci-action]");
    if (!target || !pane.contains(target)) return;

    var action = target.getAttribute("data-ci-action");
    var itemId = target.getAttribute("data-item-id") || "";

    switch (action) {
      case "effect-cost":
        ciCostFields[target.closest('[data-section-id]').getAttribute('data-section-id')] = true;
        render();
        break;
      case "table-edit":
        editEffectTable(target);
        break;
      case "automation":
        editItemAutomation(ciFolder, itemId);
        break;
      case "import-item":
        importItem();
        break;
      case "table-expand":
        var sectionId = target.closest('[data-section-id]').getAttribute('data-section-id');
        ciExpandedTables[sectionId] = !ciExpandedTables[sectionId];
        render();
        break;
      case "folder":
        flushPendingSaves();
        ciFolder = target.getAttribute("data-folder") || ciFolder;
        render();
        break;
      case "open":
        openItem(itemId);
        break;
      case "close":
        // The whole card header collapses, but not when typing in the name
        // input or interacting with other controls inside it.
        if (["INPUT", "TEXTAREA", "BUTTON"].indexOf(event.target.tagName) !== -1) return;
        closeItem(itemId);
        break;
      case "add":
        addItem();
        break;
      case "add-effect":
        addEffectSection(itemId);
        break;
      case "remove-effect":
        var card = target.closest(".ci-card");
        removeEffectSection(card ? card.getAttribute("data-item-id") : "", target.getAttribute("data-section-id"));
        break;
      case "upload-image":
        uploadImage(itemId);
        break;
      case "toggle-visibility":
        toggleVisibility(itemId);
        break;
      case "duplicate":
        duplicateItem(itemId);
        break;
      case "share":
        shareItem(itemId, target.getAttribute("data-to-tab") || "shared");
        break;
      case "take":
        takeItem(itemId);
        break;
      case "delete":
        deleteItem(itemId);
        break;
    }
  }

  function paneIsVisible() {
    return pane && !pane.classList.contains("is-hidden");
  }

  function startSync() {
    if (ciSyncTimer) clearInterval(ciSyncTimer);
    ciSyncTimer = setInterval(function () {
      if (document.hidden) return;
      if (!paneIsVisible()) return;
      if (isEditMode()) return;
      if (hasUnsavedEdits()) return;
      loadData({ onlyIfModified: true });
    }, SYNC_INTERVAL_MS);
  }

  function init() {
    pane = document.getElementById("inventory-pane");
    if (!pane) return;

    activeCharacter = (document.body.getAttribute("data-character") || "").toLowerCase();
    currentUser = (document.body.getAttribute("data-user") || "").toLowerCase();
    isGM = document.body.getAttribute("data-is-gm") === "1";
    ciFolder = CHARACTER_TABS.indexOf(activeCharacter) !== -1 ? activeCharacter : (CHARACTER_TABS[0] || "shared");

    pane.addEventListener("click", handleClick);
    pane.addEventListener("input", function (event) {
      if (event.target.matches("[data-ci-field], [data-ci-sfield]")) {
        handleFieldInput(event.target);
      }
    });
    pane.addEventListener("change", function (event) {
      if (event.target.matches('[data-ci-effect-charges], [data-ci-effect-charges-toggle]')) {
        if (!canEditFolder(ciFolder)) return;
        var effectCard = event.target.closest('.ci-card');
        var effectItem = findItem(ciFolder, effectCard.getAttribute('data-item-id'));
        var effectId = event.target.closest('[data-section-id]').getAttribute('data-section-id');
        var effect = effectItem && normalizeSections(effectItem).find(function (entry) { return entry.id === effectId; });
        if (!effect) return;
        if (event.target.matches('[data-ci-effect-charges-toggle]')) {
          if (!isEditMode()) return;
          if (!!effect.hasCharges === event.target.checked) return;
          effect.hasCharges = event.target.checked;
          effect.charges = normalizeChargeCount(effect.charges);
        } else {
          var count = Number(event.target.value);
          if (!Number.isInteger(count) || count < 0 || count > 999) { event.target.value = normalizeChargeCount(effect.charges); return; }
          if (normalizeChargeCount(effect.charges) === count) return;
          effect.charges = count;
        }
        saveFieldNow(ciFolder, effectItem.id, 'effectSections', JSON.stringify(effectItem.effectSections));
        render();
        return;
      }
      if (event.target.matches('[data-ci-table-level]')) {
        if (!canEditFolder(ciFolder)) return;
        var card = event.target.closest('.ci-card');
        var item = findItem(ciFolder, card.getAttribute('data-item-id'));
        var sectionId = event.target.closest('[data-section-id]').getAttribute('data-section-id');
        var section = item && normalizeSections(item).find(function (entry) { return entry.id === sectionId; });
        var selected = Number(event.target.value);
        if (!section || !section.table || !Number.isInteger(selected) || selected < 0 || selected >= section.table.rows.length) return;
        section.table.selectedRow = selected;
        saveFieldNow(ciFolder, item.id, 'effectSections', JSON.stringify(item.effectSections));
        render();
        return;
      }
      if (event.target.classList.contains("ci__file")) {
        handleFileSelected(event);
      } else if (event.target.matches("[data-ci-field], [data-ci-sfield]")) {
        handleFieldInput(event.target);
      }
    });

    // Re-render when Edit Mode is toggled (sheet.js owns the toggle).
    // The render is deferred so it runs after sheet.js's own change handler
    // has applied the edit-mode class to <body>, regardless of listener order.
    var editToggle = document.getElementById("edit-toggle");
    if (editToggle) {
      editToggle.addEventListener("change", function () {
        flushPendingSaves();
        setTimeout(render, 0);
      });
    }

    window.addEventListener("beforeunload", flushPendingSaves);

    loadData();
    startSync();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
