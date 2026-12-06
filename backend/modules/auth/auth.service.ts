import { Database, TransactionContext } from '../../database/db';
import { cryptoNative } from '../../utils/uuid';
import { hashPassword, comparePassword } from '../../utils/hash';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../../utils/jwt';
import { AuditService } from '../../services/audit.service';
import { HTTP_STATUS, ERROR_CODES } from '../../config/constants';

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

interface RefreshTokenRecord {
  id: string;
  user_id: string;
  token_hash: string;
  revoked_at: string | null;
  expires_at: string;
}

interface NewRefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
}

export class AuthService {
  public static async register(input: RegisterInput) {
    const existingUser = await Database.queryOne('SELECT id FROM users WHERE email = ?', [input.email.toLowerCase()]);
    if (existingUser) {
      const error: any = new Error('A user account with this email address already exists.');
      error.statusCode = HTTP_STATUS.CONFLICT;
      error.code = ERROR_CODES.DUPLICATE_EMAIL;
      throw error;
    }

    const userId = cryptoNative();
    const passwordHash = await hashPassword(input.password);
    const email = input.email.toLowerCase();
    const accessToken = generateAccessToken({ userId, email });
    const refreshToken = generateRefreshToken({ userId, email });
    const refreshTokenRecord = await this.createRefreshTokenRecord(userId, refreshToken);

    Database.runTransaction((tx) => {
      tx.execute(
        `INSERT INTO users (id, email, password_hash, full_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [userId, email, passwordHash, input.fullName]
      );

      AuditService.logInTransaction(tx, {
        userId,
        entityName: 'User',
        entityId: userId,
        action: 'CREATE',
        newValue: { id: userId, email, fullName: input.fullName },
        sourceType: 'USER_PROVIDED',
      });

      this.insertRefreshTokenInTransaction(tx, refreshTokenRecord);
    });

    return {
      userId,
      email,
      fullName: input.fullName,
      accessToken,
      refreshToken,
    };
  }

  public static async login(input: LoginInput) {
    const user = await Database.queryOne(
      'SELECT id, email, password_hash, full_name FROM users WHERE email = ?',
      [input.email.toLowerCase()]
    );

    if (!user) {
      const error: any = new Error('Invalid email or password.');
      error.statusCode = HTTP_STATUS.UNAUTHORIZED;
      error.code = ERROR_CODES.INVALID_CREDENTIALS;
      throw error;
    }

    const isMatch = await comparePassword(input.password, user.password_hash);
    if (!isMatch) {
      const error: any = new Error('Invalid email or password.');
      error.statusCode = HTTP_STATUS.UNAUTHORIZED;
      error.code = ERROR_CODES.INVALID_CREDENTIALS;
      throw error;
    }

    const accessToken = generateAccessToken({ userId: user.id, email: user.email });
    const refreshToken = generateRefreshToken({ userId: user.id, email: user.email });

    await this.storeRefreshToken(user.id, refreshToken);

    return {
      userId: user.id,
      email: user.email,
      fullName: user.full_name,
      accessToken,
      refreshToken,
    };
  }

  public static async refresh(refreshToken: string) {
    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch (err) {
      const error: any = new Error('Invalid or expired refresh token.');
      error.statusCode = HTTP_STATUS.UNAUTHORIZED;
      error.code = ERROR_CODES.UNAUTHORIZED;
      throw error;
    }

    let tokenRecord: RefreshTokenRecord | null = null;
    let tokenMatches = false;
    if (payload.jti) {
      tokenRecord = await Database.queryOne(
        'SELECT id, user_id, token_hash, revoked_at, expires_at FROM refresh_tokens WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
        [payload.jti, payload.userId]
      );
      if (tokenRecord) tokenMatches = await comparePassword(refreshToken, tokenRecord.token_hash);
    } else {
      // Backward compatibility for refresh tokens issued before the JWT ID claim was added.
      const legacyRecords = await Database.query<RefreshTokenRecord>(
        'SELECT id, user_id, token_hash, revoked_at, expires_at FROM refresh_tokens WHERE user_id = ? AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP ORDER BY created_at DESC',
        [payload.userId]
      );
      for (const candidate of legacyRecords) {
        if (await comparePassword(refreshToken, candidate.token_hash)) {
          tokenRecord = candidate;
          tokenMatches = true;
          break;
        }
      }
    }

    if (
      !tokenRecord ||
      tokenRecord.revoked_at ||
      new Date(tokenRecord.expires_at).getTime() <= Date.now() ||
      !tokenMatches
    ) {
      const error: any = new Error('Refresh token has been revoked or does not exist.');
      error.statusCode = HTTP_STATUS.UNAUTHORIZED;
      error.code = ERROR_CODES.UNAUTHORIZED;
      throw error;
    }

    const newAccessToken = generateAccessToken({ userId: payload.userId, email: payload.email });
    const newRefreshToken = generateRefreshToken({ userId: payload.userId, email: payload.email });
    // Hashing is asynchronous, so finish it before opening the synchronous transaction.
    const newTokenRecord = await this.createRefreshTokenRecord(payload.userId, newRefreshToken);

    await Database.runTransaction((tx) => {
      const revoked = tx.execute(
        'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL',
        [tokenRecord.id]
      );
      if (revoked.changes !== 1) {
        const error: any = new Error('Refresh token has already been used.');
        error.statusCode = HTTP_STATUS.UNAUTHORIZED;
        error.code = ERROR_CODES.UNAUTHORIZED;
        throw error;
      }
      this.insertRefreshTokenInTransaction(tx, newTokenRecord);
    });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  }

  public static async logout(userId: string): Promise<void> {
    await Database.execute(
      'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL',
      [userId]
    );
  }

  private static async storeRefreshToken(userId: string, refreshToken: string): Promise<void> {
    const record = await this.createRefreshTokenRecord(userId, refreshToken);
    await Database.execute(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [record.id, record.userId, record.tokenHash, record.expiresAt]
    );
  }

  private static async createRefreshTokenRecord(
    userId: string,
    refreshToken: string
  ): Promise<NewRefreshTokenRecord> {
    const payload = verifyRefreshToken(refreshToken);
    const id = payload.jti || cryptoNative();
    const tokenHash = await hashPassword(refreshToken);
    const expiresAt = new Date((payload.exp ?? Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60) * 1000).toISOString();

    return { id, userId, tokenHash, expiresAt };
  }

  private static insertRefreshTokenInTransaction(
    transaction: TransactionContext,
    record: NewRefreshTokenRecord
  ): void {
    transaction.execute(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [record.id, record.userId, record.tokenHash, record.expiresAt]
    );
  }
}
