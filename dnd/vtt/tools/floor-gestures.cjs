'use strict';
const assert = require('node:assert/strict');

// The original picture fixture defines logical stairs, but nothing to pick
// at their upper end. Supply a 3D landing ending at the existing cutout.
async function addBalcony(request, origin, sceneId, snapshot) {
  const roof = { id: 'landing', kind: 'floor', levelId: 'test-upper', height: 1,
    points: [{x: 1, y: 5}, {x: 6, y: 5}, {x: 6, y: 7}, {x: 1, y: 7}] };
  const reply = await request.post(origin + '/dnd/vtt/api/v2/commands.php', {data: {
    type: 'environment.set', sceneId, operationId: 'stairs-landing',
    baseRevision: snapshot.revision, entityRevision: snapshot.state.sceneConfig[sceneId]._revision,
    payload: {field: 'walls', expectedRevision: 0, value: {version: 1, nodes: [], segments: [], roofs: [roof]}}
  }});
  assert.equal(reply.status(), 200, await reply.text());
}

// Frame the starting area so the toolbar cannot intercept a drag on the first row.
async function frameStairs(page) {
  await page.waitForFunction(() => window.vtt3dRenderer?.ready && window.vtt3dBridge?.getContext()?.sceneId);
  await page.evaluate(() => window.vtt3dRenderer.setCameraState({ position: [6, 20, 8], target: [6, 0, 3] }));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
}

async function dragToCell(page, token, column, row) {
  await token.hover();
  const {x, y, width, height} = await token.boundingBox();
  const point = await page.evaluate(({column, row}) => {
    const view = window.vtt3dRenderer.view;
    const canvas = view.renderer.domElement.getBoundingClientRect();
    const q = view.project({ x: column + 0.5, y: row + 0.5, z: row === 5 && column < 6 ? 1 : 0 });
    return { x: canvas.left + q.x, y: canvas.top + q.y };
  }, {column, row});
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  try {
    await page.mouse.move(point.x, point.y, { steps: 16 });
    const held = await page.evaluate(() => window.vtt3dRenderer.held);
    assert.deepEqual(held && [held.x, held.y], [column + 0.5, row + 0.5], '3D preview must point to the intended square');
  } finally {
    await page.mouse.up();
  }
  const question = page.locator('.vtt-move-question:visible');
  if (await question.count()) throw new Error('Unexpected prompt: ' + await question.innerText());
}

module.exports = { frameStairs, dragToCell, addBalcony };
