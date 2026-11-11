import { z } from 'zod';
import { NameSchema, EmailSchema, PasswordSchema } from '../user/user.schema.js';

export const RegisterInputSchema = z.object({
  name: NameSchema,
  email: EmailSchema,
  password: PasswordSchema,
  role: z.enum(['tenant', 'landlord'], { message: 'Role must be tenant or landlord.' }).optional(),
});

export const LoginInputSchema = z.object({
  email: EmailSchema,
  password: PasswordSchema,
});

export const UpdateProfileSchema = z.object({
  name: NameSchema,
});

export type RegisterInput = z.infer<typeof RegisterInputSchema>;
export type LoginInput = z.infer<typeof LoginInputSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
