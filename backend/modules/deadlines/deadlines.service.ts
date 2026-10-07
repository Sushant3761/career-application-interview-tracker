import { Database } from '../../database/db';
import { AuditService } from '../../services/audit.service';
import {
  HTTP_STATUS,
  ERROR_CODES,
  DeadlineType,
  DeadlineTimeframe,
  DeadlineStatus,
  PROVENANCE_TYPES,
} from '../../config/constants';
import { cryptoNative } from '../../utils/uuid';
import { classifyDeadlineTimeframe } from './deadlines.classification';

export interface CreateDeadlineInput {
  applicationId: string;
  deadlineType: DeadlineType;
  dueAt: string;
  description?: string | null;
  status?: DeadlineStatus;
  sourceType?: string;
}

export interface DeadlineQueryParams {
  timeframe?: string;
  applicationId?: string;
  type?: DeadlineType;
  deadlineType?: DeadlineType;
  status?: DeadlineStatus;
  sortBy?: string;
  order?: string;
  page?: number | string;
  limit?: number | string;
}

export interface DeadlineResponse {
  id: string;
  applicationId: string;
  userId: string;
  deadlineType: DeadlineType;
  dueAt: string;
  status: DeadlineStatus;
  sourceType: string;
  description: string | null;
  timeframe: DeadlineTimeframe;
  createdAt: string;
}

export function formatDeadlineRow(row: any, referenceDate?: Date): DeadlineResponse {
  const timeframe = classifyDeadlineTimeframe(row.due_at, referenceDate);
  return {
    id: row.id,
    applicationId: row.application_id,
    userId: row.user_id,
    deadlineType: row.deadline_type as DeadlineType,
    dueAt: row.due_at,
    status: (row.status || 'PENDING') as DeadlineStatus,
    sourceType: row.source_type || PROVENANCE_TYPES.USER_PROVIDED,
    description: row.description ?? null,
    timeframe,
    createdAt: row.created_at,
  };
}

export class DeadlineService {
  public static async getDeadlines(
    userId: string,
    params: DeadlineQueryParams = {},
    referenceDate?: Date
  ) {
    const rawPage = typeof params.page === 'string' ? parseInt(params.page, 10) : params.page;
    const rawLimit = typeof params.limit === 'string' ? parseInt(params.limit, 10) : params.limit;

    const page = Math.max(1, isNaN(rawPage as number) || !rawPage ? 1 : rawPage);
    const limit = Math.min(100, Math.max(1, isNaN(rawLimit as number) || !rawLimit ? 10 : rawLimit));

    const conditions: string[] = ['user_id = ?'];
    const sqlParams: any[] = [userId];

    const targetApplicationId = params.applicationId;
    if (targetApplicationId) {
      conditions.push('application_id = ?');
      sqlParams.push(targetApplicationId);
    }

    const typeFilter = params.type || params.deadlineType;
    if (typeFilter) {
      conditions.push('deadline_type = ?');
      sqlParams.push(typeFilter);
    }

    if (params.status) {
      conditions.push('status = ?');
      sqlParams.push(params.status);
    }

    const sortMap: Record<string, string> = {
      dueAt: 'due_at',
      due_at: 'due_at',
      createdAt: 'created_at',
      created_at: 'created_at',
    };

    const sortByColumn = sortMap[params.sortBy || 'dueAt'] || 'due_at';
    const orderDirection = params.order?.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

    const whereClause = conditions.join(' AND ');

    const sql = `
      SELECT * FROM deadlines
      WHERE ${whereClause}
      ORDER BY ${sortByColumn} ${orderDirection}
    `;

    const rows = await Database.query(sql, sqlParams);

    let allFormatted = rows.map((row) => formatDeadlineRow(row, referenceDate));

    if (params.timeframe) {
      const targetTimeframe = params.timeframe.toUpperCase();
      allFormatted = allFormatted.filter((d) => d.timeframe === targetTimeframe);
    }

    const total = allFormatted.length;
    const offset = (page - 1) * limit;
    const paginatedData = allFormatted.slice(offset, offset + limit);

    return {
      data: paginatedData,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  public static async getDeadlineById(
    userId: string,
    id: string,
    referenceDate?: Date
  ): Promise<DeadlineResponse> {
    const row = await Database.queryOne(
      `SELECT * FROM deadlines WHERE id = ? AND user_id = ?`,
      [id, userId]
    );

    if (!row) {
      const error: any = new Error('Deadline not found.');
      error.statusCode = HTTP_STATUS.NOT_FOUND;
      error.code = ERROR_CODES.NOT_FOUND;
      throw error;
    }

    return formatDeadlineRow(row, referenceDate);
  }

  public static async createDeadline(
    userId: string,
    input: CreateDeadlineInput,
    referenceDate?: Date
  ): Promise<DeadlineResponse> {
    // Server-side ownership verification: verify target application exists AND belongs to userId
    const appRow = await Database.queryOne(
      `SELECT id FROM applications WHERE id = ? AND user_id = ?`,
      [input.applicationId, userId]
    );

    if (!appRow) {
      const error: any = new Error('Associated application not found or unauthorized access.');
      error.statusCode = HTTP_STATUS.NOT_FOUND;
      error.code = ERROR_CODES.NOT_FOUND;
      throw error;
    }

    const id = cryptoNative();
    const status = input.status || 'PENDING';
    const sourceType = input.sourceType || PROVENANCE_TYPES.USER_PROVIDED;
    const dueAtIso = new Date(input.dueAt).toISOString();

    let createdDeadline: DeadlineResponse;

    await Database.runTransaction(async () => {
      await Database.execute(
        `INSERT INTO deadlines (
          id, application_id, user_id, deadline_type, due_at, status, source_type, description, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        [
          id,
          input.applicationId,
          userId,
          input.deadlineType,
          dueAtIso,
          status,
          sourceType,
          input.description ?? null,
        ]
      );

      const fetchedRow = await Database.queryOne(
        `SELECT * FROM deadlines WHERE id = ? AND user_id = ?`,
        [id, userId]
      );

      createdDeadline = formatDeadlineRow(fetchedRow, referenceDate);

      await AuditService.log({
        userId,
        entityName: 'Deadline',
        entityId: id,
        action: 'CREATE',
        newValue: createdDeadline,
        sourceType,
      });
    });

    return createdDeadline!;
  }
}
