import { z } from 'zod';

export const createUserSchema = z.object({
  firstName: z.string().min(1).max(100).trim(),
  lastName: z.string().min(1).max(100).trim(),
  email: z.string().email().max(255).toLowerCase().trim(),
  password: z.string().min(1).max(100),
  role: z.enum(['admin', 'agente', 'usuario']).optional(),
  phone: z.string().max(50).nullable().optional(),
  description: z.string().nullable().optional(),
  license: z.string().max(255).nullable().optional(),
});

export const updateUserSchema = z.object({
  firstName: z.string().min(1).max(100).trim(),
  lastName: z.string().min(1).max(100).trim(),
  email: z.string().email().max(255).toLowerCase().trim(),
  password: z.string().max(100).optional(),
  role: z.enum(['admin', 'agente', 'usuario']).optional(),
  phone: z.string().max(50).nullable().optional(),
  description: z.string().nullable().optional(),
  license: z.string().max(255).nullable().optional(),
});

export type CreateUserDTO = z.infer<typeof createUserSchema>;
export type UpdateUserDTO = z.infer<typeof updateUserSchema>;

export const createUserJsonSchema = {
  type: 'object',
  required: ['firstName', 'lastName', 'email', 'password'],
  properties: {
    firstName: { type: 'string', minLength: 1, maxLength: 100 },
    lastName: { type: 'string', minLength: 1, maxLength: 100 },
    email: { type: 'string', format: 'email', maxLength: 255 },
    password: { type: 'string', minLength: 1, maxLength: 100 },
    role: { type: 'string', enum: ['admin', 'agente', 'usuario'] },
    phone: { type: ['string', 'null'], maxLength: 50 },
    description: { type: ['string', 'null'] },
    license: { type: ['string', 'null'], maxLength: 255 },
  },
} as const;

export const updateUserJsonSchema = {
  type: 'object',
  required: ['firstName', 'lastName', 'email'],
  properties: {
    firstName: { type: 'string', minLength: 1, maxLength: 100 },
    lastName: { type: 'string', minLength: 1, maxLength: 100 },
    email: { type: 'string', format: 'email', maxLength: 255 },
    password: { type: 'string', maxLength: 100 },
    role: { type: 'string', enum: ['admin', 'agente', 'usuario'] },
    phone: { type: ['string', 'null'], maxLength: 50 },
    description: { type: ['string', 'null'] },
    license: { type: ['string', 'null'], maxLength: 255 },
  },
} as const;
