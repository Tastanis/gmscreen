# Inventory effect tables

Each `effectSections` entry may contain a `table` with plain-text `headers`, an
array of equal-width `rows`, and a zero-based `selectedRow`. Selection belongs to
that effect, not to the character level. The normal inventory permissions and
request-wide lock apply; no new endpoint or ability-automation fields are added.

`effect-table.mjs` parses Markdown/TSV and validates local data.
`../InventoryEffectTable.php` validates data before inventory writes. Both use
2-32 columns, 1-200 data rows, 8000 UTF-16 code units per cell and 200000 total cell
code units. The paste parser additionally caps source text at 200000 characters.
No truncation or HTML execution is permitted; renderers must escape every cell.

Omitting `table` while editing an existing section preserves its saved table by
section ID, supporting older clients. Explicit `table: null` removes it. Removing
a section removes its table. Ordinary client section normalization and DOM text
editing retain tables. Table rows are copied by the JS normalizer so effects can
be edited independently.

The approved display/editor is connected. Each effect shows its selected row with
a Level selector and Show full table. The selection can be changed outside Edit
Mode by users with inventory edit permission. Edit Mode exposes Add/Edit table;
the dialog keeps a local draft, supports Markdown/TSV paste, cell editing, adding
rows/columns, and explicit table removal. Cancel discards only the dialog draft.
Apply uses the existing revision-guarded effectSections save queue, not a new writer.
The table browser regression verifies independent selection, four/five columns,
escaped content, expansion, editing and cancelled paste with synthetic requests.
Real server/reload table gameplay validation remains.

## JSON item import and optional effect charges — 1.19.142

Edit Mode offers Import JSON beside Add Item. Upload one item object using the
fields below. Import creates new item/effect IDs and never replaces an existing
item. The server validates supported fields and tables before its locked atomic
save. Files are limited to 1 MB, 20 effects, and the existing table limits.
Malformed or unsupported fields fail rather than silently disappearing. No remote
image is downloaded; `image` is an existing image reference.

```json
{
  "name": "Example charm",
  "description": "Sample item",
  "effectSections": [{
    "title": "Growing ward",
    "text": "Example effect notes",
    "hasCharges": true,
    "charges": 3,
    "table": {
      "headers": ["Level", "Effect", "Range", "Duration"],
      "rows": [["1", "Example", "2 squares", "1 round"]],
      "selectedRow": 0
    }
  }]
}
```

Optional item fields: id (replaced on import), name, description, keywords, effect
(legacy text), effectSections, image, visible, hasCharges, charges. Optional effect
fields: id (replaced), title, cost, text, table, hasCharges, charges.
Costs are optional: Edit Mode shows + Cost when empty. Each effect can independently
enable Track charges and retain a table at the same time. Charges are manual whole
numbers 0–999, adjustable outside Edit Mode by users with edit permission. No
automatic accumulation, spending or recharge hooks are implied. Older section
edits that omit charge fields retain previously saved counters by section ID.

Browser checks cover cost/charge/table coexistence, independent effects, valid
file selection and malformed-file rejection. PHP tests cover fresh IDs, retained
tables/charges and unchanged inventory after invalid imports. Full suite: 796 pass.


### Inventory stale-field protection - 1.19.136

Inventory load/item responses include response-only _fieldRevisions. Current field
edits send expected_revision and compare it under the existing request-wide lock
before mutation. Conflicts preserve the saved file and use the existing error line;
the unsaved local draft remains dirty/visible. Successful responses update only
related field revisions, so an unrelated edit cannot silently rebase a stale name.
Charges/hasCharges and effect/effectSections share dependency fingerprints and
serialize together in the client. Failed groups discard queued/debounced automatic
continuations. Metadata is never persisted into item records.

New PHP regression proves stale rejection with unchanged file bytes, independent
fields, sequential accepted revisions and charge-field dependencies. Real two-editor
browser regression proves stale name rejection, retained text and an independent
description save. Existing refresh/save-order browser checks pass; save-order now
asserts each outgoing expected revision. No live inventory was changed.

Boundary: legacy callers omitting expected_revision remain compatible; save_item,
image upload, deletion and moves are not made revision-guarded by this slice.
Unconfirmed-save recovery and inventory table UI remain unfinished. Do not claim
all inventory mutation paths or old already-open client versions are protected.


### Reviewed inventory deletion and moves - 1.19.137

Current delete/share/take controls send expected_item_fields from their last known
field revisions. The locked server compares every field before removal/move;
stale requests leave the original inventory unchanged. Take checks visibility
before revision comparison. Legacy callers omitting the guard remain compatible.
The UI never rebases unseen fields merely because another field save succeeded.

PHP tests cover stale delete/move file preservation and freshly reviewed successful
move/delete. Two real browser editors now exercise rejected Delete and Move buttons
in addition to stale field editing. All use disposable localhost data. Whole-item
save/image upload guards, pending-unsaved-edit behavior during move, and unknown
write outcomes remain unfinished; do not claim all mutation paths are protected.


### Inventory item actions await edits - 1.19.138

Delete/share/take capture the source folder and flush that item's debounced fields,
then await its in-flight/queued field group saves before confirmation/submission.
A failed field or 15-second wait deadline stops the action; no automatic move or
retry is sent later. Accepted field revisions are used for the reviewed operation.
Other items' edits are not flushed or waited on. Existing status text reports
unsaved edits without adding UI panels. Image upload/full-item requests are not
part of this field-save barrier.

New browser test proves Move remains pending without opening confirmation while
an edit is held, then uses its accepted revision; rejected edits retain typed text
and submit no Move. Existing save-order and stale-refresh browser tests also pass.
The shared helper is used by Delete/Take too; their pending-save journeys were not
separately exercised. No live campaign writes. Full original scope stays open.


### Inventory copy/image/whole-item protection - 1.19.139

Copy waits for pending item edits and sends its reviewed fields. Whole-item saves
accept that same reviewed guard; a missing reviewed item cannot be recreated.
Legacy callers without guards remain compatible. Image uploads compare the image
field revision before moving the uploaded file; accepted uploads return that field's
new revision. Unique random filenames prevent same-second replacements from sharing
a path. Client uploads participate in the item's pending/failed-save tracking and
advance edit generation, so stale refreshes and item actions cannot race the upload.

Real two-editor browser checks pass for stale image replacement rejection and two
accepted replacements with different paths. Copy/Move held-save and failed-save
browser cases pass. PHP tests reject stale copy and whole-item saves unchanged.
No live data writes. Unknown-outcome recovery and table UI remain unfinished; the
optional guards do not protect old clients that omit them.


### Bounded inventory requests - 1.19.140

Inventory JSON requests and image uploads share a 15-second deadline covering both
fetch and response JSON parsing. Timeout aborts the request and follows the existing
unconfirmed/failure path; no replay or automatic queued continuation is introduced.
Late success cannot clear failed fields or release item actions. Local drafts stay
visible; a deadline is not evidence that the server did not commit.

New browser cases pass stalled request and stalled body, aborted signal, ignored
late success, retained draft and no subsequent move/confirmation. Existing field
ordering, pending Move/Copy and refresh regressions pass. No live campaign writes.
Durable inventory operation receipts and post-reload outcome recovery remain open;
this timeout is not a backup or proof that an interrupted write failed to save.

## Clickable VTT items

In Inventory edit mode, import one JSON file or open an item and choose Add VTT JSON.
The editor accepts the automation object alone or the full item file. Clear the editor
and save to remove the ability. The file picker accepts an optional imageData field
containing a PNG data URI. It sends the picture through normal image storage and the
item through import_item. Keep the whole file under 1 MB.

```json
{
  "name": "Fog charm",
  "effectSections": [{"cost":"Maneuver","title":"Fog","text":"Place a 4-cube within 5 squares."}],
  "automation": {
    "schema":"ability-automation/v3",
    "cards":[
      {"type":"target","name":"fog","mode":"area","shape":"cube","size":4,"predicate":"creature","distance":{"form":"cube","value":4,"within":5}},
      {"type":"persistent","target":"fog","label":"Fog","tag":"concealment","tickAt":"never","effects":[]}
    ]
  }
}
```

Select the hero on the board and open Items. Use starts the normal ability runner.
The dot only shares text. Reopening Items refreshes the list. The first effect's cost
sets the action category (Maneuver or Main Action). Use one active automation per
item and choice cards for alternatives. Passive and automatic trigger registration,
consumption and charge changes are outside this click workflow.
