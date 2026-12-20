import { CLASSES, STATS, abilityText, featureName, featureText } from './rules.mjs';
import { learnedAction, resourceAutomation } from './build-sheet.mjs';

const key = s => String(s || '').trim().toLowerCase();
const tags = s => key(s).replace(/[^a-z0-9]/g, '');
const escaped = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>');
const list = a => Array.isArray(a) ? a : [];
export function planLevel(db, sheet, picks = {}) {
  const h = sheet.hero, from = Number(h.advancedThrough ?? h.level), level = from + 1;
  const classId = Object.keys(CLASSES).find(k => key(CLASSES[k].name) === key(h.class));
  if (!(level <= Number(h.level) && level <= 10 && from >= 1 && Number(h.xp) >= 16 * from)) return null;
  if (!classId || !db[classId]) throw Error('Set your class on the hero sheet before choosing a level.');
  const heroClass = CLASSES[classId], catalog = db[classId], vitals = h.vitals || {};
  const features = list(sheet.features), actions = Object.values(sheet.actions || {}).flat().filter(Boolean);
  const has = (a) => actions.some(x => x.catalogId === a.id || x.id === a.id || key(x.name) === key(a.name));
  const trained = new Set(Object.keys(sheet.sidebar?.skills || {}).map(key));
  const stats = Object.fromEntries(STATS.map(s => [s, Number(h.stats?.[key(s)]) || 0]));
  const kit = db.kits.find(k => k.id === sheet.catalog?.kit || key(k.name) === key(h.kit?.name));
  const newFeatures = [], learned = [], changes = [], choices = [], benefits = [], manual = [];
  const change = (path,value) => changes.push({ path:path.split('.'),value });
  function choose(id,label,items) {
    if (!items.length) { manual.push(label + ' · review with the GM'); return null; }
    const current = picks[id] ? items.find(x=>x.id === picks[id]) : undefined;
    choices.push({id,label,items,current});
    return current;
  }
  const subs = list(catalog.subclasses);
  const track = subs.find(s=>[s.name,s.id].some(n=>tags(n)===tags(h.classTrack) || (tags(n).length>2 && tags(h.classTrack).includes(tags(n)))));
  const sub = track || (subs.some(s=>s.featuresByLevel?.some(t=>t.level===level && t.features.length))
    ? choose('track',heroClass.subclassLabel || 'Your specialization',subs.map(s=>({...s,text:s.description}))) : null);
  if (!track && sub && !h.classTrack) change('hero.classTrack',sub.name);
  const tiers = [...catalog.featuresByLevel,...list(sub?.featuresByLevel)];
  const base = catalog.featuresByLevel[0].features.find(x=>x.field==='Stamina')?.valuePerLevel || 0;
  let gain = base + ([4,7,10].includes(level) ? Number(kit?.stamina || 0) : 0);
  const add = a => {
    if (!a || has(a) || learned.some(x=>x.id===a.id)) return;
    learned.push(a); benefits.push({name:a.name,text:abilityText(a,{resource:heroClass.resource})});
  };
  function visit(f) {
    const label = featureName(f) || f.name || f.kind;
    if (f.kind === 'ClassAbilityChoice') {
      for (let n=0;n<(f.count || 1);n++) {
        const pool=catalog.abilities.filter(a=>a.cost===f.cost && (a.minLevel||1)<=Math.min(level,f.maxLevel||level) &&
          (a.minLevel||1)>=(f.minLevel||1) && !has(a) && !learned.some(x=>x.id===a.id));
        const selected=choose(f.id+'-'+n,f.cost==='signature'?'Signature ability':f.cost+' '+heroClass.resource+' ability',
          pool.map(a=>({id:a.id,name:a.name,text:abilityText(a,{resource:heroClass.resource}),a})));
        if (selected) add(selected.a);
      }
      return;
    }
    if (f.kind==='Choice') {
      const selected=choose(f.id,label,list(f.options).filter(o=>o.feature && (!o.feature.ability || !has(o.feature.ability)))
        .map(({feature:x})=>({
          id:x.ability?.id || x.id, name:x.ability?.name || featureName(x),
          text:x.ability ? abilityText(x.ability,{resource:heroClass.resource}) : featureText(x), feature:x,
        })));
      if (selected) visit(selected.feature);
      if ((f.count || 1)>1) manual.push(label+' · review further selections with the GM');
      return;
    }
    if (f.kind==='GrantAbility') return add(f.ability);
    if (f.kind==='Multiple') { list(f.features).forEach(visit); return; }
    if (f.kind==='CharacteristicBonus' && f.characteristic in stats) {
      const attr=f.characteristic, before=stats[attr];
      stats[attr]=Math.min(level>=10?5:level>=7?4:3, before+(f.value||1));
      if (stats[attr]>before) {
        change('hero.stats.'+key(attr),stats[attr]);
        benefits.push({name:attr+' '+before+' → '+stats[attr]});
      }
      return;
    }
    if (f.kind==='SkillChoice') {
      const skills=db.skills.filter(s=>!trained.has(key(s.name)) &&
        ((!f.options?.length && !f.listOptions?.length) || f.options?.includes(s.name) || f.listOptions?.includes(s.list)));
      const skill=choose(f.id,'New skill',skills.map(s=>({id:s.name,name:s.name,text:s.description,list:s.list})));
      if (skill) {
        trained.add(key(skill.name));
        change('sidebar.skills.'+skill.name,{level:'Trained',bonus:'',group:skill.list || ''});
      }
      return;
    }
    if (f.kind==='Perk') {
      const perks=db.perks.filter(p=>!features.some(v=>key(v.title)===key(p.name)) &&
        (!f.lists?.length || f.lists.includes(p.list)));
      const selected=choose(f.id,'New perk',perks.map(p=>({...p,text:p.description})));
      if (!selected) return;
      return visit({...selected,kind:'Text'});
    }
    if (f.kind==='Bonus' && f.field==='Stamina') gain+=Number(f.value||0);
    const text=featureText(f) || f.description || '';
    if (!text && !f.name) { manual.push(label+' · choose with the GM'); return; }
    if (features.some(v=>v.id==='builder-'+f.id || key(v.title)===key(label))) return;
    benefits.push({name:label,text});
    newFeatures.push({id:'builder-'+f.id,title:label,tags:[heroClass.name],text:escaped(text),useWhen:'',...(f.automation?{automation:f.automation}:{})});
  }
  for (const tier of tiers) if(tier.level===level) tier.features.forEach(visit);
  const maximum=Number(vitals.staminaMax);
  if (!(maximum>0)) throw Error('Set maximum Stamina on your sheet before applying the level.');
  if (gain>0) {
    change('hero.vitals.staminaMax',maximum+gain);
    if (Number(vitals.currentStamina)===maximum) change('hero.vitals.currentStamina',maximum+gain);
    if (kit?.stamina && [4,7,10].includes(level)) change('hero.kit.stamina',String(kit.stamina*Math.ceil(level/3)));
    benefits.unshift({name:'Maximum Stamina '+maximum+' → '+(maximum+gain),
      text:Number(vitals.currentStamina)===maximum?'At full Stamina, you stay full.':'Your current Stamina stays the same.'});
  }
  if (newFeatures.length) change('features',[...features.filter(x=>!x._fromCatalog),...newFeatures]);
  const groups = new Map();
  for (const a of learned) {
    const {group,value}=learnedAction(a,{stats,kit,classId,heroClass,level,grants:[]});
    if (!groups.has(group)) groups.set(group,[...list(sheet.actions?.[group])]);
    groups.get(group).push(value);
  }
  for(const [group,values] of groups)change('actions.'+group,values);
  // Carry forward only standard awards that actually change at this level.
  // Preserve custom amounts, extra rules, current resource and prompt settings.
  if (Array.isArray(h.resource?.automation?.rules) && !['null','conduit'].includes(classId)) {
    const awards = n => new Map(resourceAutomation({classId,level:n}).rules.map(r=>[r.id,r.effect.amount]));
    const prior=awards(from), next=awards(level);
    const aliases = {
      'elementalist-font-of-essence-damage':'elementalist-first-damage',
      'elementalist-turn-start-essence':'elementalist-turn',
      'talent-mind-recovery-forced-movement':'talent-force-moved',
      'talent-turn-start-clarity-roll':'talent-turn',
      'censor-turn-start-wrath':'censor-turn',
      'censor-wrath-beyond-wrath-judged-damage':'censor-damage-dealt',
      'insight-turn-start':'shadow-turn','insight-first-surge-damage':'shadow-surge-damage',
    };
    const asText=x=>typeof x==='object'?JSON.stringify(x):String(x);
    let changed=false;
    const rules=h.resource.automation.rules.map(r=>{
      const id=aliases[r.id]||r.id;
      if(!prior.has(id)||asText(prior.get(id))===asText(next.get(id)))return r;
      const amount=r.effect?.amount, was=prior.get(id), now=next.get(id);
      const same=asText(amount)===asText(was) || (typeof was==='object' &&
        (was.amount===amount || (was.dice && !was.bonus && (amount===was.dice || amount?.dice===was.dice&&!amount.bonus))));
      if(!same)return r;
      changed=true;
      return {...r,effect:{...r.effect,amount:typeof amount==='number'&&now.amount!=null?now.amount:now}};
    });
    if(changed){
      change('hero.resource.automation.rules',rules);
      benefits.push({name:heroClass.resource+' gains updated for level '+level});
    }
  }
  change('hero.advancedThrough',level);
  return {from,level,changes,choices,benefits,manual,complete:choices.every(c=>c.current)};
}
