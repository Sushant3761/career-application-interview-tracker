import {
  extractRequirementsSchema,
  confirmRequirementsSchema,
  confirmedRequirementItemSchema,
} from '../../backend/modules/jd-intelligence/jd-intelligence.validation';

describe('Unit Tests: JD Intelligence Zod Validation Schemas', () => {
  describe('extractRequirementsSchema', () => {
    it('should validate valid jobDescriptionText', () => {
      const validPayload = {
        jobDescriptionText: 'We are seeking a Software Engineer with B.Tech and Python skills.',
      };
      const parsed = extractRequirementsSchema.parse(validPayload);
      expect(parsed.jobDescriptionText).toBe(validPayload.jobDescriptionText);
    });

    it('should reject payload missing jobDescriptionText', () => {
      expect(() => extractRequirementsSchema.parse({})).toThrow();
    });

    it('should reject jobDescriptionText shorter than 10 characters', () => {
      expect(() => extractRequirementsSchema.parse({ jobDescriptionText: 'short' })).toThrow();
    });

    it('should reject non-string jobDescriptionText', () => {
      expect(() => extractRequirementsSchema.parse({ jobDescriptionText: 12345 })).toThrow();
      expect(() => extractRequirementsSchema.parse({ jobDescriptionText: null })).toThrow();
    });

    it('should reject jobDescriptionText exceeding maximum length', () => {
      const longText = 'a'.repeat(100001);
      expect(() => extractRequirementsSchema.parse({ jobDescriptionText: longText })).toThrow();
    });
  });

  describe('confirmedRequirementItemSchema & confirmRequirementsSchema', () => {
    it('should validate valid confirmed requirement items', () => {
      const validPayload = {
        confirmedRequirements: [
          {
            reqCategory: 'DEGREE',
            reqValue: 'B.Tech',
            operator: 'CONTAINS',
            isMandatory: true,
          },
          {
            reqCategory: 'MIN_CGPA',
            reqValue: '7.5',
            operator: 'MINIMUM',
            isMandatory: true,
          },
        ],
      };
      const parsed = confirmRequirementsSchema.parse(validPayload);
      expect(parsed.confirmedRequirements).toHaveLength(2);
      expect(parsed.confirmedRequirements[0].reqCategory).toBe('DEGREE');
      expect(parsed.confirmedRequirements[0].operator).toBe('CONTAINS');
    });

    it('should apply defaults for operator and isMandatory', () => {
      const item = {
        reqCategory: 'DEGREE',
        reqValue: 'B.Tech',
      };
      const parsed = confirmedRequirementItemSchema.parse(item);
      expect(parsed.operator).toBe('EXACT_MATCH');
      expect(parsed.isMandatory).toBe(true);
    });

    it('should validate empty confirmedRequirements array', () => {
      const parsed = confirmRequirementsSchema.parse({ confirmedRequirements: [] });
      expect(parsed.confirmedRequirements).toEqual([]);
    });

    it('should reject missing confirmedRequirements', () => {
      expect(() => confirmRequirementsSchema.parse({})).toThrow();
    });

    it('should reject non-array confirmedRequirements', () => {
      expect(() => confirmRequirementsSchema.parse({ confirmedRequirements: 'not-an-array' })).toThrow();
    });

    it('should reject invalid requirement category', () => {
      const payload = {
        confirmedRequirements: [
          {
            reqCategory: 'INVALID_CATEGORY',
            reqValue: 'Test',
          },
        ],
      };
      expect(() => confirmRequirementsSchema.parse(payload)).toThrow();
    });

    it('should reject empty reqValue', () => {
      const payload = {
        confirmedRequirements: [
          {
            reqCategory: 'DEGREE',
            reqValue: '',
          },
        ],
      };
      expect(() => confirmRequirementsSchema.parse(payload)).toThrow();
    });

    it('should reject incompatible category and operator via superRefine', () => {
      // MIN_CGPA is incompatible with CONTAINS
      const payload = {
        confirmedRequirements: [
          {
            reqCategory: 'MIN_CGPA',
            reqValue: '8.0',
            operator: 'CONTAINS',
          },
        ],
      };
      expect(() => confirmRequirementsSchema.parse(payload)).toThrow(
        /Incompatible category 'MIN_CGPA' and operator 'CONTAINS'/
      );
    });

    it('should reject DEGREE with MINIMUM operator', () => {
      const payload = {
        confirmedRequirements: [
          {
            reqCategory: 'DEGREE',
            reqValue: 'B.Tech',
            operator: 'MINIMUM',
          },
        ],
      };
      expect(() => confirmRequirementsSchema.parse(payload)).toThrow(
        /Incompatible category 'DEGREE' and operator 'MINIMUM'/
      );
    });

    it('should safely accept client-supplied server-controlled keys for stripping/overwriting', () => {
      const payload = {
        confirmedRequirements: [
          {
            reqCategory: 'SKILL',
            reqValue: 'TypeScript',
            operator: 'CONTAINS',
            userId: 'spoofed-user-id',
            humanVerified: false,
            sourceType: 'USER_PROVIDED',
          },
        ],
      };
      const parsed = confirmRequirementsSchema.parse(payload);
      expect(parsed.confirmedRequirements[0].reqValue).toBe('TypeScript');
    });
  });
});
