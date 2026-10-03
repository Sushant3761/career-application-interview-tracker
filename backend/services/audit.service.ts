import { Database } from '../database/db';
import { cryptoNative } from '../utils/uuid';

export interface AuditLogInput {
  userId: string;
  entityName: string;
  entityId: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'STATUS_CHANGE';
  oldValue?: any;
  newValue?: any;
  sourceType?: string;
}

export class AuditService {
  public static async log(input: AuditLogInput): Promise<void> {
    const id = cryptoNative();
    const oldValueJson = input.oldValue !== undefined ? JSON.stringify(input.oldValue) : null;
    const newValueJson = input.newValue !== undefined ? JSON.stringify(input.newValue) : null;
    const sourceType = input.sourceType || 'USER_PROVIDED';

    const sql = `
      INSERT INTO audit_logs (id, user_id, entity_name, entity_id, action, old_value, new_value, source_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `;

    await Database.execute(sql, [
      id,
      input.userId,
      input.entityName,
      input.entityId,
      input.action,
      oldValueJson,
      newValueJson,
      sourceType,
    ]);
  }
}
