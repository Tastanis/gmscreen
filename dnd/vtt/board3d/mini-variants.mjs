// Players receive just the model and scale. Use only shared token data to
// pick a look so it survives a reload, reordering, or a change of viewer.
export function monsterMini(config, who, id) {
 const name = String(who.name || '').trim().toLowerCase();
 let entry = who.mini || config.monsters?.[who.monster] || config.names?.[name];
 if (!config.variants) return entry;
 const suffix = name.match(/(?:^|\s)#?(\d+)$/);
 if (!entry && suffix) {
  const base = config.names?.[name.slice(0, suffix.index).trim()];
  if (config.variants[base?.model]) entry = base;
 }
 const options = config.variants[entry?.model];
 if (!Array.isArray(options) || !options.length) return entry;
 // Numbered copies cycle through the looks. Otherwise use a stable token id.
 let index = Number(suffix?.[1]) - 1;
 if (!Number.isSafeInteger(index) || index < 0) {
  index = 0;
  for (const c of String(id || '')) index = (31 * index + c.charCodeAt(0)) >>> 0;
 }
 return {...entry, model: options[index % options.length] || entry.model};
}
