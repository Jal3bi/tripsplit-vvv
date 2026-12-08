import { z } from 'zod';

export const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, 'PIN must be exactly 4 digits.');

export const optionalPinSchema = z
  .string()
  .trim()
  .refine((val) => val === '' || /^\d{4}$/.test(val), {
    message: 'PIN must be 4 digits or left blank.',
  });

export const joinCodeSchema = z
  .string()
  .trim()
  .min(3, 'Join code must be at least 3 characters.')
  .max(12, 'Join code must be at most 12 characters.')
  .transform((v) => v.toUpperCase());

export const createTripSchema = z.object({
  name: z.string().trim().min(1, 'Trip name is required.').max(120),
  origin: z.string().trim().min(1, 'Origin city is required.').max(100),
  destination: z.string().trim().min(1, 'Destination city is required.').max(100),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid start date.'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid end date.'),
  baseCurrency: z.string().trim().min(3).max(5),
  creatorName: z.string().trim().min(1, 'Your name is required.').max(80),
  creatorPasscode: pinSchema,
  creatorUpiId: z.string().trim().max(120).optional(),
  budgetCents: z.number().int().nonnegative().nullable().optional(),
});

export const addMemberSchema = z.object({
  tripId: z.string().min(1),
  name: z.string().trim().min(1, 'Member name is required.').max(80),
  upiId: z.string().trim().max(120).optional(),
  passcode: optionalPinSchema.optional(),
});

export const stopInputSchema = z.object({
  tripId: z.string().min(1),
  name: z.string().trim().min(1, 'Stop name is required.').max(100),
  durationHours: z.number().nonnegative().nullable().optional(),
});

export const expenseInputSchema = z.object({
  tripId: z.string().min(1),
  title: z.string().trim().min(1, 'Expense title is required.').max(140),
  amountCents: z.number().int().positive('Expense amount must be greater than zero.'),
  paidByMemberId: z.string().min(1, 'Select who paid for this expense.'),
  splits: z
    .array(
      z.object({
        memberId: z.string().min(1),
        amountCents: z.number().int().nonnegative(),
        isExplicitOverride: z.boolean(),
      })
    )
    .min(1, 'Select at least one member for the split.'),
});
