/* An opened portrait belongs to the Table, so closing the roster does not
   clear the picture or remove its drag handlers. A standalone page uses a dialog. */
(() => {
  'use strict';
  async function chat() {
    if (window.dashboardChat) return window.dashboardChat;
    const popup = window.Table?.poppedWindow?.('chat');
    if (popup?.dashboardChat) return popup.dashboardChat;
    const win = window.TableApps?.openChat?.();
    const frame = win?.content.querySelector('iframe');
    if (!frame) throw Error('Drag the portrait to your open Chat window.');
    if (!frame.contentWindow.dashboardChat) {
      await new Promise((resolve, reject) => {
        const fail = () => {
          frame.removeEventListener('load', loaded);
          reject(Error('Chat is still loading. Try again.'));
        };
        const timer = setTimeout(fail, 10000);
        const loaded = () => { clearTimeout(timer); resolve(); };
        frame.addEventListener('load', loaded, { once: true });
      });
    }
    const panel = frame.contentWindow?.dashboardChat;
    if (!panel?.sendPortrait) throw Error('Reopen Chat to share a picture.');
    return panel;
  }

  function fill(host, photo, name) {
    const figure = document.createElement('figure');
    figure.className = 'follower-picture';
    const image = document.createElement('img');
    image.src = photo;
    image.alt = name;
    image.draggable = true;
    image.title = 'Drag this portrait into chat';
    const filename = (name.replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'Follower') + '.jpg';
    image.ondragstart = event => {
      const drag = event.dataTransfer;
      if (!drag) return;
      drag.effectAllowed = 'copy';
      drag.setData('text/uri-list', photo);
      drag.setData('text/plain', photo);
      drag.setData('DownloadURL', 'image/jpeg:' + filename + ':' + photo);
    };
    const footer = document.createElement('figcaption');
    const hint = document.createElement('span');
    hint.setAttribute('role', 'status');
    hint.textContent = 'Drag into chat';
    const download = document.createElement('a');
    download.href = photo;
    download.download = filename;
    download.textContent = 'Save';
    download.title = 'Save portrait as a JPEG';
    const send = document.createElement('button');
    send.type = 'button';
    send.textContent = 'Send to chat';
    send.onclick = async () => {
      send.disabled = true;
      hint.textContent = 'Sending…';
      try {
        const panel = await chat();
        await panel.sendPortrait(photo);
        hint.textContent = 'Sent to chat';
      } catch (error) {
        hint.textContent = error.message || 'Could not share portrait.';
      } finally { send.disabled = false; }
    };
    footer.append(hint, download, send);
    figure.append(image, footer);
    host.replaceChildren(figure);
  }

  window.showFollowerPortrait = (photo, name) => {
    if (!photo.startsWith('data:image/jpeg;base64,')) return;
    if (window.Table) {
      const display = w => {
        w.node.querySelector('.bar .title').textContent = name;
        w.node.querySelector('[data-b="pop"]')?.remove();
        fill(w.content, photo, name);
      };
      window.Table.openWindow({
        id: 'follower-portrait', app: 'follower-portrait', title: 'Follower portrait',
        transient: true, size: [360, 468],
        icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        build: (_, w) => display(w), onReopen: display,
      });
      return;
    }

    const dialog = document.createElement('dialog');
    dialog.className = 'follower-preview';
    dialog.setAttribute('aria-label', name + ' portrait');
    const title = document.createElement('header');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    close.onclick = () => dialog.close();
    title.append(name, close);
    fill(dialog, photo, name);
    dialog.prepend(title);
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  };
})();
