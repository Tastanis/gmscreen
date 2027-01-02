import { planLevel } from './level-up.mjs';

const $ = s=>document.querySelector(s);
const esc = s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const linkKey=new URL(location.href).searchParams.get('advance') || document.body.dataset.account;
const character=document.body.dataset.advanceId || linkKey;
const back='../?character='+encodeURIComponent(linkKey);
const root=$('.workbench');
root.className='advancement';
$('h1').textContent='Level up';
const picks={};
const home='<a href="'+esc(back)+'">← Character sheet</a>';
const fail=e=>{root.innerHTML=home+'<p role="alert">'+esc(e.message)+'</p><button id="reload">Reload</button>';$('#reload').onclick=()=>location.reload()};
const detail=x=>x.text?'<details><summary>'+esc(x.name)+'</summary><p>'+esc(x.text)+'</p></details>':'<p>'+esc(x.name)+'</p>';
async function start(){
  const [loaded,db]=await Promise.all([
    fetch('../handler.php?action=load&character='+encodeURIComponent(character),{cache:'no-store'}).then(r=>r.json()),
    fetch('rules.json?v='+document.body.dataset.build).then(r=>r.json())
  ]);
  if(!loaded.success)throw Error(loaded.error || 'Could not read the sheet.');
  const sheet=loaded.data,h=sheet.hero;
  function render(){
    const plan=planLevel(db,sheet,picks);
    root.innerHTML=home+'<h2>'+esc(h.name)+' · '+esc(h.xp)+' XP</h2>';
    if(!plan){root.innerHTML+='<p>Level '+esc(h.level)+' is complete. '+(Number(h.level)<10?'Next level at '+Number(h.level)*16+' XP.':'Maximum level reached.')+'</p>';return}
    const {level,from,choices,complete,benefits,changes,manual}=plan;
    root.innerHTML+='<div class="eyebrow">'+esc(h.class)+' · Level '+from+' → '+level+'</div><h2>Choose your upgrades</h2>'+
      (choices.map((c,i)=>'<div class="review-box"><label>'+esc(c.label)+'<select id="pick'+i+'" data-choice="'+i+'"><option value="">Choose…</option>'+
        c.items.map(x=>'<option value="'+esc(x.id)+'" '+(c.current===x?'selected':'')+'>'+esc(x.name)+'</option>').join('')+
        '</select></label>'+(c.current?'<p>'+esc(c.current.text)+'</p>':'')+
        (c.items.length<=18?'<details><summary>Compare options</summary>'+c.items.map(detail).join('')+'</details>':'')+'</div>').join('')||'<p>No extra selections this level.</p>')+
      '<h2>Changes to your sheet</h2><div class="review-box">'+benefits.map(detail).join('')+'</div>'+
      (manual.length?'<label><input type="checkbox" id="manual"> I’ll handle these at the table</label><ul>'+manual.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'')+
      '<p>Keep your current equipment, custom actions and progress. Review feature-specific bonuses with the GM.</p>'+
      '<button id="commit" '+(!complete||manual.length?'disabled':'')+'>Apply level '+level+'</button> <span role="status" id="progress"></span>';
    for(const el of root.querySelectorAll('[data-choice]'))el.onchange=()=>{
      const i=Number(el.dataset.choice);picks[choices[i].id]=el.value;
      try{render();$('#pick'+i)?.focus({preventScroll:true})}catch(e){fail(e)}
    };
    if($('#manual'))$('#manual').onchange=()=>{$('#commit').disabled=!complete||!$('#manual').checked};
    $('#commit').onclick=async()=>{
      for(const el of root.querySelectorAll('button,select,input'))el.disabled=true;
      $('#progress').textContent='Saving level '+level+'…';
      try{
        const data=await fetch('../handler.php',{method:'POST',body:new URLSearchParams({
          action:'save-fields',character,baseRevision:String(loaded.revision),advanceFrom:String(from),
          operationId:globalThis.crypto?.randomUUID?.() || '',changes:JSON.stringify(changes)
        })}).then(r=>r.json());
        if(!data.success)throw Error(data.error||'Reload and check your sheet before trying again.');
        if(level<Number(h.level))location.reload();else location.replace(back);
      }catch(e){fail(e)}
    };
  }
  render();
}
start().catch(fail);
