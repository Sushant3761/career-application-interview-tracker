import { z } from 'zod';
import { APPLICATION_STATUSES, PROVENANCE_TYPES } from '../../config/constants';

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const createApplicationSchema = z.object({
  companyName: z.string().min(1, 'Company name is required.'),
  roleTitle: z.string().min(1, 'Role title is required.'),
  location: z.string().nullable().optional(),
  workMode: z.enum(['ON_SITE', 'HYBRID', 'REMOTE', 'UNKNOWN']).optional(),
  employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'UNKNOWN']).optional(),
  jobUrl: z.string().nullable().optional(),
  applicationUrl: z.string().nullable().optional(),
  sourceType: z.enum([
    PROVENANCE_TYPES.USER_PROVIDED,
    PROVENANCE_TYPES.SOURCE_PROVIDED,
    PROVENANCE_TYPES.AI_EXTRACTED,
    PROVENANCE_TYPES.SYSTEM_CALCULATED,
    PROVENANCE_TYPES.UNKNOWN,
  ]).optional(),
  dateSaved: z.string().regex(dateRegex, 'Date saved must be YYYY-MM-DD format').nullable().optional(),
  dateApplied: z.string().regex(dateRegex, 'Date applied must be YYYY-MM-DD format').nullable().optional(),
  deadline: z.string().regex(dateRegex, 'Deadline must be YYYY-MM-DD format').nullable().optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  notes: z.string().nullable().optional(),
  referralInfo: z.string().nullable().optional(),
  resumeVersionId: z.string().nullable().optional(),
});

export const updateApplicationSchema = z.object({
  companyName: z.string().min(1, 'Company name cannot be empty.').optional(),
  roleTitle: z.string().min(1, 'Role title cannot be empty.').optional(),
  location: z.string().nullable().optional(),
  workMode: z.enum(['ON_SITE', 'HYBRID', 'REMOTE', 'UNKNOWN']).optional(),
  employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'UNKNOWN']).optional(),
  jobUrl: z.string().nullable().optional(),
  applicationUrl: z.string().nullable().optional(),
  sourceType: z.enum([
    PROVENANCE_TYPES.USER_PROVIDED,
    PROVENANCE_TYPES.SOURCE_PROVIDED,
    PROVENANCE_TYPES.AI_EXTRACTED,
    PROVENANCE_TYPES.SYSTEM_CALCULATED,
    PROVENANCE_TYPES.UNKNOWN,
  ]).optional(),
  dateSaved: z.string().regex(dateRegex, 'Date saved must be YYYY-MM-DD format').nullable().optional(),
  dateApplied: z.string().regex(dateRegex, 'Date applied must be YYYY-MM-DD format').nullable().optional(),
  deadline: z.string().regex(dateRegex, 'Deadline must be YYYY-MM-DD format').nullable().optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  notes: z.string().nullable().optional(),
  referralInfo: z.string().nullable().optional(),
  resumeVersionId: z.string().nullable().optional(),
});

export const updateStatusSchema = z.object({
  status: z.enum(APPLICATION_STATUSES, {
    message: 'Invalid application status value.',
  }),
});
