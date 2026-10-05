import {
  APPLICATION_STATUSES,
  VALID_STATUS_TRANSITIONS,
  isValidStatusTransition,
  ApplicationStatus,
} from '../../backend/config/constants';
import {
  createApplicationSchema,
  updateApplicationSchema,
  updateStatusSchema,
} from '../../backend/modules/applications/applications.validation';

describe('Unit Tests: Application Status State Machine & Validations', () => {
  describe('Status State Machine (isValidStatusTransition)', () => {
    it('should allow valid progression transitions', () => {
      expect(isValidStatusTransition('SAVED', 'APPLYING')).toBe(true);
      expect(isValidStatusTransition('SAVED', 'APPLIED')).toBe(true);
      expect(isValidStatusTransition('APPLYING', 'APPLIED')).toBe(true);
      expect(isValidStatusTransition('APPLIED', 'OA')).toBe(true);
      expect(isValidStatusTransition('APPLIED', 'TECHNICAL_INTERVIEW')).toBe(true);
      expect(isValidStatusTransition('APPLIED', 'HR_INTERVIEW')).toBe(true);
      expect(isValidStatusTransition('APPLIED', 'OFFER')).toBe(true);
      expect(isValidStatusTransition('OA', 'TECHNICAL_INTERVIEW')).toBe(true);
      expect(isValidStatusTransition('TECHNICAL_INTERVIEW', 'HR_INTERVIEW')).toBe(true);
      expect(isValidStatusTransition('HR_INTERVIEW', 'OFFER')).toBe(true);
    });

    it('should allow transition to terminal states (REJECTED, WITHDRAWN, EXPIRED) from non-terminal states', () => {
      const nonTerminalStatuses: ApplicationStatus[] = [
        'SAVED',
        'APPLYING',
        'APPLIED',
        'OA',
        'TECHNICAL_INTERVIEW',
        'HR_INTERVIEW',
      ];

      for (const status of nonTerminalStatuses) {
        expect(isValidStatusTransition(status, 'REJECTED')).toBe(true);
        expect(isValidStatusTransition(status, 'WITHDRAWN')).toBe(true);
        expect(isValidStatusTransition(status, 'EXPIRED')).toBe(true);
      }
    });

    it('should allow OFFER status to transition to WITHDRAWN', () => {
      expect(isValidStatusTransition('OFFER', 'WITHDRAWN')).toBe(true);
    });

    it('should allow transition to the same status (no-op)', () => {
      for (const status of APPLICATION_STATUSES) {
        expect(isValidStatusTransition(status, status)).toBe(true);
      }
    });

    it('should REJECT invalid skip transitions or backward transitions', () => {
      expect(isValidStatusTransition('SAVED', 'OA')).toBe(false);
      expect(isValidStatusTransition('SAVED', 'TECHNICAL_INTERVIEW')).toBe(false);
      expect(isValidStatusTransition('SAVED', 'OFFER')).toBe(false);
      expect(isValidStatusTransition('OFFER', 'APPLIED')).toBe(false);
      expect(isValidStatusTransition('HR_INTERVIEW', 'SAVED')).toBe(false);
    });

    it('should REJECT transitions out of terminal states (REJECTED, WITHDRAWN, EXPIRED)', () => {
      const terminalStatuses: ApplicationStatus[] = ['REJECTED', 'WITHDRAWN', 'EXPIRED'];
      const targetStatuses: ApplicationStatus[] = [
        'SAVED',
        'APPLYING',
        'APPLIED',
        'OA',
        'TECHNICAL_INTERVIEW',
        'HR_INTERVIEW',
        'OFFER',
      ];

      for (const term of terminalStatuses) {
        for (const target of targetStatuses) {
          expect(isValidStatusTransition(term, target)).toBe(false);
        }
      }
    });
  });

  describe('Zod Validation Schemas', () => {
    it('should validate valid createApplicationSchema payload', () => {
      const validPayload = {
        companyName: 'Acme Corp',
        roleTitle: 'Software Engineer',
        location: 'New York, NY',
        workMode: 'REMOTE',
        employmentType: 'FULL_TIME',
        jobUrl: 'https://example.com/job/123',
        sourceType: 'USER_PROVIDED',
        status: 'SAVED',
      };

      const result = createApplicationSchema.safeParse(validPayload);
      expect(result.success).toBe(true);
    });

    it('should reject createApplicationSchema payload missing companyName or roleTitle', () => {
      const invalidPayload = {
        companyName: '',
        roleTitle: 'Software Engineer',
      };

      const result = createApplicationSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should reject invalid status value in updateStatusSchema', () => {
      const invalidPayload = { status: 'INVALID_STATUS' };
      const result = updateStatusSchema.safeParse(invalidPayload);
      expect(result.success).toBe(false);
    });

    it('should accept valid status values in updateStatusSchema', () => {
      for (const status of APPLICATION_STATUSES) {
        const result = updateStatusSchema.safeParse({ status });
        expect(result.success).toBe(true);
      }
    });
  });
});
