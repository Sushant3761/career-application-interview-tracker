import { Job, EligibilityStatus, ApplicationStatus, CompensationStatus, WorkplaceType } from '../models/job';
import { UserPreferences } from '../config';
import { logger } from '../utils/logger';

export class FilteringService {
  constructor(private preferences: UserPreferences) {}

  public evaluateJob(job: Job): EligibilityStatus {
    const rejectionReasons: string[] = [];
    const reviewReasons: string[] = [];

    // 1. Internship / Employment Type Filter
    const empTypeLower = (job.employment_type || '').toLowerCase();
    const isInternship =
      empTypeLower.includes('intern') ||
      empTypeLower.includes('co-op') ||
      job.title.toLowerCase().includes('intern') ||
      job.title.toLowerCase().includes('co-op');

    if (!isInternship) {
      rejectionReasons.push(`Employment type '${job.employment_type}' is not an internship`);
    }

    // 2. Target Role Filter
    const titleLower = job.title.toLowerCase();
    const matchesTargetRole = this.preferences.targetRoles.some((role) => {
      const roleLower = role.toLowerCase();
      // Match key terms or exact phrase
      if (titleLower.includes(roleLower)) return true;
      // Generic software engineering / sde / developer intern keywords
      if (
        (titleLower.includes('software') || titleLower.includes('sde') || titleLower.includes('developer') || titleLower.includes('ai') || titleLower.includes('ml')) &&
        (titleLower.includes('intern') || titleLower.includes('co-op'))
      ) {
        return true;
      }
      return false;
    });

    if (!matchesTargetRole) {
      rejectionReasons.push(`Job title '${job.title}' does not match target roles`);
    }

    // 3. Location & Remote Eligibility Filter
    const locLower = (job.location || '').toLowerCase();
    const isRemote =
      job.workplace_type === WorkplaceType.REMOTE ||
      locLower.includes('remote') ||
      locLower.includes('anywhere') ||
      locLower.includes('work from home');

    const matchesLocation = this.preferences.allowedLocations.some((allowedLoc) => {
      const allowedLower = allowedLoc.toLowerCase();
      if (locLower.includes(allowedLower)) return true;
      if (isRemote && this.preferences.allowRemoteIndia && (allowedLower === 'india' || allowedLower === 'remote')) {
        return true;
      }
      return false;
    });

    if (!matchesLocation && !isRemote) {
      rejectionReasons.push(`Location '${job.location}' does not match allowed locations`);
    }

    // 4. Graduation / Batch Filter
    const targetYear = this.preferences.targetGraduationYear; // e.g. 2028
    const descriptionLower = (job.description || '').toLowerCase();
    
    // Search for explicit graduation year mentions in description
    const yearRegex = /class of\s*(20\d\d)|graduat(?:ing|e|ion)?\s*(?:in|by|around)?\s*(20\d\d)|batch\s*(?:of)?\s*(20\d\d)/gi;
    const yearMatches = Array.from(descriptionLower.matchAll(yearRegex));

    let batchSpecifiedInListing = false;
    let batchIsEligible = false;

    if (yearMatches.length > 0) {
      batchSpecifiedInListing = true;
      const foundYears = yearMatches.map((m) => parseInt(m[1] || m[2] || m[3], 10));
      if (foundYears.includes(targetYear)) {
        batchIsEligible = true;
      } else {
        batchIsEligible = false;
        rejectionReasons.push(`Listing explicitly requires graduation year [${foundYears.join(', ')}], which does not include ${targetYear}`);
      }
    } else {
      // Missing explicit batch info
      if (this.preferences.allowUnknownGraduationForReview) {
        reviewReasons.push(`Graduation/batch requirement not explicitly stated in listing (targeting ${targetYear})`);
      }
    }

    // 5. Compensation Filter
    if (this.preferences.requirePaid && job.compensation_status === CompensationStatus.UNPAID) {
      rejectionReasons.push('Listing is explicitly unpaid, but paid internships are required');
    } else if (job.compensation_status === CompensationStatus.UNKNOWN) {
      if (this.preferences.allowUnknownCompensationForReview) {
        reviewReasons.push('Compensation details not explicitly stated in listing');
      }
    }

    // Assign final statuses
    job.rejection_reasons = rejectionReasons;
    job.review_reasons = reviewReasons;

    if (rejectionReasons.length > 0) {
      job.eligibility_status = EligibilityStatus.INELIGIBLE;
      job.application_status = ApplicationStatus.INELIGIBLE;
    } else if (reviewReasons.length > 0) {
      job.eligibility_status = EligibilityStatus.NEEDS_REVIEW;
      job.application_status = ApplicationStatus.NEEDS_REVIEW;
    } else {
      job.eligibility_status = EligibilityStatus.ELIGIBLE;
      // Application status remains JOB_VERIFIED or SOURCE_VERIFIED until queued
    }

    logger.debug(`Evaluated job [${job.company}] ${job.title}: ${job.eligibility_status}`);
    return job.eligibility_status;
  }
}
