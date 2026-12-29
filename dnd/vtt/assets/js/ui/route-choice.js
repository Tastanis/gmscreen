// One cancellable dialog for a single 3D walk. A route that takes time to
// find cannot take the place of a button the player was about to press.
export function chooseRoute({ title, subtitle, actions, search, left, preview, current, documentRef=document }) {
  return new Promise(resolve => {
    const doc=documentRef, win=doc.defaultView, previous=doc.activeElement;
    const panel=doc.createElement('dialog');
    panel.className='vtt-route-choice';
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-label',title);
    const append=(parent,tag,text,cls='')=>{
      const node=doc.createElement(tag);
      node.textContent=text;
      if(cls)node.className=cls;
      parent.append(node);
      return node;
    };
    append(panel,'strong',title);
    append(panel,'p',subtitle);
    let done=false, ready=false, showing=null, timer;
    const clear=()=>{
      showing=null;
      try { preview(null); } catch { /* The scene may have been closed. */ }
    };
    const finish=action=>{
      if(done)return;
      done=true;
      win.clearInterval(timer);
      win.removeEventListener('keydown',key,true);
      win.removeEventListener('pagehide',cancel);
      clear();
      if(panel.open)panel.close();
      panel.remove();
      if(previous?.isConnected)previous.focus?.({preventScroll:true});
      resolve(action);
    };
    const cancel=()=>finish(null);
    const key=event=>{
      if(event.key==='Escape'){
        event.preventDefault();
        event.stopImmediatePropagation();
        cancel();
        return;
      }
      if(event.key==='ArrowUp'||event.key==='ArrowDown'){
        const list=[...panel.querySelectorAll('button:not(:disabled)')];
        const i=list.indexOf(doc.activeElement);
        event.preventDefault();
        list[(i+(event.key==='ArrowDown'?1:-1)+list.length)%list.length]?.focus();
      }
      // Board movement bindings must not see keys meant for the dialog.
      event.stopPropagation();
    };
    const button=(action,holder=null)=>{
      const el=holder||append(panel,'button','');
      el.type='button';
      el.disabled=false;
      el.dataset.route=action.id;
      if(action.squeeze)el.dataset.squeezeRate=String(action.squeeze.costMultiplier||1);
      el.replaceChildren();
      append(el,'span',action.label);
      if(Number.isFinite(action.cost)){
        const n=Math.round(action.cost*10)/10;
        const over=Number.isFinite(left)&&n>left;
        append(el,'b',n+' movement',over?'over':'');
        if(over)append(el,'small',left+' remaining · '+(Math.round((n-left)*10)/10)+' over');
      }
      if(action.note)append(el,'small',action.note);
      // Opening a menu and finding a detour do not say which route
      // the user means. A stationary pointer can already be over a new
      // button. Wait for deliberate pointer motion or keyboard focus.
      const show=()=>{
        if(!ready||done||showing===action)return;
        if(doc.activeElement!==el){el.focus({preventScroll:true});return;}
        showing=action;
        preview(action);
      };
      el.addEventListener('pointermove',show);
      el.addEventListener('focus',show);
      el.addEventListener('click',()=>finish(current()?action:null));
      return el;
    };
    let pending;
    const drawSearch=()=>{
      pending=append(panel,'button','Checking other routes…');
      pending.disabled=true;
      pending.className='pending';
      pending.setAttribute('aria-live','polite');
    };
    if(search)drawSearch();
    for(const action of actions)button(action);
    const close=append(panel,'button','Cancel');
    close.type='button';
    close.dataset.route='cancel';
    close.addEventListener('click',cancel);
    close.addEventListener('focus',clear);
    close.addEventListener('pointerenter',()=>close.focus({preventScroll:true}));
    panel.addEventListener('cancel',cancel);
    panel.addEventListener('close',cancel);
    panel.addEventListener('click',e=>{
      const r=panel.getBoundingClientRect();
      if(e.target===panel&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))cancel();
    });
    doc.body.append(panel);
    // Never make an override or a fall the default Enter action.
    const safe=panel.querySelector('button[data-route="climb"],button[data-route="down"],button[data-route="open"]');
    (safe||close).autofocus=true;
    panel.showModal();
    ready=true;
    const main=actions.find(a=>['squeeze','open','over','climb','down','fall'].includes(a.id));
    if(main){showing=main;preview(main);}
    win.addEventListener('keydown',key,true);
    win.addEventListener('pagehide',cancel);
    timer=win.setInterval(()=>{if(!current()||!panel.isConnected)cancel();},250);
    if(search)Promise.resolve().then(()=>search(()=>done||!current())).catch(error=>{
      console.warn('[VTT 3D] Could not finish route search',error);
      return null;
    }).then(action=>{
      if(done)return;
      if(!action){
        pending.textContent=actions.some(a=>a.id==='squeeze')?'No route at full size':'No clear walking route found';
        return;
      }
      pending.className='';
      button(action,pending);
      if(!showing&&!main){showing=action;preview(action);}
    });
  });
}
