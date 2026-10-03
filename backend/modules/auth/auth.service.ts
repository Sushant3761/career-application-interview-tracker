import { Database } from '../../database/db';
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

    await Database.runTransaction(async () => {
      await Database.execute(
        `INSERT INTO users (id, email, password_hash, full_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [userId, input.email.toLowerCase(), passwordHash, input.fullName]
      );

      await AuditService.log({
        userId,
        entityName: 'User',
        entityId: userId,
        action: 'CREATE',
        newValue: { id: userId, email: input.email.toLowerCase(), fullName: input.fullName },
        sourceType: 'USER_PROVIDED',
      });
    });

    const accessToken = generateAccessToken({ userId, email: input.email.toLowerCase() });
    const refreshToken = generateRefreshToken({ userId, email: input.email.toLowerCase() });

    await this.storeRefreshToken(userId, refreshToken);

    return {
      userId,
      email: input.email.toLowerCase(),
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

    const tokenHash = await hashPassword(refreshToken);
    const tokenRecord = await Database.queryOne(
      'SELECT id, user_id, revoked_at, expires_at FROM refresh_tokens WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
      [payload.userId]
    );

    if (!tokenRecord) {
      const error: any = new Error('Refresh token has been revoked or does not exist.');
      error.statusCode = HTTP_STATUS.UNAUTHORIZED;
      error.code = ERROR_CODES.UNAUTHORIZED;
      throw error;
    }

    const newAccessToken = generateAccessToken({ userId: payload.userId, email: payload.email });
    const newRefreshToken = generateRefreshToken({ userId: payload.userId, email: payload.email });

    await this.storeRefreshToken(payload.userId, newRefreshToken);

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
    const tokenId = cryptoNative();
    const tokenHash = await hashPassword(refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await Database.execute(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [tokenId, userId, tokenHash, expiresAt]
    );
  }
}
