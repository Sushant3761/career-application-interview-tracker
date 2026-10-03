import { hashPassword, comparePassword } from '../../backend/utils/hash';

describe('Password Hashing Utility (bcrypt)', () => {
  it('should generate a valid bcrypt hash and verify matching password', async () => {
    const rawPassword = 'SecurePassword123!';
    const hash = await hashPassword(rawPassword);

    expect(hash).toBeDefined();
    expect(hash).not.toEqual(rawPassword);
    expect(hash.startsWith('$2a$') || hash.startsWith('$2b$')).toBe(true);

    const isMatch = await comparePassword(rawPassword, hash);
    expect(isMatch).toBe(true);
  });

  it('should reject incorrect password comparison', async () => {
    const rawPassword = 'SecurePassword123!';
    const wrongPassword = 'WrongPassword456!';
    const hash = await hashPassword(rawPassword);

    const isMatch = await comparePassword(wrongPassword, hash);
    expect(isMatch).toBe(false);
  });
});
