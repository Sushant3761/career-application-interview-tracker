import { createDeadlineSchema, getDeadlinesQuerySchema } from '../../backend/modules/deadlines/deadlines.validation';

describe('Deadline Zod Validation Schemas', () => {
  describe('createDeadlineSchema', () => {
    it('should validate valid create payload', () => {
      const validPayload = {
        applicationId: 'app-uuid-1234',
        deadlineType: 'OA',
        dueAt: '2026-10-15T23:59:00.000Z',
        description: 'Complete HackerRank test',
      };
      const parsed = createDeadlineSchema.parse(validPayload);
      expect(parsed.applicationId).toBe('app-uuid-1234');
      expect(parsed.deadlineType).toBe('OA');
    });

    it('should reject payload missing applicationId', () => {
      const payload = {
        deadlineType: 'OA',
        dueAt: '2026-10-15T23:59:00.000Z',
      };
      expect(() => createDeadlineSchema.parse(payload)).toThrow();
    });

    it('should reject invalid deadlineType', () => {
      const payload = {
        applicationId: 'app-123',
        deadlineType: 'INVALID_TYPE',
        dueAt: '2026-10-15T23:59:00.000Z',
      };
      expect(() => createDeadlineSchema.parse(payload)).toThrow();
    });

    it('should reject vague timestamps like "tomorrow"', () => {
      const payload = {
        applicationId: 'app-123',
        deadlineType: 'OA',
        dueAt: 'tomorrow',
      };
      expect(() => createDeadlineSchema.parse(payload)).toThrow();
    });

    it('should reject non-date timestamps like "random_string"', () => {
      const payload = {
        applicationId: 'app-123',
        deadlineType: 'OA',
        dueAt: 'not-a-timestamp',
      };
      expect(() => createDeadlineSchema.parse(payload)).toThrow();
    });
  });

  describe('getDeadlinesQuerySchema', () => {
    it('should validate valid query params', () => {
      const query = {
        timeframe: 'today',
        type: 'INTERVIEW',
        sortBy: 'dueAt',
        order: 'asc',
      };
      const parsed = getDeadlinesQuerySchema.parse(query);
      expect(parsed.timeframe).toBe('today');
    });

    it('should reject invalid timeframe option', () => {
      const query = { timeframe: 'invalid_timeframe' };
      expect(() => getDeadlinesQuerySchema.parse(query)).toThrow();
    });
  });
});
