import test from 'node:test';
import assert from 'node:assert/strict';
import { normalMovementDetail } from '../confirmed-movement.js';

test('normal hooks preserve floors and exclude undo, forced movement, patches, and recovery', () => {
  const before = { column: 2, row: 3, levelId: 'level-0' };
  const after = { column: 2, row: 5, levelId: 'upper' };
  const context = { source: 'acknowledgement', event: { type: 'placement.batchApplied', operationId:'accepted-walk',revision:12,payload: { movementKind: 'walk' } } };
  const detail = normalMovementDetail('scene', 'pc', before, after, context);
  assert.equal(detail.from.levelId, 'level-0');
  assert.equal(detail.to.levelId, 'upper');
  assert.equal(detail.kind, 'normal');
  assert.equal(detail.undoGroup, 'accepted-walk');
  assert.equal(normalMovementDetail('scene', 'pc', before, after, { ...context, event: { ...context.event, localUndoGroup: 'exact' } }).undoGroup, 'exact');
  assert.equal(detail.movementOperationId,'accepted-walk');assert.equal(detail.movementRevision,12);
  for (const type of ['token.moved', 'placement.batchApplied']) {
    for (const movementKind of ['undo', 'forced', 'teleport']) {
      assert.equal(normalMovementDetail('scene', 'pc', before, after, {
        ...context, event: { type, payload: { movementKind } },
      }), null);
    }
  }
  assert.equal(normalMovementDetail('scene', 'pc', before, after, { ...context, source: 'recovery' }), null);
  assert.equal(normalMovementDetail('scene', 'pc', before, after, { ...context, event: { type: 'placement.batchApplied', payload: {} } }), null);
  assert.equal(normalMovementDetail('scene', 'pc', before, before, context), null);
  assert.ok(normalMovementDetail('scene', 'pc', before, { ...before, levelId: 'upper' }, context));
});

test('acknowledged shifts preserve movement receipts with a non-normal trigger kind',()=>{
 const detail=normalMovementDetail('scene','pc',{column:0,row:0},{column:1,row:0},{source:'acknowledgement',event:{type:'token.moved',operationId:'shift-test',revision:2,payload:{movementKind:'shift'}}});
 assert.equal(detail.kind,'shift');assert.equal(detail.movementOperationId,'shift-test');
});
