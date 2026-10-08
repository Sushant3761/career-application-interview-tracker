import { z } from 'zod';
import {
  REQUIREMENT_CATEGORIES,
  REQUIREMENT_OPERATORS,
  PROVENANCE_TYPES,
  isValidCategoryOperator,
  RequirementCategory,
  RequirementOperator,
} from '../../config/constants';

export const createRequirementSchema = z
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
      .optional()
      .default(PROVENANCE_TYPES.USER_PROVIDED),
    sourceUrl: z.string().url('sourceUrl must be a valid URL string.').nullable().optional(),
    humanVerified: z.boolean().optional(),
  })
  .refine(
    (data) => {
      const op = data.operator || 'EXACT_MATCH';
      return isValidCategoryOperator(data.reqCategory as RequirementCategory, op as RequirementOperator);
    },
    (data) => ({
      message: `Incompatible category '${data.reqCategory}' and operator '${data.operator}'.`,
      path: ['operator'],
    })
  );

export const updateRequirementSchema = z
  .object({
    reqCategory: z.enum(REQUIREMENT_CATEGORIES).optional(),
    reqValue: z.string().min(1).optional(),
    operator: z.enum(REQUIREMENT_OPERATORS).optional(),
    isMandatory: z.boolean().optional(),
    sourceType: z
      .enum([
        PROVENANCE_TYPES.USER_PROVIDED,
        PROVENANCE_TYPES.SOURCE_PROVIDED,
        PROVENANCE_TYPES.AI_EXTRACTED,
        PROVENANCE_TYPES.SYSTEM_CALCULATED,
        PROVENANCE_TYPES.UNKNOWN,
      ])
      .optional(),
    sourceUrl: z.string().url().nullable().optional(),
    humanVerified: z.boolean().optional(),
  })
  .refine(
    (data) => {
      if (data.reqCategory && data.operator) {
        return isValidCategoryOperator(data.reqCategory as RequirementCategory, data.operator as RequirementOperator);
      }
      return true;
    },
    (data) => ({
      message: `Incompatible category '${data.reqCategory}' and operator '${data.operator}'.`,
      path: ['operator'],
    })
  );
