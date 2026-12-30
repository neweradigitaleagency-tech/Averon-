-- ============================================================================
-- Averon Staff Module — PostgreSQL Row Level Security (RLS) Policy Blueprint
-- ============================================================================
-- Apply these policies when connecting Averon to PostgreSQL / Supabase.
-- Enforcement principle:
--   "Management assigns and supervises. Staff executes and reports."
-- ============================================================================

-- Helper functions expected from auth/session claims:
--   auth.uid() -> authenticated user UUID
--   current_user_role(org_id) -> 'owner' | 'manager' | 'cashier' | 'bartender' | 'staff'
--   is_assigned_to_event(event_id) -> boolean

ALTER TABLE staff_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcement_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. STAFF TASKS
-- Staff can ONLY SELECT tasks belonging to their event AND assigned to them.
CREATE POLICY staff_tasks_select_own ON staff_tasks
  FOR SELECT
  USING (
    is_assigned_to_event(event_id)
    AND (
      current_user_role(organization_id) IN ('owner', 'manager')
      OR auth.uid() = ANY(assigned_to_ids)
    )
  );

-- Only Owner / Manager can INSERT (create/assign) tasks. Staff is strictly blocked.
CREATE POLICY staff_tasks_insert_management ON staff_tasks
  FOR INSERT
  WITH CHECK (
    current_user_role(organization_id) IN ('owner', 'manager')
  );

-- Staff can ONLY update execution status fields on tasks assigned to them.
-- Server-side trigger/API must further restrict columns to (status, started_at, completed_at, approval_status).
CREATE POLICY staff_tasks_update_own_status ON staff_tasks
  FOR UPDATE
  USING (
    is_assigned_to_event(event_id)
    AND (
      current_user_role(organization_id) IN ('owner', 'manager')
      OR (
        current_user_role(organization_id) = 'staff'
        AND auth.uid() = ANY(assigned_to_ids)
        AND status <> 'Cancelled'
      )
    )
  );

-- Only Owner / Manager can DELETE tasks.
CREATE POLICY staff_tasks_delete_management ON staff_tasks
  FOR DELETE
  USING (
    current_user_role(organization_id) IN ('owner', 'manager')
  );

-- 2. TASK REPORTS (Problem reports & assistance requests)
CREATE POLICY task_reports_select ON task_reports
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM staff_tasks t
      WHERE t.id = task_reports.task_id
        AND is_assigned_to_event(t.event_id)
        AND (
          current_user_role(t.organization_id) IN ('owner', 'manager')
          OR auth.uid() = ANY(t.assigned_to_ids)
        )
    )
  );

CREATE POLICY task_reports_insert_assigned ON task_reports
  FOR INSERT
  WITH CHECK (
    reported_by_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM staff_tasks t
      WHERE t.id = task_reports.task_id
        AND is_assigned_to_event(t.event_id)
        AND (
          current_user_role(t.organization_id) IN ('owner', 'manager')
          OR auth.uid() = ANY(t.assigned_to_ids)
        )
    )
  );

-- 3. EVENT ANNOUNCEMENTS
CREATE POLICY announcements_select_event ON event_announcements
  FOR SELECT
  USING (is_assigned_to_event(event_id));

CREATE POLICY announcements_write_management ON event_announcements
  FOR ALL
  USING (current_user_role(organization_id) IN ('owner', 'manager'))
  WITH CHECK (current_user_role(organization_id) IN ('owner', 'manager'));

-- Staff can mark announcements as read ONLY for their own user_id
CREATE POLICY announcement_reads_own ON announcement_reads
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- 4. AUDIT LOGS (Append-only for authorized actors; read-only for Owner/Manager)
CREATE POLICY audit_logs_read_management ON audit_logs
  FOR SELECT
  USING (current_user_role(organization_id) IN ('owner', 'manager'));
