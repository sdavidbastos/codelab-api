import { PasswordService } from '../src/modules/users/password.service.js';

describe('Password hashing (real Node scrypt)', () => {
  const passwords = new PasswordService();
  const password = 'synthetic-password-123';
  let encoded: string;
  beforeAll(async () => {
    encoded = await passwords.hash(password);
  });

  it('stores a versioned hash, never the plaintext password', () => {
    expect(encoded).toMatch(/^scrypt\$131072\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(encoded).not.toContain(password);
  });
  it('verifies the correct password', async () => {
    expect(await passwords.verify(password, encoded)).toBe(true);
  });
  it('rejects another password', async () => {
    expect(await passwords.verify('another-password-123', encoded)).toBe(false);
  });
  it('uses a fresh random salt for the same password', async () => {
    expect(await passwords.hash(password)).not.toBe(encoded);
  });
  it.each(['', 'plaintext', 'scrypt$999999999$8$1$invalid', 'scrypt$131072$8$1$00$00'])(
    'rejects malformed hashes without trusting supplied cost parameters',
    async (value) => {
      expect(await passwords.verify(password, value)).toBe(false);
    },
  );
  it('preserves Unicode and leading/trailing spaces in passwords', async () => {
    const exact = '  soluçãoDeAlgoritmos🔐  ';
    const hash = await passwords.hash(exact);
    expect(await passwords.verify(exact, hash)).toBe(true);
    expect(await passwords.verify(exact.trim(), hash)).toBe(false);
  });
  it('rejects an oversized password before deriving a key', async () => {
    expect(await passwords.verify('a'.repeat(129), encoded)).toBe(false);
  });
});
