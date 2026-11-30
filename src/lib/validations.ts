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
    // Optional; travellers can share these for anonymous business insights.
    birthYear: z
      .number()
      .int()
      .min(1900)
      .refine((y) => y <= new Date().getUTCFullYear() - 13, 'You need to be at least 13 to use Travora.')
      .nullable()
      .optional(),
    gender: z.enum(['woman', 'man', 'non_binary', 'other']).nullable().optional(),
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
  /** 'close_friends' shows it only to the people on your Close friends list. */
  audience: z.enum(['everyone', 'close_friends']).default('everyone'),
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

// ---------------------------------------------------------------------------
// Phase 4: business profile, offerings, offers, enquiries, reviews, reports
// ---------------------------------------------------------------------------
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, e.g. 09:30.');
const dayHours = z.array(z.tuple([hhmm, hhmm])).max(3);
export const openingHoursSchema = z
  .object({ mon: dayHours, tue: dayHours, wed: dayHours, thu: dayHours, fri: dayHours, sat: dayHours, sun: dayHours })
  .partial()
  .strict();

const imageItem = mediaItem.extend({ type: z.literal('image') });
const phoneLike = trimmed(20).regex(/^\+?[0-9 ()-]{6,20}$/, 'Enter a valid phone number.');

export const businessDetailsSchema = z.object({
  description: trimmed(1000).optional(),
  priceRange: z.number().int().min(1).max(4).nullable().optional(),
  openingHours: openingHoursSchema.optional(),
  amenities: z.array(trimmed(40).min(1)).max(30).optional(),
  whatsapp: z.union([phoneLike, z.literal('')]).optional(),
  photos: z.array(imageItem).max(12).optional(),
  /** Travel agencies only: destinations they run trips to (used by the trip planner). */
  destinations: z.array(trimmed(60).min(2, 'Destination names need at least 2 characters.')).max(20, 'Up to 20 destinations.').optional(),
});

const money = z.number().min(0).max(10_000_000);
export const offeringSchema = z
  .object({
    kind: z.enum(['package', 'room', 'menu_item', 'service']),
    title: trimmed(120).min(1, 'Give it a name.'),
    description: trimmed(1500).default(''),
    priceFrom: money.nullable().optional(),
    priceTo: money.nullable().optional(),
    priceUnit: trimmed(30).optional(),
    durationDays: z.number().int().min(1).max(60).nullable().optional(),
    photos: z.array(imageItem).max(6).default([]),
    isActive: z.boolean().default(true),
  })
  .refine((o) => o.priceTo == null || (o.priceFrom != null && o.priceTo >= o.priceFrom), {
    message: 'The top of the price range must be at least the starting price.',
    path: ['priceTo'],
  });

export const offerSchema = z
  .object({
    title: trimmed(100).min(1, 'Give the offer a title.'),
    description: trimmed(600).default(''),
    discountLabel: trimmed(40).optional(),
    code: trimmed(30).regex(/^[A-Za-z0-9_-]*$/, 'Use letters, numbers, - or _.').optional(),
    offeringId: z.string().uuid().nullable().optional(),
    startsAt: z.string().datetime({ offset: true }).optional(),
    endsAt: z.string().datetime({ offset: true }),
  })
  .refine((o) => new Date(o.endsAt).getTime() > Date.now(), { message: 'The end date must be in the future.', path: ['endsAt'] })
  .refine((o) => new Date(o.endsAt).getTime() - Date.now() <= 180 * 86_400_000, { message: 'Offers can run for up to 180 days.', path: ['endsAt'] })
  .refine((o) => !o.startsAt || new Date(o.startsAt) < new Date(o.endsAt), { message: 'The offer must start before it ends.', path: ['startsAt'] });

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-24.');
const todayIso = () => new Date().toISOString().slice(0, 10);

export const enquirySchema = z.object({
  offeringId: z.string().uuid().nullable().optional(),
  offerId: z.string().uuid().nullable().optional(),
  travelDate: isoDate.refine((d) => d >= todayIso(), 'Pick today or a future date.').nullable().optional(),
  nights: z.number().int().min(1).max(60).nullable().optional(),
  adults: z.number().int().min(1).max(50).default(1),
  children: z.number().int().min(0).max(50).default(0),
  message: trimmed(1000).min(1, 'Tell them what you need.'),
  contactPhone: z.union([phoneLike, z.literal('')]).optional(),
});

export const enquiryUpdateSchema = z.object({
  status: z.enum(['replied', 'completed', 'declined']),
  reply: trimmed(1000).optional(),
});

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  text: trimmed(2000).min(10, 'Write at least a sentence (10+ characters).'),
  photos: z.array(imageItem).max(4).default([]),
  visitedOn: isoDate.refine((d) => d <= todayIso(), 'The visit date can’t be in the future.').nullable().optional(),
});

export const reviewReplySchema = z.object({ reply: trimmed(1000).min(1, 'Write a reply.') });

export const reportSchema = z.object({
  targetType: z.enum(['review', 'post', 'comment', 'user']),
  targetId: z.string().uuid(),
  reason: z.enum(['spam', 'fake', 'offensive', 'harassment', 'misleading', 'other']),
  details: trimmed(500).optional(),
});

export const businessEventSchema = z.object({
  type: z.enum(['cta_click', 'offering_view', 'offer_view', 'website_click', 'promo_click']),
  detail: z.string().regex(/^[a-z0-9_-]{1,40}$/).optional(),
  postId: z.string().uuid().optional(),
});

export const promoteSchema = z.object({
  postId: z.string().uuid(),
  days: z.number().int().min(1).max(14),
  cta: z.enum(['enquire', 'book', 'call', 'whatsapp', 'directions', 'website']).nullable().optional(),
  offerId: z.string().uuid().nullable().optional(),
});

export const moderationSchema = z.object({
  action: z.enum(['dismiss', 'hide', 'restore', 'remove']),
  note: trimmed(500).optional(),
});

// ---------------------------------------------------------------------------
// Profile editing (traveller and business account basics) and demographics
// ---------------------------------------------------------------------------
const thisYear = () => new Date().getUTCFullYear();
export const birthYearSchema = z
  .number()
  .int()
  .min(1900)
  .refine((y) => y <= thisYear() - 13, 'You need to be at least 13 to use Travora.');
export const genderSchema = z.enum(['woman', 'man', 'non_binary', 'other']);

export const profileUpdateSchema = z.object({
  fullName: trimmed(100).min(1, 'Enter your name.').optional(),
  username: usernameSchema.optional(),
  bio: trimmed(300).optional(),
  websiteUrl: optionalUrl,
  country: trimmed(60).optional(),
  avatarUrl: z.string().url().max(1000).nullable().optional(),
  birthYear: birthYearSchema.nullable().optional(),
  gender: genderSchema.nullable().optional(),
});

/** A creator asking for the verified badge: links to their public channels, not ID documents. */
export const creatorVerificationSchema = z.object({
  category: z.enum(['vlogger', 'photographer', 'guide', 'writer']),
  links: z
    .array(z.string().trim().url('Enter full links, starting with https://').max(300).refine((u) => u.startsWith('https://'), 'Links must start with https://'))
    .min(1, 'Add at least one link to your channel or work.')
    .max(5),
  about: z.string().trim().min(20, 'Tell us a little more (at least 20 characters).').max(1000),
});
