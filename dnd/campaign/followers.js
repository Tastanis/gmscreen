// Project followers belong to the signed-in player, even when helping another hero.
window.ProjectFollowers = function (api, onChange) {
  const stats = ['Might', 'Agility', 'Reason', 'Intuition', 'Presence'];
  const entries = s => [...new Set(s.split(/[,\n]/).map(x => x.trim()).filter(Boolean))];
  let rules, request = 0;
  const dialog = document.createElement('dialog');
  dialog.className = 'followers';
  document.body.append(dialog);
  // A native dialog sits above the roller’s document-level Escape handler.
  window.addEventListener('keydown', event => {
    if (dialog.open && event.key === 'Escape' && !document.querySelector('dialog.follower-preview[open]')) {
      event.stopPropagation();
      event.preventDefault();
      dialog.close();
    }
  }, true);
  const el = (parent, tag, text, cls) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    parent.append(node);
    return node;
  };
  function button(parent, text, click, cls) {
    const b = el(parent, 'button', text, cls);
    b.type = 'button';
    b.onclick = click;
    return b;
  }
  function page(title) {
    dialog.replaceChildren();
    dialog.scrollTop = 0;
    dialog.setAttribute('aria-label', title);
    const head = el(dialog, 'header');
    el(head, 'h2', title);
    button(head, 'Close', () => dialog.close());
  }
  function portrait(parent, photo, name) {
    if (!photo) return;
    const show = button(parent, '', () => {
      const host = window.parent !== window && window.parent.showFollowerPortrait ? window.parent : window;
      host.showFollowerPortrait(photo, name().trim() || 'Follower');
    }, 'f-portrait');
    show.title = 'Enlarge portrait';
    show.setAttribute('aria-label', 'Enlarge portrait of ' + (name().trim() || 'follower'));
    const img = el(show, 'img');
    img.src = photo;
    img.alt = '';
  }
  async function open(owner, ownerName, onSaved) {
    if (dialog.open) return;
    const seq = ++request;
    let roster, renown;
    page('Followers');
    dialog.showModal();
    el(dialog, 'p', 'Loading followers…');
    try {
      ({ followers: roster, renown } = await api({ action: 'followers', character: owner }));
      if (!rules) {
        const res = await fetch('../character_sheet/builder/rules.json');
        if (!res.ok) throw Error('Could not load character choices.');
        rules = await res.json();
      }
    } catch (e) {
      if (!dialog.open || seq !== request) return;
      page('Followers');
      el(dialog, 'p', e.message);
      return;
    }
    if (!dialog.open || seq !== request) return;
    function list() {
      page(ownerName + ' · Followers');
      el(dialog, 'p', 'Each follower can roll once per day. The calendar records it under Evening.');
      for (const f of roster) {
        const row = el(dialog, 'div', null, 'f-row');
        portrait(row, f.photo, () => f.name);
        const card = button(row, f.name, () => build(f), 'f-card');
        el(card, 'small', [f.ancestry, f.role, f.skills].filter(Boolean).join(' · '));
        if (f.bio) el(card, 'small', f.bio);
        button(row, 'Edit', () => build(f));
      }
      button(dialog, '+ Add follower', () => build(), 'f-primary');
    }
    function build(f = {}) {
      page(ownerName + (f.id ? ' · Edit follower' : ' · Add follower'));
      const limit = [3, 6, 9, 12].filter(n => Number(renown) >= n).length;
      el(dialog, 'small', (renown !== '' ? 'Renown ' + renown + ' · ' + roster.length + ' followers saved · ' + limit + ' suggested. ' : '')
        + 'Recruit during a respite. Renown 3, 6, 9 and 12 allow 1, 2, 3 and 4 followers. You can override these suggestions.');
      const fields = {};
      function field(parent, key, label, type = 'text', fallback = '') {
        const wrap = el(parent, 'label', label);
        const input = fields[key] = el(wrap, type === 'textarea' ? 'textarea' : 'input');
        if (type !== 'textarea') input.type = type;
        input.value = f[key] ?? fallback;
        input.maxLength = ['role','name','ancestry'].includes(key) ? 100 : 4000;
        return input;
      }
      const top = el(dialog, 'div', null, 'f-grid');
      field(top, 'name', 'Name');
      const ancestry = field(top, 'ancestry', 'Ancestry');
      const opts = el(dialog, 'datalist');
      opts.id = 'f-ancestries';
      ancestry.setAttribute('list', opts.id);
      rules.ancestries.forEach(a => el(opts, 'option').value = a.name);
      let photo = f.photo || '';
      const media = el(dialog, 'div', null, 'f-row');
      const preview = el(media, 'div');
      portrait(preview, photo, () => fields.name.value);
      const file = el(el(media, 'label', 'Portrait'), 'input');
      file.type = 'file';
      file.accept = 'image/*';
      button(media, 'Remove image', () => { photo = ''; file.value = ''; preview.replaceChildren(); });
      file.onchange = async () => {
        const source = file.files[0];
        if (!source) return;
        save.disabled = true;
        error.textContent = '';
        try {
          const bitmap = await createImageBitmap(source);
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 384 / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          photo = canvas.toDataURL('image/jpeg', 0.8);
          preview.replaceChildren();
          portrait(preview, photo, () => fields.name.value);
        } catch (_) { error.textContent = 'Choose a readable image.'; }
        finally { save.disabled = false; }
      };
      field(dialog, 'bio', 'About', 'textarea');
      el(dialog, 'h3', 'Role presets');
      const presets = el(dialog, 'div', null, 'f-grid');
      const role = field(dialog, 'role', 'Role', 'text', 'Artisan');
      const hint = el(dialog, 'small');
      const numbers = el(dialog, 'div', null, 'f-stats');
      stats.forEach(key => field(numbers, key, key, 'number', ['Might','Reason'].includes(key) ? 1 : 0));
      const skills = field(dialog, 'skills', 'Skills · separate with commas');
      const advice = el(dialog, 'small');
      const picks = el(dialog, 'div', null, 'f-grid');
      const more = el(dialog, 'details');
      el(more, 'summary', 'All skills');
      const other = el(more, 'div', null, 'f-grid');
      const languages = field(dialog, 'languages', 'Languages · Caelian and two others', 'text', 'Caelian');
      const langs = el(dialog, 'details');
      el(langs, 'summary', 'Choose languages');
      const langGrid = el(langs, 'div', null, 'f-grid');
      function choices(parent, options, input) {
        parent.replaceChildren();
        for (const item of options) {
          const key = item.name;
          const b = button(parent, key, () => {
            const set = new Set(entries(input.value));
            if (!set.delete(key)) set.add(key);
            input.value = [...set].join(', ');
            sync();
          });
          b.title = item.description || '';
          b.setAttribute('aria-pressed', entries(input.value).includes(key));
        }
      }
      function sync() {
        const known = entries(skills.value);
        const tongues = entries(languages.value);
        const group = role.value === 'Sage' ? 'Lore' : role.value === 'Artisan' ? 'Crafting' : '';
        hint.textContent = group ? 'Choose four ' + group + ' skills. Work at the stronghold or project site with materials, once per day.'
          : role.value === 'Retainer' ? 'Usually one retainer per hero. Use their monster stat block below. Ask the Director about project rolls.'
          : 'Custom role. Choose any skills or languages that suit this follower.';
        const matching = rules.skills.filter(s => s.list === group && known.includes(s.name)).length;
        advice.textContent = group ? matching + ' of 4 ' + group + ' skills · ' + tongues.length + ' of 3 languages'
          + (tongues.includes('Caelian') ? '' : ' · Caelian suggested') : '';
        choices(picks, rules.skills.filter(s => s.list === group), skills);
        choices(other, rules.skills.filter(s => s.list !== group), skills);
        choices(langGrid, rules.languages, languages);
        for (const b of presets.children) {
          const matches = stats.every(k => Number(fields[k].value) === Number(k === b.dataset.stat || k === 'Reason'));
          b.setAttribute('aria-pressed', b.dataset.role === role.value && (!b.dataset.stat || matches));
        }
      }
      for (const [type, key] of [['Artisan','Might'],['Artisan','Agility'],['Sage','Intuition'],['Retainer','']]) {
        const b = button(presets, type, () => {
          role.value = type;
          extra.open = type === 'Retainer';
          if (key) stats.forEach(k => fields[k].value = Number(k === key || k === 'Reason'));
          sync();
        });
        b.dataset.role = type;
        b.dataset.stat = key;
        el(b, 'small', key ? key + ' + Reason' : 'Combat companion');
      }
      [role, skills, languages, ...stats.map(k => fields[k])].forEach(input => input.oninput = sync);
      sync();
      const extra = el(dialog, 'details');
      el(extra, 'summary', 'Retainer stat block');
      const block = el(extra, 'div', null, 'f-grid');
      for (const key of ['Level', 'Combat role', 'Size', 'Speed', 'Stamina', 'Stability', 'Free strike', 'Movement', 'Immunity', 'Weakness', 'Keywords']) {
        field(block, key.replace(' ', ''), key);
      }
      field(extra, 'combat', 'Traits, signature attack and other abilities', 'textarea');
      extra.open = role.value === 'Retainer';
      const error = el(dialog, 'p');
      error.setAttribute('role', 'alert');
      const actions = el(dialog, 'div', null, 'f-actions');
      button(actions, 'Cancel', () => roster.length ? list() : dialog.close());
      async function commit(remove) {
        if (actions.inert) return;
        if (!remove && !fields.name.value.trim()) { fields.name.focus(); error.textContent = 'Give your follower a name.'; return; }
        if (remove && !confirm('Remove ' + f.name + '?')) return;
        actions.inert = true;
        try {
          const values = Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value]));
          const result = await api({ ...values, photo, id: f.id || '', version: f.version || '', character: owner, action: remove ? 'follower_delete' : 'follower_save' });
          roster = roster.filter(x => x.id !== f.id);
          if (!remove) roster.push(result.follower);
          onChange();
          if (dialog.open && seq === request) {
            if (onSaved && !remove) {
              dialog.close();
              onSaved(result.follower);
            } else list();
          }
        } catch (e) { error.textContent = e.message; actions.inert = false; }
      }
      if (f.id) button(actions, 'Delete', () => commit(true));
      const save = button(actions, 'Save follower', () => commit(false), 'f-primary');
    }
    if (roster.length) list();
    else build();
  }
  return { open };
};
