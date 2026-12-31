import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canAccessConversation, canStaffModifyTask, hasPermission } from '../../lib/rbac.ts';

const delegation = {
  canManageSpaceAssignments: true,
  canEditEventSpaces: false,
  canManageStaffCategories: false,
  canApproveTasks: false,
};

test('manager delegation only unlocks the delegated space permissions', () => {
  assert.equal(hasPermission('manager', 'spaces:assign'), false);
  assert.equal(hasPermission('manager', 'spaces:assign', delegation), true);
  assert.equal(hasPermission('manager', 'spaces:manage', delegation), false);
  assert.equal(hasPermission('owner', 'spaces:manage'), true);
  assert.equal(hasPermission('cashier', 'cashier:operate'), true);
  assert.equal(hasPermission('manager', 'cashier:operate'), false);
});

test('staff can only modify their own tasks and never cancel them', () => {
  const task = { id: 't1', assignedToIds: ['staff-1'], status: 'Pending' };
  assert.equal(canStaffModifyTask('staff', 'staff-1', task).allowed, true);
  assert.equal(canStaffModifyTask('staff', 'staff-2', task).allowed, false);
  const cancelled = { ...task, status: 'Cancelled' };
  assert.equal(canStaffModifyTask('staff', 'staff-1', cancelled).allowed, false);
  assert.equal(canStaffModifyTask('manager', 'anyone', cancelled).allowed, true);
});

test('management conversations are owner/manager only', () => {
  const conv = { type: 'management', participantIds: ['staff-1'] };
  assert.equal(canAccessConversation('staff', 'staff-1', conv), false);
  assert.equal(canAccessConversation('manager', 'mgr-1', conv), true);
  assert.equal(canAccessConversation('owner', 'own-1', conv), true);
  const group = { type: 'group', participantIds: ['staff-1'] };
  assert.equal(canAccessConversation('staff', 'staff-1', group), true);
  assert.equal(canAccessConversation('staff', 'staff-2', group), false);
});
