import {resolvePlacementLinkedProfileId} from '../state/normalize/map-levels.js';

// Use the same projected PC as Follow and the read-only player preview. Null is
// deliberate (hidden or ambiguous), so never substitute another copy by name.
export function playerViewpoints({ isGM, user, sceneConfig, placements = [] }) {
  const id = String(user?.name || '').trim().toLowerCase();
  if (isGM || !id) return [];
  const assigned = sceneConfig?.pcTokenAssociations?.[id];
  const visible = p => p && !p.hidden && !p.isHidden && !p.flags?.hidden && !p.metadata?.testDummy;
  if (assigned !== undefined) {
    const pc = assigned && placements.find(p => p.id === assigned);
    return visible(pc) ? [pc] : [];
  }
  // Older snapshots can lack associations. Respect explicit links first,
  // then the configured roster's display names, including multi-word names.
  const linked = [], named = [];
  for (const p of placements) {
    if (!visible(p)) continue;
    const legacy = String(p.characterProfileId || '').trim().toLowerCase();
    if ((legacy || resolvePlacementLinkedProfileId(p)) !== id) continue;
    const meta = p.metadata ?? p.meta;
    const explicit = legacy || p.profileId || meta?.profileId;
    (explicit ? linked : named).push(p);
  }
  return linked.length ? linked : named;
}

export function isAlwaysVisibleAlly(token) {
  return token?.primaryPc===true||Boolean(resolvePlacementLinkedProfileId(token))||Boolean(token?.visionOwners?.length);
}
export function resolveVisionToken(placements,{isGM=false,userId='',selectedIds=[],followId=null,lastId=null}={}) {
  const selected=selectedIds.length===1?placements.find(p=>p.id===selectedIds[0]):null;
  const owns=p=>p && (p.id===followId||p.visionOwners?.includes(String(userId).toLowerCase()));
  if(isGM)return selected;
  if(owns(selected))return selected;
  const last=placements.find(p=>p.id===lastId);
  if(owns(last))return last;
  return placements.find(p=>p.id===followId)||placements.find(owns)||null;
}
