export const APPLICATION_STATUSES = [
  'SAVED', 'APPLYING', 'APPLIED', 'OA', 'TECHNICAL_INTERVIEW', 'HR_INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN', 'EXPIRED',
] as const;

export type ApplicationStatus = typeof APPLICATION_STATUSES[number];

export interface Application {
  id: string;
  companyName: string;
  roleTitle: string;
  location: string | null;
  jobUrl: string | null;
  applicationUrl: string | null;
  dateSaved: string | null;
  dateApplied: string | null;
  deadline: string | null;
  status: ApplicationStatus;
  notes: string | null;
  updatedAt: string;
}

export interface DashboardData {
  evaluatedAt: string;
  sourceType: 'SYSTEM_CALCULATED';
  summary: {
    totalApplications: number;
    statusCounts: Record<ApplicationStatus, number>;
    openDeadlines: number;
  };
  upcomingDeadlines: Array<{
    id: string;
    applicationId: string;
    companyName: string;
    roleTitle: string;
    deadlineType: string;
    dueAt: string;
    description: string | null;
  }>;
  recentActivity: Array<{
    entityName: string;
    entityId: string;
    action: string;
    sourceType: string;
    createdAt: string;
  }>;
}

export interface SkillGapItem {
  requirementId: string;
  skillName: string;
  userEvidence: string[] | null;
  status: 'MATCHED' | 'PARTIALLY_MATCHED' | 'MISSING' | 'UNKNOWN';
  reason: string;
  isMandatory: boolean;
}
