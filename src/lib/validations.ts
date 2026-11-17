import { z } from 'zod';
import { GSTIN_MESSAGES, gstinProblem } from './gstin';

const trimmed = (max: number) => z.string().trim().max(max);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._]{3,30}$/, 'Use 3–30 characters: letters, numbers, dots or underscores.');

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);

/** Mirrors the client-side checklist in the signup form. */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .regex(/[a-z]/, 'Add a lowercase letter.')
  .regex(/[A-Z]/, 'Add an uppercase letter.')
  .regex(/[0-9]/, 'Add a number.')
  .regex(/[^A-Za-z0-9]/, 'Add a symbol.');

const optionalUrl = z
  .string()
  .trim()
  .url('Enter a valid URL, including https://')
  .refine((u) => /^https?:\/\//i.test(u), 'Only http and https links are allowed.')
  .optional()
  .or(z.literal('').transform(() => undefined));

/** Indian GSTIN: 2-digit state code, PAN, entity number, Z, checksum. */
export const gstSchema = z
  .string()
  .trim()
  .toUpperCase()
  .superRefine((g, ctx) => {
    const problem = gstinProblem(g);
    if (problem) ctx.addIssue({ code: 'custom', message: GSTIN_MESSAGES[problem] });
  });

export const businessProfileSchema = z.object({
  businessType: z.enum(['agency', 'hotel', 'restaurant']),
  businessName: trimmed(100).min(1, 'Business name is required.'),
  registrationNumber: trimmed(100).min(1, 'Registration number is required.'),
  gstNumber: gstSchema.optional().or(z.literal('').transform(() => undefined)),
  phone: trimmed(20).min(6, 'Enter a contact number.'),
  address: trimmed(255).min(5, 'Enter the full address.'),
  latitude: z.number({ error: 'Drop a pin on the map.' }).min(-90).max(90),
  longitude: z.number({ error: 'Drop a pin on the map.' }).min(-180).max(180),
  websiteUrl: optionalUrl,
  bookingModel: z.enum(['direct', 'redirect']).default('redirect'),
});

export const signupSchema = z
  .object({
    role: z.enum(['traveller', 'business']),
    username: usernameSchema,
    email: emailSchema,
    password: passwordSchema,
    fullName: trimmed(100).min(1, 'Full name is required.'),
    phone: trimmed(20).optional(),
    travellerType: z.enum(['normal', 'vlogger']).optional(),
    isPrivate: z.boolean().optional(),
    businessProfile: businessProfileSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'business' && !data.businessProfile) {
      ctx.addIssue({ code: 'custom', path: ['businessProfile'], message: 'Business details are required.' });
    }
  });

export const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1, 'Enter your username or email.').max(254),
  password: z.string().min(1, 'Enter your password.').max(128),
});

export const forgotPasswordSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1).max(254),
});

export const verifyCodeSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1).max(254),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
});

export const resetPasswordSchema = verifyCodeSchema.extend({
  newPassword: passwordSchema,
});

export const switchAccountSchema = z.object({
  targetUserId: z.string().uuid(),
});

export const updateAccountTypeSchema = z.object({
  travellerType: z.enum(['normal', 'vlogger']),
  /** Required when switching back to normal: keep public or go private. */
  isPrivate: z.boolean().optional(),
});

export const privacySchema = z.object({ isPrivate: z.boolean() });

const mediaItem = z.object({
  url: z.string().url().max(1000),
  type: z.enum(['image', 'video']),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

export const createPostSchema = z.object({
  kind: z.enum(['post', 'reel', 'vlog']).default('post'),
  caption: trimmed(2200).default(''),
  location: trimmed(100).optional(),
  media: z.array(mediaItem).min(1, 'Add at least one photo or video.').max(10),
  tags: z.array(trimmed(50)).max(30).optional(),
});

export const createCommentSchema = z.object({
  text: trimmed(1000).min(1, 'Comment cannot be empty.'),
});

export const createStorySchema = z.object({
  mediaUrl: z.string().url().max(1000),
  mediaType: z.enum(['image', 'video']).default('image'),
  caption: trimmed(300).optional(),
});

export const createMessageSchema = z.object({
  receiverUsername: usernameSchema,
  text: trimmed(1000).min(1, 'Message cannot be empty.'),
});

export const uploadRequestSchema = z.object({
  files: z
    .array(
      z.object({
        name: trimmed(255).min(1),
        size: z.number().int().positive(),
        contentType: trimmed(100),
      }),
    )
    .min(1, 'No files to upload.')
    .max(10, 'Upload at most 10 files at a time.'),
});

export const uploadCompleteSchema = z.object({
  paths: z.array(z.string().max(100)).min(1).max(10),
});

export const feedQuerySchema = z.object({
  cursor: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const reviewDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject', 'revoke']),
  note: z.string().trim().max(500).optional(),
});

export const verificationListSchema = z.object({
  status: z.enum(['pending', 'verified', 'rejected']).default('pending'),
});
