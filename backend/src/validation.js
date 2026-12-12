import { z } from 'zod';

const email = z.string().trim().toLowerCase().max(254).email('Enter a valid email address.');
const password = z.string().min(8, 'Use at least 8 characters.').max(128, 'Use at most 128 characters.');

export const registrationSchema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters for your name.').max(80),
  email,
  password,
});

export const loginSchema = z.object({ email, password });

export const plateSchema = z.string().trim().toUpperCase()
  .min(2, 'Enter your vehicle plate (2–16 characters).')
  .max(16, 'Your vehicle plate must be 16 characters or fewer.')
  .regex(/^[A-Z0-9 -]+$/, 'Use letters, numbers, spaces, or hyphens for your plate.');
const id = z.number().int().positive().max(2147483647);
const spaceType = z.enum(['standard', 'electric', 'accessible']);

export const reservationSchema = z.object({
  slotId: id,
  vehiclePlate: plateSchema,
  durationMinutes: z.number().int().min(30).max(720).optional(),
});

export const extensionSchema = z.object({ durationMinutes: z.number().int().min(30).max(720).default(60) });
export const vehicleSchema = z.object({
  plate: plateSchema,
  label: z.string().trim().min(1, 'Give your vehicle a name.').max(60),
  type: spaceType.default('standard'),
  isDefault: z.boolean().default(false),
});
export const profileSchema = z.object({
  name: registrationSchema.shape.name,
  email,
  currentPassword: z.string().max(128).optional(),
});
export const passwordChangeSchema = z.object({ currentPassword: password, password });
export const bookingWindowSchema = z.object({
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
});
export const bookingSchema = bookingWindowSchema.extend({ slotId: id, vehiclePlate: plateSchema });
export const slotUpdateSchema = z.object({
  type: spaceType,
  enabled: z.boolean(),
  maintenanceNote: z.string().trim().max(200).default(''),
});
export const roleSchema = z.object({ role: z.enum(['driver', 'admin']) });
export const reasonSchema = z.object({ reason: z.string().trim().min(5, 'Add a reason of at least 5 characters.').max(200) });
export const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(50),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
  search: z.string().trim().max(80).default(''),
  status: z.enum(['all', 'active', 'completed']).default('all'),
});

export function validate(schema, body) {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const error = new Error(result.error.issues[0]?.message || 'Check the submitted details.');
  error.status = 400;
  error.code = 'VALIDATION_ERROR';
  throw error;
}
