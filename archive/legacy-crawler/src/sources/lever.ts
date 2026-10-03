import axios, { AxiosInstance } from 'axios';
import { BaseJobSource } from './base';
import { ApprovedSource } from '../models/source';
import { Job, ApplicationStatus, EligibilityStatus, CompensationStatus, WorkplaceType } from '../models/job';
import { logger } from '../utils/logger';

export class LeverJobSource extends BaseJobSource {
  private client: AxiosInstance;

  constructor(config: ApprovedSource) {
    super(config);
    const baseURL = config.api_base_url || 'https://api.lever.co/v0/postings';
    this.client = axios.create({
      baseURL,
      timeout: 10000,
      headers: {
        'User-Agent': 'AutomaticJobApplicationBot/1.0 (Phase 1 Job Discovery)'
      }
    });
  }

  public async healthCheck(): Promise<boolean> {
    try {
      // Check health using first company or standard endpoint
      const companies = this.config.companies || ['cloudflare'];
      const response = await this.client.get(`/${companies[0]}?mode=json&limit=1`);
      return response.status === 200;
    } catch (err: any) {
      logger.warn(`Lever API health check failed: ${err.message}`);
      return false;
    }
  }

  public async fetchJobs(): Promise<any[]> {
    const rawPostings: any[] = [];
    const companies = this.config.companies || ['cloudflare'];

    for (const company of companies) {
      try {
        logger.info(`Fetching Lever postings for company: ${company}`);
        const postings = await this.fetchCompanyPostings(company);
        postings.forEach((p) => {
          rawPostings.push({ ...p, _company_slug: company });
        });
      } catch (err: any) {
        logger.error(`Error fetching Lever postings for ${company}`, { error: err.message });
      }
    }

    return rawPostings;
  }

  private async fetchCompanyPostings(company: string, retries = 2): Promise<any[]> {
    const url = `/${company}?mode=json`;
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
      try {
        const response = await this.client.get(url);
        if (Array.isArray(response.data)) {
          return response.data;
        }
        return [];
      } catch (err: any) {
        const isRateLimit = err.response && err.response.status === 429;
        if (isRateLimit && attempt <= retries) {
          const delay = attempt * 2000;
          logger.warn(`Rate limited by Lever for ${company}. Retrying in ${delay}ms...`);
          await new Promise((r) => setTimeout(r, delay));
        } else if (attempt <= retries) {
          logger.warn(`Attempt ${attempt} failed for ${company}: ${err.message}. Retrying...`);
          await new Promise((r) => setTimeout(r, 1000));
        } else {
          throw err;
        }
      }
    }
    return [];
  }

  public normalizeJob(raw: any): Job {
    const sourceJobId = raw.id || '';
    const company = raw._company_slug
      ? raw._company_slug.charAt(0).toUpperCase() + raw._company_slug.slice(1)
      : 'Unknown';
    const title = raw.text || 'Untitled Role';
    const description = raw.descriptionPlain || raw.description || '';
    
    // Categories
    const categories = raw.categories || {};
    const rawLocation = categories.location || (categories.allLocations ? categories.allLocations.join(', ') : 'Unspecified');
    const employmentType = categories.commitment || 'Unspecified';

    // Workplace type
    let workplaceType: WorkplaceType | string = WorkplaceType.UNKNOWN;
    const wpLower = (raw.workplaceType || '').toLowerCase();
    if (wpLower.includes('remote') || rawLocation.toLowerCase().includes('remote')) {
      workplaceType = WorkplaceType.REMOTE;
    } else if (wpLower.includes('hybrid')) {
      workplaceType = WorkplaceType.HYBRID;
    } else if (wpLower.includes('onsite') || wpLower.includes('on-site')) {
      workplaceType = WorkplaceType.ON_SITE;
    }

    // Compensation
    let compensation = 'Unstated';
    let compensationStatus = CompensationStatus.UNKNOWN;
    if (raw.salaryRange) {
      const { min, max, currency, interval } = raw.salaryRange;
      compensation = `${currency || '$'} ${min || 0} - ${max || 0} ${interval ? '/' + interval : ''}`;
      compensationStatus = CompensationStatus.PAID;
    } else if (description.toLowerCase().includes('stipend') || description.toLowerCase().includes('paid internship')) {
      compensation = 'Mentioned in description';
      compensationStatus = CompensationStatus.PAID;
    } else if (description.toLowerCase().includes('unpaid')) {
      compensation = 'Unpaid';
      compensationStatus = CompensationStatus.UNPAID;
    }

    const postedDate = raw.createdAt ? new Date(raw.createdAt).toISOString() : new Date().toISOString();
    const jobUrl = raw.hostedUrl || `https://jobs.lever.co/${raw._company_slug}/${sourceJobId}`;
    const applicationUrl = raw.applyUrl || `${jobUrl}/apply`;

    const now = new Date().toISOString();
    const fingerprint = `${this.config.id}:${sourceJobId}`;

    return {
      source: this.config.id,
      source_job_id: sourceJobId,
      company,
      title,
      description,
      location: rawLocation,
      workplace_type: workplaceType,
      employment_type: employmentType,
      compensation,
      compensation_status: compensationStatus,
      posted_date: postedDate,
      deadline: null,
      job_url: jobUrl,
      application_url: applicationUrl,
      source_domain: this.config.official_domain,
      source_verified: this.verifySource(),
      job_verified: false, // will be verified by verification service
      eligibility_status: EligibilityStatus.NEEDS_REVIEW,
      application_status: ApplicationStatus.DISCOVERED,
      first_seen_at: now,
      last_seen_at: now,
      fingerprint,
      rejection_reasons: [],
      review_reasons: []
    };
  }
}
