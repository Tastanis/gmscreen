const closed = 'ashgrave-hatch-lid-closed';
const stowed = 'ashgrave-hatch-lid-stowed';

export function lidState(walls) {
  if (!walls?.roofs?.some(r => r.id === 'ashgrave-understreet-deck')) throw Error('Select Ashgrave Manor on the Table.');
  const lids = walls.roofs.filter(r => [closed, stowed].includes(r.id));
  if (lids.length !== 1) throw Error('The sewer hatch could not be identified.');
  return lids[0].id === stowed;
}

export function changeLid(walls, open) {
  if (lidState(walls) === open) return null;
  return {...walls, roofs: walls.roofs.map(roof => {
    if (![closed, stowed].includes(roof.id)) return roof;
    return {...roof, id: open ? stowed : closed, points: roof.points.map(p => ({...p, x:p.x+(open?1:-1)}))};
  })};
}
