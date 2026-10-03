import { generateAccessToken, generateRefreshToken, verifyAccessToken, verifyRefreshToken } from '../../backend/utils/jwt';

describe('JWT Utility (HS256)', () => {
  const mockPayload = { userId: 'user-uuid-1234', email: 'test@example.com' };

  it('should sign and verify access token correctly', () => {
    const accessToken = generateAccessToken(mockPayload);
    expect(accessToken).toBeDefined();

    const decoded = verifyAccessToken(accessToken);
    expect(decoded.userId).toBe(mockPayload.userId);
    expect(decoded.email).toBe(mockPayload.email);
  });

  it('should sign and verify refresh token correctly', () => {
    const refreshToken = generateRefreshToken(mockPayload);
    expect(refreshToken).toBeDefined();

    const decoded = verifyRefreshToken(refreshToken);
    expect(decoded.userId).toBe(mockPayload.userId);
    expect(decoded.email).toBe(mockPayload.email);
  });

  it('should throw an error when verifying an invalid token', () => {
    expect(() => verifyAccessToken('invalid.token.string')).toThrow();
  });
});
