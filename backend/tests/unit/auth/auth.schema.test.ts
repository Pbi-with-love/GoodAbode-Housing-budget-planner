import { RegisterInputSchema, LoginInputSchema, UpdateProfileSchema } from '../../../src/modules/auth/auth.schema.js';
import { NameSchema, EmailSchema, PasswordSchema, PhoneSchema } from '../../../src/modules/user/user.schema.js';

describe('NameSchema', () => {
  it('accepts a valid name', () => {
    const result = NameSchema.safeParse('John');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('John');
  });

  it('trims whitespace', () => {
    const result = NameSchema.safeParse('  John  ');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('John');
  });

  it('rejects an empty name', () => {
    const result = NameSchema.safeParse('');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe(
        'Name must contain between 1 and 100 characters.',
      );
    }
  });

  it('rejects a whitespace-only name', () => {
    const result = NameSchema.safeParse('   ');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe(
        'Name must contain between 1 and 100 characters.',
      );
    }
  });

  it('rejects a name longer than 100 characters', () => {
    const result = NameSchema.safeParse('a'.repeat(101));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe(
        'Name must contain between 1 and 100 characters.',
      );
    }
  });
});

describe('EmailSchema', () => {
  it('accepts a valid email', () => {
    const result = EmailSchema.safeParse('john@example.com');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('john@example.com');
  });

  it('trims whitespace and lowercases', () => {
    const result = EmailSchema.safeParse('  John@Example.COM  ');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('john@example.com');
  });

  it('rejects an email without @', () => {
    const result = EmailSchema.safeParse('johnexample.com');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Email address is invalid.');
    }
  });

  it('rejects an email starting with @', () => {
    const result = EmailSchema.safeParse('@example.com');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Email address is invalid.');
    }
  });

  it('rejects an email ending with @', () => {
    const result = EmailSchema.safeParse('john@');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Email address is invalid.');
    }
  });
});

describe('PasswordSchema', () => {
  it('accepts a valid password', () => {
    const result = PasswordSchema.safeParse('MyPass123!');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('MyPass123!');
  });

  it('rejects a password shorter than 8 characters', () => {
    const result = PasswordSchema.safeParse('short');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe(
        'Password must contain between 8 and 128 characters.',
      );
    }
  });

  it('rejects a password longer than 128 characters', () => {
    const result = PasswordSchema.safeParse('a'.repeat(129));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe(
        'Password must contain between 8 and 128 characters.',
      );
    }
  });
});

describe('RegisterInputSchema', () => {
  it('parses valid registration input', () => {
    const result = RegisterInputSchema.safeParse({
      name: 'John',
      email: 'john@example.com',
      password: 'MyPass123!',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        name: 'John',
        email: 'john@example.com',
        password: 'MyPass123!',
      });
    }
  });

  it('trims name and lowercases email', () => {
    const result = RegisterInputSchema.safeParse({
      name: '  John  ',
      email: '  John@Example.COM  ',
      password: 'MyPass123!',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe('John');
      expect(result.data.email).toBe('john@example.com');
    }
  });

  it('rejects empty name', () => {
    const result = RegisterInputSchema.safeParse({
      name: '',
      email: 'john@example.com',
      password: 'MyPass123!',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe(
        'Name must contain between 1 and 100 characters.',
      );
    }
  });

  it('rejects invalid email', () => {
    const result = RegisterInputSchema.safeParse({
      name: 'John',
      email: 'notanemail',
      password: 'MyPass123!',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Email address is invalid.');
    }
  });

  it('rejects short password', () => {
    const result = RegisterInputSchema.safeParse({
      name: 'John',
      email: 'john@example.com',
      password: 'short',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe(
        'Password must contain between 8 and 128 characters.',
      );
    }
  });
});

describe('LoginInputSchema', () => {
  it('parses valid login input', () => {
    const result = LoginInputSchema.safeParse({
      email: 'john@example.com',
      password: 'MyPass123!',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        email: 'john@example.com',
        password: 'MyPass123!',
      });
    }
  });

  it('rejects invalid email', () => {
    const result = LoginInputSchema.safeParse({
      email: 'bad',
      password: 'MyPass123!',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe('Email address is invalid.');
    }
  });

  it('rejects short password', () => {
    const result = LoginInputSchema.safeParse({
      email: 'john@example.com',
      password: 'short',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]!.message).toBe(
        'Password must contain between 8 and 128 characters.',
      );
    }
  });
});

describe('PhoneSchema', () => {
  it.each([
    [null, null],
    ['', null],
    ['   ', null],
    [' +358 40 123 4567 ', '+358 40 123 4567'],
    ['(040) 123-4567', '(040) 123-4567'],
  ])('accepts %j as %j', (input, expected) => {
    const result = PhoneSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe(expected);
  });

  it.each([
    '12345',
    '1234567890123456',
    'abc123456',
    '+-------',
    '1+23456789',
    '040' + ' '.repeat(25) + '1234', // 32 chars, over the 30 limit
  ])('rejects %j', (input) => {
    const result = PhoneSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.errors[0]!.message).toBe('Phone number is invalid.');
  });

  it('rejects a number without coercing it', () => {
    expect(PhoneSchema.safeParse(4012345678).success).toBe(false);
  });
});

describe('UpdateProfileSchema', () => {
  it('keeps only the provided name', () => {
    const result = UpdateProfileSchema.safeParse({ name: 'Jane' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ name: 'Jane' });
      expect('phone' in result.data).toBe(false);
    }
  });

  it('accepts phone: null', () => {
    const result = UpdateProfileSchema.safeParse({ phone: null });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual({ phone: null });
  });

  it('accepts name and phone together', () => {
    expect(UpdateProfileSchema.safeParse({ name: 'Jane', phone: '0401234567' }).success).toBe(true);
  });

  it.each([{}, { email: 'x@y.z' }])('rejects %j with no updatable field', (input) => {
    const result = UpdateProfileSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.errors[0]!.message).toBe('Provide name or phone to update.');
  });

  it.each([{ name: null }, { name: '' }, { name: '  ', phone: '0401234567' }])('rejects %j', (input) => {
    expect(UpdateProfileSchema.safeParse(input).success).toBe(false);
  });
});

describe('PhoneSchema', () => {
  it.each([
    [null, null],
    ['', null],
    ['   ', null],
    [' +358 40 123 4567 ', '+358 40 123 4567'],
    ['(040) 123-4567', '(040) 123-4567'],
  ])('accepts %j', (input, expected) => {
    expect(PhoneSchema.parse(input)).toBe(expected);
  });

  it.each(['12345', '1234567890123456', 'abc123456', '+-------', '1+23456789', '040' + ' '.repeat(25) + '1234'])(
    'rejects %j',
    (input) => {
      const result = PhoneSchema.safeParse(input);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.errors[0]!.message).toBe('Phone number is invalid.');
    },
  );

  it('rejects a number', () => {
    expect(PhoneSchema.safeParse(4012345678).success).toBe(false);
  });
});

describe('UpdateProfileSchema', () => {
  it('keeps only the provided fields', () => {
    const name = UpdateProfileSchema.parse({ name: 'Jane' });
    expect(name).toEqual({ name: 'Jane' });
    expect('phone' in name).toBe(false);
    expect(UpdateProfileSchema.parse({ phone: null })).toEqual({ phone: null });
    expect(UpdateProfileSchema.safeParse({ name: 'Jane', phone: '0401234567' }).success).toBe(true);
  });

  it.each([{}, { email: 'x@y.z' }])('rejects %j with the empty-update message', (body) => {
    const result = UpdateProfileSchema.safeParse(body);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.errors[0]!.message).toBe('Provide name or phone to update.');
  });

  it.each([{ name: null }, { name: '' }, { name: '  ', phone: '0401234567' }])('rejects %j', (body) => {
    expect(UpdateProfileSchema.safeParse(body).success).toBe(false);
  });
});
