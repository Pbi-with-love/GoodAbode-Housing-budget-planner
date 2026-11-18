import { z } from 'zod';
import { NameSchema, EmailSchema, PasswordSchema, PhoneSchema } from '../user/user.schema.js';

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

export const UpdateProfileSchema = z
  .object({
    name: NameSchema.optional(),
    phone: PhoneSchema.optional(),
  })
  .refine((v) => v.name !== undefined || v.phone !== undefined, 'Provide name or phone to update.');

export const ChangePasswordSchema = z.object({
  current_password: z.string().min(1, 'Enter your current password.').max(128),
  new_password: PasswordSchema,
}).refine((v) => v.current_password !== v.new_password, 'Choose a different new password.');

export const ChangeRoleSchema = z.object({
  role: z.enum(['tenant', 'landlord', 'admin'], { message: 'Role must be tenant, landlord or admin.' }),
});

export type RegisterInput = z.infer<typeof RegisterInputSchema>;
export type LoginInput = z.infer<typeof LoginInputSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
