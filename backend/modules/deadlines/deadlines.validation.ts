import { z } from 'zod';
import { DEADLINE_TYPES, DEADLINE_STATUSES, PROVENANCE_TYPES } from '../../config/constants';

export const createDeadlineSchema = z.object({
  applicationId: z.string({
    message: 'applicationId must be a string.',
  }).min(1, 'applicationId is required.'),
  deadlineType: z.enum(DEADLINE_TYPES, {
    message: 'deadlineType must be one of: APPLICATION, OA, INTERVIEW, DOCUMENT.',
  }),
  dueAt: z
    .string({
      message: 'dueAt timestamp must be a string.',
    })
    .min(1, 'dueAt timestamp is required.')
    .refine((val) => {
      // Reject vague words like "tomorrow", "soon", "next week"
      if (['tomorrow', 'soon', 'next week', 'today', 'yesterday'].includes(val.toLowerCase().trim())) {
        return false;
      }
      const parsed = new Date(val);
      return !isNaN(parsed.getTime());
    }, {
      message: 'dueAt must be a valid ISO 8601 date/time string (e.g. 2026-10-15T23:59:00Z). Vague expressions like "tomorrow" are forbidden.',
    }),
  description: z.string().max(1000, 'Description cannot exceed 1000 characters.').nullable().optional(),
  status: z.enum(DEADLINE_STATUSES, {
    message: 'Invalid deadline status.',
  }).optional(),
  sourceType: z
    .enum([
      PROVENANCE_TYPES.USER_PROVIDED,
      PROVENANCE_TYPES.SOURCE_PROVIDED,
      PROVENANCE_TYPES.AI_EXTRACTED,
      PROVENANCE_TYPES.SYSTEM_CALCULATED,
      PROVENANCE_TYPES.UNKNOWN,
    ], {
      message: 'Invalid sourceType provenance value.',
    })
    .optional(),
});

export const getDeadlinesQuerySchema = z.object({
  timeframe: z
    .enum([
      'today',
      'tomorrow',
      'next_3_days',
      'next_7_days',
      'later',
      'overdue',
      'TODAY',
      'TOMORROW',
      'NEXT_3_DAYS',
      'NEXT_7_DAYS',
      'LATER',
      'OVERDUE',
    ])
    .optional(),
  applicationId: z.string().optional(),
  type: z.enum(DEADLINE_TYPES).optional(),
  deadlineType: z.enum(DEADLINE_TYPES).optional(),
  status: z.enum(DEADLINE_STATUSES).optional(),
  sortBy: z.enum(['dueAt', 'createdAt', 'due_at', 'created_at']).optional(),
  order: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
  page: z.union([z.string(), z.number()]).optional(),
  limit: z.union([z.string(), z.number()]).optional(),
});
