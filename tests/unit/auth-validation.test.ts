import { describe, expect, it } from 'vitest';
import {
  MIN_PASSWORD_LENGTH,
  emailSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  safeRedirectPath,
  signInSchema,
  signUpSchema,
} from '@/lib/validation/auth';

describe('emailSchema', () => {
  it('trims and lowercases, so the same address is one account', () => {
    expect(emailSchema.parse('  Anna.Beispiel@Example.COM ')).toBe('anna.beispiel@example.com');
  });

  it('rejects what is not an address', () => {
    for (const value of ['', 'anna', 'anna@', '@example.com', 'anna example.com']) {
      expect(emailSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe('signUpSchema', () => {
  const valid = {
    email: 'anna@example.com',
    password: 'a'.repeat(MIN_PASSWORD_LENGTH),
    displayName: 'Anna',
    locale: 'de',
    acceptedTerms: true,
  };

  it('accepts a complete sign-up', () => {
    expect(signUpSchema.safeParse(valid).success).toBe(true);
  });

  it('enforces the minimum password length', () => {
    const result = signUpSchema.safeParse({
      ...valid,
      password: 'a'.repeat(MIN_PASSWORD_LENGTH - 1),
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('auth.errors.passwordTooShort');
  });

  it('does not require symbols, digits or mixed case', () => {
    // Length is the property that correlates with strength. Composition rules
    // produce `Password1!`, which is worse.
    expect(signUpSchema.safeParse({ ...valid, password: 'correct horse battery' }).success).toBe(
      true,
    );
  });

  it('refuses an unticked consent box', () => {
    const result = signUpSchema.safeParse({ ...valid, acceptedTerms: false });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('auth.errors.termsRequired');
  });

  it('rejects a locale the product does not have', () => {
    expect(signUpSchema.safeParse({ ...valid, locale: 'it' }).success).toBe(false);
  });
});

describe('signInSchema', () => {
  it('accepts any non-empty password', () => {
    // A password that predates a rule change must still be able to sign in,
    // and "that password is too short for this account" is a disclosure.
    expect(signInSchema.safeParse({ email: 'a@example.com', password: 'x' }).success).toBe(true);
  });

  it('still requires one', () => {
    const result = signInSchema.safeParse({ email: 'a@example.com', password: '' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('auth.errors.passwordRequired');
  });
});

describe('resetPasswordSchema', () => {
  const password = 'a'.repeat(MIN_PASSWORD_LENGTH);

  it('requires both entries to match', () => {
    expect(resetPasswordSchema.safeParse({ password, confirmPassword: password }).success).toBe(
      true,
    );

    const result = resetPasswordSchema.safeParse({
      password,
      confirmPassword: `${password}x`,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('auth.errors.passwordMismatch');
    expect(result.error?.issues[0]?.path).toEqual(['confirmPassword']);
  });
});

describe('forgotPasswordSchema', () => {
  it('only needs an address', () => {
    expect(forgotPasswordSchema.safeParse({ email: 'a@example.com' }).success).toBe(true);
  });
});

/**
 * The open-redirect guard.
 *
 * `next` arrives in a URL someone can be sent, so anything that could leave the
 * site has to be discarded rather than cleaned up. These are the shapes that
 * historically get through naive checks.
 */
describe('safeRedirectPath', () => {
  it('keeps same-origin absolute paths', () => {
    expect(safeRedirectPath('/profile/edit', '/')).toBe('/profile/edit');
    expect(safeRedirectPath('/needs?page=2', '/')).toBe('/needs?page=2');
  });

  it('falls back for anything that could leave the site', () => {
    const escapes = [
      'https://evil.example',
      'http://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      'profile',
      '',
      null,
      undefined,
      42,
      ['/profile'],
    ];

    for (const value of escapes) {
      expect(safeRedirectPath(value, '/fallback')).toBe('/fallback');
    }
  });
});
