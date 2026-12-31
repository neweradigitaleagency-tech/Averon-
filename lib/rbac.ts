import type { ManagerDelegatedPermissions, Role, StaffTask, TeamConversation } from '@/types/averon';

export type Permission =
  | 'dashboard:view_own'
  | 'tasks:view_assigned'
  | 'tasks:view_all'
  | 'tasks:update_own_status'
  | 'tasks:submit_report'
  | 'tasks:create'
  | 'tasks:edit'
  | 'tasks:assign'
  | 'tasks:delete'
  | 'tasks:approve_completion'
  | 'tasks:comment'
  | 'event_info:view'
  | 'event_settings:manage'
  | 'spaces:view'
  | 'spaces:manage'
  | 'spaces:assign'
  | 'issues:report'
  | 'issues:manage'
  | 'communication:direct'
  | 'communication:group'
  | 'communication:management'
  | 'announcements:view'
  | 'announcements:mark_read'
  | 'announcements:publish'
  | 'announcements:edit'
  | 'announcements:delete'
  | 'staff_profile:view_edit_own'
  | 'staff_management:manage'
  | 'cashier:operate'
  | 'bartender:operate'
  | 'financial_reports:view'
  | 'inventory:manage'
  | 'organization:manage'
  | 'delegation:manage';

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  owner: new Set<Permission>([
    'dashboard:view_own',
    'tasks:view_assigned',
    'tasks:view_all',
    'tasks:update_own_status',
    'tasks:submit_report',
    'tasks:create',
    'tasks:edit',
    'tasks:assign',
    'tasks:delete',
    'tasks:approve_completion',
    'tasks:comment',
    'event_info:view',
    'event_settings:manage',
    'spaces:view',
    'spaces:manage',
    'spaces:assign',
    'issues:report',
    'issues:manage',
    'communication:direct',
    'communication:group',
    'communication:management',
    'announcements:view',
    'announcements:mark_read',
    'announcements:publish',
    'announcements:edit',
    'announcements:delete',
    'staff_profile:view_edit_own',
    'staff_management:manage',
    'cashier:operate',
    'bartender:operate',
    'financial_reports:view',
    'inventory:manage',
    'organization:manage',
    'delegation:manage',
  ]),
  manager: new Set<Permission>([
    'dashboard:view_own',
    'tasks:view_assigned',
    'tasks:view_all',
    'tasks:update_own_status',
    'tasks:submit_report',
    'tasks:create',
    'tasks:edit',
    'tasks:assign',
    'tasks:delete',
    'tasks:approve_completion',
    'tasks:comment',
    'event_info:view',
    'spaces:view',
    'issues:report',
    'issues:manage',
    'communication:direct',
    'communication:group',
    'communication:management',
    'announcements:view',
    'announcements:mark_read',
    'announcements:publish',
    'announcements:edit',
    'staff_profile:view_edit_own',
    'staff_management:manage',
    'financial_reports:view',
    'inventory:manage',
  ]),
  cashier: new Set<Permission>([
    'dashboard:view_own',
    'event_info:view',
    'spaces:view',
    'announcements:view',
    'announcements:mark_read',
    'staff_profile:view_edit_own',
    'issues:report',
    'communication:direct',
    'cashier:operate',
  ]),
  bartender: new Set<Permission>([
    'dashboard:view_own',
    'event_info:view',
    'spaces:view',
    'announcements:view',
    'announcements:mark_read',
    'staff_profile:view_edit_own',
    'issues:report',
    'communication:direct',
    'bartender:operate',
  ]),
  staff: new Set<Permission>([
    'dashboard:view_own',
    'tasks:view_assigned',
    'tasks:update_own_status',
    'tasks:submit_report',
    'tasks:comment',
    'event_info:view',
    'spaces:view',
    'issues:report',
    'communication:direct',
    'communication:group',
    'announcements:view',
    'announcements:mark_read',
    'staff_profile:view_edit_own',
  ]),
};

export function hasPermission(
  role: Role,
  permission: Permission,
  delegation?: ManagerDelegatedPermissions
): boolean {
  if (ROLE_PERMISSIONS[role]?.has(permission)) return true;
  if (role === 'manager' && delegation) {
    if (permission === 'spaces:assign' && delegation.canManageSpaceAssignments) return true;
    if (permission === 'spaces:manage' && delegation.canEditEventSpaces) return true;
  }
  return false;
}

export function canStaffModifyTask(
  role: Role,
  memberId: string,
  task: StaffTask | undefined
): { allowed: boolean; reason?: string } {
  if (!task) {
    return { allowed: false, reason: 'Task not found.' };
  }
  if (!hasPermission(role, 'tasks:update_own_status')) {
    return { allowed: false, reason: 'Role is not authorized to update task status.' };
  }
  if (role === 'staff' && !task.assignedToIds.includes(memberId)) {
    return {
      allowed: false,
      reason: 'Access denied: you can only update tasks assigned to you.',
    };
  }
  if (task.status === 'Cancelled' && role === 'staff') {
    return { allowed: false, reason: 'Cancelled tasks cannot be updated.' };
  }
  return { allowed: true };
}

export function canAccessConversation(
  role: Role,
  memberId: string,
  conversation: TeamConversation
): boolean {
  if (conversation.type === 'management') {
    return role === 'owner' || role === 'manager';
  }
  if (role === 'owner') return true;
  return conversation.participantIds.includes(memberId);
}
