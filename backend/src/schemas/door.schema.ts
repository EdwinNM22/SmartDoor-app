import { z } from 'zod';

export const createDoorSchema = z.object({
  name: z.string().min(1).max(255).trim(),
  location: z.string().max(255).trim().optional(),
  deviceId: z.string().min(1).max(255).trim(),
});

export const updateDoorSchema = z.object({
  name: z.string().min(1).max(255).trim().optional(),
  location: z.string().max(255).trim().optional(),
  isLocked: z.boolean().optional(),
  lastOpenedAt: z.string().datetime().nullable().optional(),
  deviceId: z.string().max(255).nullable().optional(),
});

export const createCardSchema = z.object({
  registeredName: z.string().min(1).max(255).trim(),
  /** If provided (e.g. from phone NFC), the card is authorized immediately; ESP syncs via cards_updated. */
  cardUid: z.string().max(32).trim().optional(),
});

export const updateCardSchema = z.object({
  registeredName: z.string().min(1).max(255).trim(),
});

export type CreateDoorDTO = z.infer<typeof createDoorSchema>;
export type UpdateDoorDTO = z.infer<typeof updateDoorSchema>;
export type CreateCardDTO = z.infer<typeof createCardSchema>;
export type UpdateCardDTO = z.infer<typeof updateCardSchema>;

export const createDoorJsonSchema = {
  type: 'object',
  required: ['name', 'deviceId'],
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 255 },
    location: { type: 'string', maxLength: 255 },
    deviceId: { type: 'string', minLength: 1, maxLength: 255 },
  },
} as const;

export const updateDoorJsonSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 255 },
    location: { type: 'string', maxLength: 255 },
    isLocked: { type: 'boolean' },
    lastOpenedAt: { type: ['string', 'null'], format: 'date-time' },
    deviceId: { type: ['string', 'null'], maxLength: 255 },
  },
} as const;

export const createCardJsonSchema = {
  type: 'object',
  required: ['registeredName'],
  properties: {
    registeredName: { type: 'string', minLength: 1, maxLength: 255 },
    cardUid: { type: 'string', maxLength: 32 },
  },
} as const;

export const updateCardJsonSchema = {
  type: 'object',
  required: ['registeredName'],
  properties: {
    registeredName: { type: 'string', minLength: 1, maxLength: 255 },
  },
} as const;
