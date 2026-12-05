import { APPLICATION_STATUSES, PROVENANCE_TYPES } from '../../config/constants';
import { Database } from '../../database/db';

export interface DashboardSummary {
  totalApplications: number;
  statusCounts: Record<string, number>;
  openDeadlines: number;
}

export class DashboardService {
  public static async getDashboard(userId: string) {
    const [applicationCount, statusRows, deadlineCount, upcomingDeadlines, recentActivity] =
      await Promise.all([
        Database.queryOne<{ total: number }>(
          'SELECT COUNT(*) AS total FROM applications WHERE user_id = ?',
          [userId]
        ),
        Database.query<{ status: string; count: number }>(
          'SELECT status, COUNT(*) AS count FROM applications WHERE user_id = ? GROUP BY status',
          [userId]
        ),
        Database.queryOne<{ total: number }>(
          "SELECT COUNT(*) AS total FROM deadlines WHERE user_id = ? AND status = 'PENDING'",
          [userId]
        ),
        Database.query(
          `SELECT d.id, d.application_id, d.deadline_type, d.due_at, d.description,
                  a.company_name, a.role_title
           FROM deadlines d
           INNER JOIN applications a
             ON a.id = d.application_id AND a.user_id = d.user_id
           WHERE d.user_id = ? AND d.status = 'PENDING' AND d.due_at >= CURRENT_TIMESTAMP
           ORDER BY d.due_at ASC LIMIT 5`,
          [userId]
        ),
        Database.query(
          `SELECT entity_name, entity_id, action, source_type, created_at
           FROM audit_logs WHERE user_id = ?
           ORDER BY created_at DESC, rowid DESC LIMIT 8`,
          [userId]
        ),
      ]);

    const statusCounts: Record<string, number> = Object.fromEntries(
      APPLICATION_STATUSES.map((status) => [status, 0])
    );
    for (const row of statusRows) {
      if (Object.prototype.hasOwnProperty.call(statusCounts, row.status)) {
        statusCounts[row.status] = Number(row.count);
      }
    }

    return {
      evaluatedAt: new Date().toISOString(),
      sourceType: PROVENANCE_TYPES.SYSTEM_CALCULATED,
      summary: {
        totalApplications: Number(applicationCount?.total ?? 0),
        statusCounts,
        openDeadlines: Number(deadlineCount?.total ?? 0),
      } satisfies DashboardSummary,
      upcomingDeadlines: upcomingDeadlines.map((row: any) => ({
        id: row.id,
        applicationId: row.application_id,
        companyName: row.company_name,
        roleTitle: row.role_title,
        deadlineType: row.deadline_type,
        dueAt: row.due_at,
        description: row.description ?? null,
      })),
      recentActivity: recentActivity.map((row: any) => ({
        entityName: row.entity_name,
        entityId: row.entity_id,
        action: row.action,
        sourceType: row.source_type,
        createdAt: row.created_at,
      })),
    };
  }
}
