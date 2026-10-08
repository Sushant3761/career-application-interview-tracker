import { Database } from '../../database/db';
import { AuditService } from '../../services/audit.service';
import {
  HTTP_STATUS,
  ERROR_CODES,
  RequirementCategory,
  RequirementOperator,
  isValidCategoryOperator,
  PROVENANCE_TYPES,
} from '../../config/constants';
import { cryptoNative } from '../../utils/uuid';
import { ApplicationService } from '../applications/applications.service';

export interface CreateRequirementInput {
  reqCategory: RequirementCategory;
  reqValue: string;
  operator?: RequirementOperator;
  isMandatory?: boolean;
  sourceType?: string;
  sourceUrl?: string | null;
  humanVerified?: boolean;
}

export interface UpdateRequirementInput {
  reqCategory?: RequirementCategory;
  reqValue?: string;
  operator?: RequirementOperator;
  isMandatory?: boolean;
  sourceType?: string;
  sourceUrl?: string | null;
  humanVerified?: boolean;
}

export interface RequirementResponse {
  id: string;
  applicationId: string;
  userId: string;
  reqCategory: RequirementCategory;
  reqValue: string;
  operator: RequirementOperator;
  isMandatory: boolean;
  sourceType: string;
  sourceUrl: string | null;
  humanVerified: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

export function formatRequirementRow(row: any): RequirementResponse {
  return {
    id: row.id,
    applicationId: row.application_id,
    userId: row.user_id,
    reqCategory: row.req_category as RequirementCategory,
    reqValue: row.req_value,
    operator: (row.operator || 'EXACT_MATCH') as RequirementOperator,
    isMandatory: row.is_mandatory === 1,
    sourceType: row.source_type || PROVENANCE_TYPES.USER_PROVIDED,
    sourceUrl: row.source_url ?? null,
    humanVerified: row.human_verified === 1,
    verifiedAt: row.verified_at ?? null,
    createdAt: row.created_at,
  };
}

export class RequirementsService {
  public static async createRequirement(
    userId: string,
    applicationId: string,
    input: CreateRequirementInput
  ): Promise<RequirementResponse> {
    // Ensure application exists and belongs to userId
    await ApplicationService.getApplicationById(userId, applicationId);

    const operator = input.operator || 'EXACT_MATCH';
    if (!isValidCategoryOperator(input.reqCategory, operator)) {
      const error: any = new Error(
        `Incompatible category '${input.reqCategory}' and operator '${operator}'.`
      );
      error.statusCode = HTTP_STATUS.BAD_REQUEST;
      error.code = ERROR_CODES.VALIDATION_ERROR;
      throw error;
    }

    const id = cryptoNative();
    const sourceType = input.sourceType || PROVENANCE_TYPES.USER_PROVIDED;
    const isMandatory = input.isMandatory !== undefined ? input.isMandatory : true;

    let humanVerified = true;
    if (input.humanVerified !== undefined) {
      humanVerified = input.humanVerified;
    } else if (sourceType === PROVENANCE_TYPES.AI_EXTRACTED) {
      humanVerified = false;
    }

    const verifiedAt = humanVerified ? new Date().toISOString() : null;

    let createdReq: RequirementResponse;

    await Database.runTransaction(async () => {
      await Database.execute(
        `INSERT INTO requirements (
          id, application_id, user_id, req_category, req_value, operator, is_mandatory,
          source_type, source_url, human_verified, verified_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        [
          id,
          applicationId,
          userId,
          input.reqCategory,
          input.reqValue,
          operator,
          isMandatory ? 1 : 0,
          sourceType,
          input.sourceUrl ?? null,
          humanVerified ? 1 : 0,
          verifiedAt,
        ]
      );

      const row = await Database.queryOne(
        `SELECT * FROM requirements WHERE id = ? AND user_id = ?`,
        [id, userId]
      );

      createdReq = formatRequirementRow(row);

      await AuditService.log({
        userId,
        entityName: 'Requirement',
        entityId: id,
        action: 'CREATE',
        newValue: createdReq,
        sourceType,
      });
    });

    return createdReq!;
  }

  public static async getRequirementsByApplication(
    userId: string,
    applicationId: string
  ): Promise<RequirementResponse[]> {
    await ApplicationService.getApplicationById(userId, applicationId);

    const rows = await Database.query(
      `SELECT * FROM requirements WHERE application_id = ? AND user_id = ? ORDER BY created_at ASC`,
      [applicationId, userId]
    );

    return rows.map(formatRequirementRow);
  }

  public static async getRequirementById(
    userId: string,
    applicationId: string,
    reqId: string
  ): Promise<RequirementResponse> {
    await ApplicationService.getApplicationById(userId, applicationId);

    const row = await Database.queryOne(
      `SELECT * FROM requirements WHERE id = ? AND application_id = ? AND user_id = ?`,
      [reqId, applicationId, userId]
    );

    if (!row) {
      const error: any = new Error('Requirement not found.');
      error.statusCode = HTTP_STATUS.NOT_FOUND;
      error.code = ERROR_CODES.NOT_FOUND;
      throw error;
    }

    return formatRequirementRow(row);
  }

  public static async updateRequirement(
    userId: string,
    applicationId: string,
    reqId: string,
    input: UpdateRequirementInput
  ): Promise<RequirementResponse> {
    const existingReq = await this.getRequirementById(userId, applicationId, reqId);

    const reqCategory = input.reqCategory ?? existingReq.reqCategory;
    const reqValue = input.reqValue ?? existingReq.reqValue;
    const operator = input.operator ?? existingReq.operator;
    const isMandatory = input.isMandatory !== undefined ? input.isMandatory : existingReq.isMandatory;
    const sourceType = input.sourceType ?? existingReq.sourceType;
    const sourceUrl = input.sourceUrl !== undefined ? input.sourceUrl : existingReq.sourceUrl;

    if (!isValidCategoryOperator(reqCategory, operator)) {
      const error: any = new Error(
        `Incompatible category '${reqCategory}' and operator '${operator}'.`
      );
      error.statusCode = HTTP_STATUS.BAD_REQUEST;
      error.code = ERROR_CODES.VALIDATION_ERROR;
      throw error;
    }

    let humanVerified = existingReq.humanVerified;
    if (input.humanVerified !== undefined) {
      humanVerified = input.humanVerified;
    }

    const verifiedAt = humanVerified
      ? existingReq.verifiedAt || new Date().toISOString()
      : null;

    let updatedReq: RequirementResponse;

    await Database.runTransaction(async () => {
      await Database.execute(
        `UPDATE requirements SET
          req_category = ?, req_value = ?, operator = ?, is_mandatory = ?,
          source_type = ?, source_url = ?, human_verified = ?, verified_at = ?
        WHERE id = ? AND application_id = ? AND user_id = ?`,
        [
          reqCategory,
          reqValue,
          operator,
          isMandatory ? 1 : 0,
          sourceType,
          sourceUrl,
          humanVerified ? 1 : 0,
          verifiedAt,
          reqId,
          applicationId,
          userId,
        ]
      );

      const row = await Database.queryOne(
        `SELECT * FROM requirements WHERE id = ? AND user_id = ?`,
        [reqId, userId]
      );

      updatedReq = formatRequirementRow(row);

      await AuditService.log({
        userId,
        entityName: 'Requirement',
        entityId: reqId,
        action: 'UPDATE',
        oldValue: existingReq,
        newValue: updatedReq,
        sourceType: updatedReq.sourceType,
      });
    });

    return updatedReq!;
  }

  public static async deleteRequirement(
    userId: string,
    applicationId: string,
    reqId: string
  ): Promise<{ success: boolean }> {
    const existingReq = await this.getRequirementById(userId, applicationId, reqId);

    await Database.runTransaction(async () => {
      await Database.execute(
        `DELETE FROM requirements WHERE id = ? AND application_id = ? AND user_id = ?`,
        [reqId, applicationId, userId]
      );

      await AuditService.log({
        userId,
        entityName: 'Requirement',
        entityId: reqId,
        action: 'DELETE',
        oldValue: existingReq,
        sourceType: existingReq.sourceType,
      });
    });

    return { success: true };
  }
}
