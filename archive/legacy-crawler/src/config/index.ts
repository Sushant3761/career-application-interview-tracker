import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { ApprovedSource, SourceVerificationStatus } from '../models/source';

dotenv.config();

export interface UserPreferences {
  targetRoles: string[];
  targetGraduationYear: number;
  allowedLocations: string[];
  allowRemoteIndia: boolean;
  employmentTypes: string[];
  requirePaid: boolean;
  preferPaid: boolean;
  allowUnknownCompensationForReview: boolean;
  allowUnknownGraduationForReview: boolean;
}

export interface AppConfig {
  preferences: UserPreferences;
  sources: ApprovedSource[];
  database: {
    filename: string;
  };
  logging: {
    level: string;
  };
}

const defaultConfig: AppConfig = {
  preferences: {
    targetRoles: [
      'Software Engineer Intern',
      'Software Engineering Intern',
      'SDE Intern',
      'Backend Developer Intern',
      'Full-Stack Developer Intern',
      'AI/ML Intern'
    ],
    targetGraduationYear: 2028,
    allowedLocations: ['India', 'Remote'],
    allowRemoteIndia: true,
    employmentTypes: ['Internship', 'Intern'],
    requirePaid: false,
    preferPaid: true,
    allowUnknownCompensationForReview: true,
    allowUnknownGraduationForReview: true
  },
  sources: [
    {
      id: 'lever_official',
      name: 'Lever Postings API',
      source_type: 'ATS_API',
      official_domain: 'lever.co',
      api_base_url: 'https://api.lever.co/v0/postings',
      enabled: true,
      verification_status: SourceVerificationStatus.VERIFIED,
      companies: ['cloudflare', 'palantir', 'figma']
    }
  ],
  database: {
    filename: process.env.DATABASE_PATH || 'jobs.db'
  },
  logging: {
    level: process.env.LOG_LEVEL || 'INFO'
  }
};

export function loadConfig(configFilePath?: string): AppConfig {
  const filePath = configFilePath || path.join(process.cwd(), 'config.json');
  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        preferences: {
          ...defaultConfig.preferences,
          ...(parsed.preferences || {})
        },
        sources: parsed.sources || defaultConfig.sources,
        database: {
          filename: process.env.DATABASE_PATH || parsed.database?.filename || defaultConfig.database.filename
        },
        logging: {
          level: process.env.LOG_LEVEL || parsed.logging?.level || defaultConfig.logging.level
        }
      };
    } catch (err) {
      console.warn(`Failed to parse config.json at ${filePath}, using defaults. Error:`, err);
    }
  }
  return defaultConfig;
}
