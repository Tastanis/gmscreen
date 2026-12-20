import { readyOffers, offerKey, changeReadyOffer } from './automation-trigger-ready.js';

const prefix = /^Judgment\s*[-–—]\s*(?:Wrath:\s*)?/i;
const fixes = {
  'Stop Shift': 'Cancel this adjacent shift. The creature has speed 0 for the rest of this turn. Resolve Cal’s melee free strike and check any hazards already applied.',
  'Bane Power Roll': 'Recalculate this roll with one additional bane using the same dice. Check the tier, damage and conditions already applied.',
  'Reduce Potency': 'Lower this single-target potency by 1. Check only the effect caused by this ability on this target.',
};
const idOf = a => a._stableActionId || a.id;
const label = a => a.name.replace(prefix,'').trim();

export function judgmentTray(rows, ready) {
  const options = rows.filter(a=>prefix.test(a.name) && a.automation?.cards?.some(c=>c.type==='trigger'));
  if(options.length<2)return rows;
  const active = options.find(a=>ready.includes(idOf(a)));
  const first = options[0];
  const menu = {...first,name:'Judgment',cost:'',trigger:'Choose one response per triggering effect.',
    _stableActionId:'judgment-menu',_injectedTriggerId:active ? idOf(active) : '',
    description:options.map(a=>label(a)+' · '+(a.cost||'Free')+' — '+(a.description||a.trigger)).join('<br><br>'),
    _judgment:options};
  return rows.filter(a=>a===first || !options.includes(a)).map(a=>a===first?menu:a);
}

// Remove only alternatives to the exact same event in the same confirmed claim.
// A later roll by the same actor (even with the same ability) must remain available.
export function claimJudgment(target, abilityId, key, chosen, siblings) {
  const patch=changeReadyOffer(target,{abilityId,key});
  const group=chosen.undoGroup || chosen.payload?.undoGroup;
  if(!patch || !group || !siblings?.includes(abilityId))return patch;
  const actor=x=>x.payload?.actorId || x.payload?.sourceId || x.offerSource;
  if(!actor(chosen))return patch;
  for(const other of siblings) {
    if(other===abilityId)continue;
    for(const offer of readyOffers({...target,...patch},other)){
      if((offer.undoGroup || offer.payload?.undoGroup)!==group || actor(offer)!==actor(chosen))continue;
      Object.assign(patch,changeReadyOffer({...target,...patch},{abilityId:other,key:offerKey(offer)}));
    }
  }
  return patch;
}

export function chooseJudgment(menu,token) {
  const ready=token.readyTriggerAbilities || [];
  const options=menu._judgment, hasPending=options.some(a=>ready.includes(idOf(a)));
  return new Promise(resolve=>{
    const box=document.createElement('dialog');
    box.className='vtt-judgment';
    box.setAttribute('aria-label','Judgment');
    const heading=document.createElement('h3');heading.textContent='Judgment';box.append(heading);
    const help=document.createElement('p');
    help.textContent=hasPending?'Choose one response. Ready options are marked.':'No pending event. Resolve a missed opportunity by hand with the GM.';
    box.append(help);
    let answer=null;
    for(const a of options){
      const live=ready.includes(idOf(a)), button=document.createElement('button');
      const title=document.createElement('strong'),line=document.createElement('small');
      title.textContent=(live?'● Ready · ':'')+label(a)+' · '+(a.cost||'Free');
      line.textContent=fixes[label(a)] || a.trigger || '';
      button.append(title,line);button.disabled=hasPending&&!live;
      button.onclick=()=>{answer={action:a,triggerId:live?idOf(a):'',review:fixes[label(a)],siblings:options.map(idOf)};box.close()};
      box.append(button);
    }
    const cancel=document.createElement('button');cancel.textContent='Cancel';cancel.onclick=()=>box.close();box.append(cancel);
    box.onclose=()=>{box.remove();resolve(answer)};
    document.body.append(box);box.showModal();
  });
}

export function judgmentQuestion(offer,rule) {
  const p=offer.payload||{};
  const parts=[p.actorName||p.sourceName,p.actionName||p.abilityName,p.targetName||p.targetNames?.join(', ')];
  if(Number.isFinite(p.rollTotal))parts.push('Roll '+p.rollTotal+(p.tier?' · '+p.tier:''));
  if(p.attribute)parts.push([p.attribute,p.level].filter(Boolean).join(' '));
  if(p.from&&p.to)parts.push('Shift ('+p.from.column+', '+p.from.row+') → ('+p.to.column+', '+p.to.row+')');
  return [parts.filter(Boolean).join(' · '),rule,'Approve 1 Wrath? Apply the correction at the table after the reaction is confirmed.'].filter(Boolean).join('\n\n');
}
