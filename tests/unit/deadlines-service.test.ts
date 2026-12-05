import { Database } from '../../backend/database/db';
import { DeadlineService } from '../../backend/modules/deadlines/deadlines.service';
import { AuditService } from '../../backend/services/audit.service';

describe('DeadlineService Unit Tests', () => {
  const userId = 'user-test-123';
  const otherUserId = 'user-test-999';
  const appId = 'app-test-123';
  const otherUserAppId = 'app-test-other';

  beforeAll(async () => {
    await Database.initSchema();

    // Clean up test tables
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM deadlines');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');

    // Create test users
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)`,
      [userId, 'user1@example.com', 'hash1', 'Test User 1']
    );
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)`,
      [otherUserId, 'user2@example.com', 'hash2', 'Test User 2']
    );

    // Create test applications
    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [appId, userId, 'Company A', 'Frontend Dev']
    );
    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [otherUserAppId, otherUserId, 'Company B', 'Backend Dev']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  it('should create a deadline for an owned application', async () => {
    const refDate = new Date('2026-10-07T12:00:00.000Z');
    const dueAt = '2026-10-08T15:00:00.000Z'; // Tomorrow

    const deadline = await DeadlineService.createDeadline(
      userId,
      {
        applicationId: appId,
        deadlineType: 'OA',
        dueAt,
        description: 'Complete HackerRank',
      },
      refDate
    );

    expect(deadline.id).toBeDefined();
    expect(deadline.userId).toBe(userId);
    expect(deadline.applicationId).toBe(appId);
    expect(deadline.deadlineType).toBe('OA');
    expect(deadline.timeframe).toBe('TOMORROW');
    expect(deadline.description).toBe('Complete HackerRank');

    // Verify audit log creation
    const auditLogs = await Database.query(
      `SELECT * FROM audit_logs WHERE entity_id = ? AND action = 'CREATE'`,
      [deadline.id]
    );
    expect(auditLogs.length).toBe(1);
    expect(auditLogs[0].entity_name).toBe('Deadline');
  });

  it('rolls back the deadline when its audit write fails', async () => {
    const auditSpy = jest.spyOn(AuditService, 'logInTransaction').mockImplementationOnce(() => {
      throw new Error('Simulated deadline audit failure');
    });

    try {
      await expect(DeadlineService.createDeadline(userId, {
        applicationId: appId,
        deadlineType: 'INTERVIEW',
        dueAt: '2026-10-20T15:00:00.000Z',
        description: 'Should not persist',
      })).rejects.toThrow('Simulated deadline audit failure');

      expect(await Database.queryOne(
        'SELECT id FROM deadlines WHERE description = ?',
        ['Should not persist']
      )).toBeNull();
      expect(await Database.queryOne(
        "SELECT id FROM audit_logs WHERE entity_name = 'Deadline' AND new_value LIKE '%Should not persist%'"
      )).toBeNull();
    } finally {
      auditSpy.mockRestore();
    }
  });

  it('should REJECT creating a deadline for non-existent application', async () => {
    await expect(
      DeadlineService.createDeadline(userId, {
        applicationId: 'non-existent-app',
        deadlineType: 'OA',
        dueAt: '2026-10-15T23:59:00Z',
      })
    ).rejects.toThrow('Associated application not found or unauthorized access.');
  });

  it('should REJECT creating a deadline for another user application', async () => {
    await expect(
      DeadlineService.createDeadline(userId, {
        applicationId: otherUserAppId,
        deadlineType: 'INTERVIEW',
        dueAt: '2026-10-15T23:59:00Z',
      })
    ).rejects.toThrow('Associated application not found or unauthorized access.');
  });

  it('should fetch deadlines for authenticated user only', async () => {
    const res = await DeadlineService.getDeadlines(userId);
    expect(res.data.length).toBeGreaterThanOrEqual(1);
    expect(res.data.every((d) => d.userId === userId)).toBe(true);

    const otherRes = await DeadlineService.getDeadlines(otherUserId);
    expect(otherRes.data.length).toBe(0);
  });

  it('should filter deadlines by calculated timeframe', async () => {
    const refDate = new Date('2026-10-07T12:00:00.000Z');

    // Add overdue deadline
    await DeadlineService.createDeadline(
      userId,
      {
        applicationId: appId,
        deadlineType: 'APPLICATION',
        dueAt: '2026-10-06T12:00:00.000Z', // Past date
      },
      refDate
    );

    const overdueRes = await DeadlineService.getDeadlines(userId, { timeframe: 'overdue' }, refDate);
    expect(overdueRes.data.length).toBe(1);
    expect(overdueRes.data[0].timeframe).toBe('OVERDUE');

    const tomorrowRes = await DeadlineService.getDeadlines(userId, { timeframe: 'tomorrow' }, refDate);
    expect(tomorrowRes.data.length).toBe(1);
    expect(tomorrowRes.data[0].timeframe).toBe('TOMORROW');
  });

  it('should get deadline by ID for owner and reject for unauthorized user', async () => {
    const refDate = new Date('2026-10-07T12:00:00.000Z');
    const created = await DeadlineService.createDeadline(
      userId,
      {
        applicationId: appId,
        deadlineType: 'DOCUMENT',
        dueAt: '2026-10-14T10:00:00.000Z',
      },
      refDate
    );

    const fetched = await DeadlineService.getDeadlineById(userId, created.id, refDate);
    expect(fetched.id).toBe(created.id);

    await expect(DeadlineService.getDeadlineById(otherUserId, created.id, refDate)).rejects.toThrow(
      'Deadline not found.'
    );
  });
});
