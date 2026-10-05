import { Database } from '../../database/db';
import { AuditService } from '../../services/audit.service';
import { HTTP_STATUS, ERROR_CODES, ApplicationStatus, isValidStatusTransition } from '../../config/constants';
import { cryptoNative } from '../../utils/uuid';

export interface CreateApplicationInput {
  companyName: string;
  roleTitle: string;
  location?: string | null;
  workMode?: string;
  employmentType?: string;
  jobUrl?: string | null;
  applicationUrl?: string | null;
  sourceType?: string;
  dateSaved?: string | null;
  dateApplied?: string | null;
  deadline?: string | null;
  status?: ApplicationStatus;
  notes?: string | null;
  referralInfo?: string | null;
  resumeVersionId?: string | null;
}

export interface UpdateApplicationInput {
  companyName?: string;
  roleTitle?: string;
  location?: string | null;
  workMode?: string;
  employmentType?: string;
  jobUrl?: string | null;
  applicationUrl?: string | null;
  sourceType?: string;
  dateSaved?: string | null;
  dateApplied?: string | null;
  deadline?: string | null;
  status?: ApplicationStatus;
  notes?: string | null;
  referralInfo?: string | null;
  resumeVersionId?: string | null;
}

export interface ApplicationQueryParams {
  status?: ApplicationStatus;
  company?: string;
  companyName?: string;
  role?: string;
  roleTitle?: string;
  search?: string;
  sortBy?: string;
  order?: string;
  page?: number | string;
  limit?: number | string;
}

export interface ApplicationResponse {
  id: string;
  userId: string;
  companyName: string;
  roleTitle: string;
  location: string | null;
  workMode: string;
  employmentType: string;
  jobUrl: string | null;
  applicationUrl: string | null;
  sourceType: string;
  dateSaved: string | null;
  dateApplied: string | null;
  deadline: string | null;
  status: ApplicationStatus;
  notes: string | null;
  referralInfo: string | null;
  resumeVersionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export function formatApplicationRow(row: any): ApplicationResponse {
  return {
    id: row.id,
    userId: row.user_id,
    companyName: row.company_name,
    roleTitle: row.role_title,
    location: row.location ?? null,
    workMode: row.work_mode || 'UNKNOWN',
    employmentType: row.employment_type || 'UNKNOWN',
    jobUrl: row.job_url ?? null,
    applicationUrl: row.application_url ?? null,
    sourceType: row.source_type || 'USER_PROVIDED',
    dateSaved: row.date_saved ?? null,
    dateApplied: row.date_applied ?? null,
    deadline: row.deadline ?? null,
    status: row.status as ApplicationStatus,
    notes: row.notes ?? null,
    referralInfo: row.referral_info ?? null,
    resumeVersionId: row.resume_version_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class ApplicationService {
  public static async getApplications(userId: string, params: ApplicationQueryParams = {}) {
    const rawPage = typeof params.page === 'string' ? parseInt(params.page, 10) : params.page;
    const rawLimit = typeof params.limit === 'string' ? parseInt(params.limit, 10) : params.limit;

    const page = Math.max(1, isNaN(rawPage as number) || !rawPage ? 1 : rawPage);
    const limit = Math.min(100, Math.max(1, isNaN(rawLimit as number) || !rawLimit ? 10 : rawLimit));
    const offset = (page - 1) * limit;

    const conditions: string[] = ['user_id = ?'];
    const sqlParams: any[] = [userId];

    if (params.status) {
      conditions.push('status = ?');
      sqlParams.push(params.status);
    }

    const companyFilter = params.company || params.companyName;
    if (companyFilter) {
      conditions.push('company_name LIKE ?');
      sqlParams.push(`%${companyFilter}%`);
    }

    const roleFilter = params.role || params.roleTitle;
    if (roleFilter) {
      conditions.push('role_title LIKE ?');
      sqlParams.push(`%${roleFilter}%`);
    }

    if (params.search) {
      conditions.push('(company_name LIKE ? OR role_title LIKE ? OR location LIKE ? OR notes LIKE ?)');
      const searchPattern = `%${params.search}%`;
      sqlParams.push(searchPattern, searchPattern, searchPattern, searchPattern);
    }

    const sortMap: Record<string, string> = {
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      companyName: 'company_name',
      roleTitle: 'role_title',
      dateSaved: 'date_saved',
      dateApplied: 'date_applied',
      deadline: 'deadline',
      status: 'status',
    };

    const sortByColumn = sortMap[params.sortBy || 'createdAt'] || 'created_at';
    const orderDirection = params.order?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    const whereClause = conditions.join(' AND ');

    const countSql = `SELECT COUNT(*) as total FROM applications WHERE ${whereClause}`;
    const countResult = await Database.queryOne<{ total: number }>(countSql, sqlParams);
    const total = countResult?.total || 0;

    const dataSql = `
      SELECT * FROM applications
      WHERE ${whereClause}
      ORDER BY ${sortByColumn} ${orderDirection}
      LIMIT ? OFFSET ?
    `;

    const rows = await Database.query(dataSql, [...sqlParams, limit, offset]);
    const formattedData = rows.map(formatApplicationRow);

    return {
      data: formattedData,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  public static async getApplicationById(userId: string, applicationId: string): Promise<ApplicationResponse> {
    const row = await Database.queryOne(
      `SELECT * FROM applications WHERE id = ? AND user_id = ?`,
      [applicationId, userId]
    );

    if (!row) {
      const error: any = new Error('Application not found.');
      error.statusCode = HTTP_STATUS.NOT_FOUND;
      error.code = ERROR_CODES.NOT_FOUND;
      throw error;
    }

    return formatApplicationRow(row);
  }

  public static async createApplication(userId: string, input: CreateApplicationInput): Promise<ApplicationResponse> {
    const id = cryptoNative();
    const currentDate = new Date().toISOString().split('T')[0];

    const initialStatus = input.status || 'SAVED';
    const dateSaved = input.dateSaved ?? currentDate;
    let dateApplied = input.dateApplied ?? null;
    if (!dateApplied && initialStatus === 'APPLIED') {
      dateApplied = currentDate;
    }

    const sourceType = input.sourceType || 'USER_PROVIDED';
    const workMode = input.workMode || 'UNKNOWN';
    const employmentType = input.employmentType || 'UNKNOWN';

    let createdApp: ApplicationResponse;

    await Database.runTransaction(async () => {
      await Database.execute(
        `INSERT INTO applications (
          id, user_id, company_name, role_title, location, work_mode, employment_type,
          job_url, application_url, source_type, date_saved, date_applied, deadline,
          status, notes, referral_info, resume_version_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [
          id,
          userId,
          input.companyName,
          input.roleTitle,
          input.location ?? null,
          workMode,
          employmentType,
          input.jobUrl ?? null,
          input.applicationUrl ?? null,
          sourceType,
          dateSaved,
          dateApplied,
          input.deadline ?? null,
          initialStatus,
          input.notes ?? null,
          input.referralInfo ?? null,
          input.resumeVersionId ?? null,
        ]
      );

      const fetchedRow = await Database.queryOne(
        `SELECT * FROM applications WHERE id = ? AND user_id = ?`,
        [id, userId]
      );

      createdApp = formatApplicationRow(fetchedRow);

      await AuditService.log({
        userId,
        entityName: 'Application',
        entityId: id,
        action: 'CREATE',
        newValue: createdApp,
        sourceType,
      });
    });

    return createdApp!;
  }

  public static async updateApplication(
    userId: string,
    applicationId: string,
    input: UpdateApplicationInput
  ): Promise<ApplicationResponse> {
    const existingRow = await Database.queryOne(
      `SELECT * FROM applications WHERE id = ? AND user_id = ?`,
      [applicationId, userId]
    );

    if (!existingRow) {
      const error: any = new Error('Application not found.');
      error.statusCode = HTTP_STATUS.NOT_FOUND;
      error.code = ERROR_CODES.NOT_FOUND;
      throw error;
    }

    const existingApp = formatApplicationRow(existingRow);

    if (input.status && input.status !== existingApp.status) {
      if (!isValidStatusTransition(existingApp.status, input.status)) {
        const error: any = new Error(
          `Invalid status transition from '${existingApp.status}' to '${input.status}'.`
        );
        error.statusCode = HTTP_STATUS.BAD_REQUEST;
        error.code = ERROR_CODES.VALIDATION_ERROR;
        throw error;
      }
    }

    const companyName = input.companyName ?? existingRow.company_name;
    const roleTitle = input.roleTitle ?? existingRow.role_title;
    const location = input.location !== undefined ? input.location : existingRow.location;
    const workMode = input.workMode ?? existingRow.work_mode;
    const employmentType = input.employmentType ?? existingRow.employment_type;
    const jobUrl = input.jobUrl !== undefined ? input.jobUrl : existingRow.job_url;
    const applicationUrl = input.applicationUrl !== undefined ? input.applicationUrl : existingRow.application_url;
    const sourceType = input.sourceType ?? existingRow.source_type;
    const dateSaved = input.dateSaved !== undefined ? input.dateSaved : existingRow.date_saved;
    let dateApplied = input.dateApplied !== undefined ? input.dateApplied : existingRow.date_applied;
    const deadline = input.deadline !== undefined ? input.deadline : existingRow.deadline;
    const status = input.status ?? existingRow.status;
    const notes = input.notes !== undefined ? input.notes : existingRow.notes;
    const referralInfo = input.referralInfo !== undefined ? input.referralInfo : existingRow.referral_info;
    const resumeVersionId = input.resumeVersionId !== undefined ? input.resumeVersionId : existingRow.resume_version_id;

    if (status === 'APPLIED' && !dateApplied) {
      dateApplied = new Date().toISOString().split('T')[0];
    }

    let updatedApp: ApplicationResponse;

    await Database.runTransaction(async () => {
      await Database.execute(
        `UPDATE applications SET
          company_name = ?, role_title = ?, location = ?, work_mode = ?, employment_type = ?,
          job_url = ?, application_url = ?, source_type = ?, date_saved = ?, date_applied = ?,
          deadline = ?, status = ?, notes = ?, referral_info = ?, resume_version_id = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND user_id = ?`,
        [
          companyName,
          roleTitle,
          location,
          workMode,
          employmentType,
          jobUrl,
          applicationUrl,
          sourceType,
          dateSaved,
          dateApplied,
          deadline,
          status,
          notes,
          referralInfo,
          resumeVersionId,
          applicationId,
          userId,
        ]
      );

      const fetchedRow = await Database.queryOne(
        `SELECT * FROM applications WHERE id = ? AND user_id = ?`,
        [applicationId, userId]
      );

      updatedApp = formatApplicationRow(fetchedRow);

      await AuditService.log({
        userId,
        entityName: 'Application',
        entityId: applicationId,
        action: 'UPDATE',
        oldValue: existingApp,
        newValue: updatedApp,
        sourceType: updatedApp.sourceType,
      });
    });

    return updatedApp!;
  }

  public static async updateApplicationStatus(
    userId: string,
    applicationId: string,
    newStatus: ApplicationStatus
  ): Promise<ApplicationResponse> {
    const existingRow = await Database.queryOne(
      `SELECT * FROM applications WHERE id = ? AND user_id = ?`,
      [applicationId, userId]
    );

    if (!existingRow) {
      const error: any = new Error('Application not found.');
      error.statusCode = HTTP_STATUS.NOT_FOUND;
      error.code = ERROR_CODES.NOT_FOUND;
      throw error;
    }

    const currentStatus = existingRow.status as ApplicationStatus;

    if (!isValidStatusTransition(currentStatus, newStatus)) {
      const error: any = new Error(
        `Invalid status transition from '${currentStatus}' to '${newStatus}'.`
      );
      error.statusCode = HTTP_STATUS.BAD_REQUEST;
      error.code = ERROR_CODES.VALIDATION_ERROR;
      throw error;
    }

    let dateApplied = existingRow.date_applied;
    if (newStatus === 'APPLIED' && !dateApplied) {
      dateApplied = new Date().toISOString().split('T')[0];
    }

    let updatedApp: ApplicationResponse;

    await Database.runTransaction(async () => {
      await Database.execute(
        `UPDATE applications SET status = ?, date_applied = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND user_id = ?`,
        [newStatus, dateApplied, applicationId, userId]
      );

      const fetchedRow = await Database.queryOne(
        `SELECT * FROM applications WHERE id = ? AND user_id = ?`,
        [applicationId, userId]
      );

      updatedApp = formatApplicationRow(fetchedRow);

      await AuditService.log({
        userId,
        entityName: 'Application',
        entityId: applicationId,
        action: 'STATUS_CHANGE',
        oldValue: { status: currentStatus },
        newValue: { status: newStatus },
        sourceType: existingRow.source_type,
      });
    });

    return updatedApp!;
  }
}
