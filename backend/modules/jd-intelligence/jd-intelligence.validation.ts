import { z } from 'zod';
import {
  REQUIREMENT_CATEGORIES,
  REQUIREMENT_OPERATORS,
  PROVENANCE_TYPES,
  isValidCategoryOperator,
  RequirementCategory,
  RequirementOperator,
} from '../../config/constants';

export const extractRequirementsSchema = z.object({
  jobDescriptionText: z
    .string({
      message: 'jobDescriptionText must be a string.',
    })
    .min(10, 'jobDescriptionText must be at least 10 characters long.')
    .max(100000, 'jobDescriptionText cannot exceed 100,000 characters.'),
});

export type ExtractRequirementsInput = z.infer<typeof extractRequirementsSchema>;

export const confirmedRequirementItemSchema = z
  .object({
    reqCategory: z.enum(REQUIREMENT_CATEGORIES, {
      message: 'Invalid requirement category.',
    }),
    reqValue: z
      .string({
        message: 'reqValue must be a string.',
      })
      .min(1, 'reqValue cannot be empty.'),
    operator: z
      .enum(REQUIREMENT_OPERATORS, {
        message: 'Invalid requirement operator.',
      })
      .optional()
      .default('EXACT_MATCH'),
    isMandatory: z.boolean().optional().default(true),
    sourceType: z
      .enum([
        PROVENANCE_TYPES.USER_PROVIDED,
        PROVENANCE_TYPES.SOURCE_PROVIDED,
        PROVENANCE_TYPES.AI_EXTRACTED,
        PROVENANCE_TYPES.SYSTEM_CALCULATED,
        PROVENANCE_TYPES.UNKNOWN,
      ])
      .optional(),
    source_type: z.string().optional(),
    sourceUrl: z.string().url('sourceUrl must be a valid URL string.').nullable().optional(),
    humanVerified: z.boolean().optional(),
    human_verified: z.boolean().optional(),
    userId: z.string().optional(),
    id: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const op = data.operator || 'EXACT_MATCH';
    if (!isValidCategoryOperator(data.reqCategory as RequirementCategory, op as RequirementOperator)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Incompatible category '${data.reqCategory}' and operator '${op}'.`,
        path: ['operator'],
      });
    }
  });

export const confirmRequirementsSchema = z.object({
  confirmedRequirements: z.array(confirmedRequirementItemSchema, {
    message: 'confirmedRequirements must be an array.',
  }),
});

export type ConfirmRequirementsInput = z.infer<typeof confirmRequirementsSchema>;
export type ConfirmedRequirementItem = z.infer<typeof confirmedRequirementItemSchema>;
export type ConfirmedRequirementInput = z.input<typeof confirmedRequirementItemSchema>;
