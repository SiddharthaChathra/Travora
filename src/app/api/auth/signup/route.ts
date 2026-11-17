import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/server/db';
import { ApiError, clientIp, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { BCRYPT_COST, audit, ensureDevice, loadClientUser, startSession } from '@/lib/server/auth';
import { mayBePrivate } from '@/lib/server/privacy';
import { signupSchema } from '@/lib/validations';

export const POST = route(async (req) => {
  await rateLimit('signup', clientIp(req));
  const input = await parseJson(req, signupSchema);

  const travellerType = input.role === 'traveller' ? (input.travellerType ?? 'normal') : null;
  const isPrivate = mayBePrivate(input.role, travellerType) ? (input.isPrivate ?? false) : false;
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);

  const business = input.role === 'business' && input.businessProfile
    ? {
        business_type: input.businessProfile.businessType,
        business_name: input.businessProfile.businessName,
        registration_number: input.businessProfile.registrationNumber,
        gst_number: input.businessProfile.gstNumber ?? null,
        phone: input.businessProfile.phone,
        address: input.businessProfile.address,
        latitude: input.businessProfile.latitude ?? null,
        longitude: input.businessProfile.longitude ?? null,
        website_url: input.businessProfile.websiteUrl ?? null,
        booking_model: input.businessProfile.bookingModel,
      }
    : null;

  const { data: userId, error } = await db().rpc('create_account', {
    p_user: {
      username: input.username,
      email: input.email,
      password_hash: passwordHash,
      full_name: input.fullName,
      phone: input.phone ?? null,
      role: input.role,
      traveller_type: travellerType,
      is_private: isPrivate,
    },
    p_business: business,
  });

  if (error) {
    if (error.code === '23505') {
      const field = error.message.includes('email') ? 'email' : 'username';
      throw new ApiError(409, 'ALREADY_EXISTS', field === 'email'
        ? 'An account with this email already exists. Try logging in instead.'
        : 'That username is taken. Please choose another.', { [field]: ['Already in use.'] });
    }
    throw error;
  }

  // Optional demographics (travellers only; never shown individually).
  if (input.role === 'traveller' && (input.birthYear || input.gender)) {
    const { error: demoError } = await db().from('users').update({ birth_year: input.birthYear ?? null, gender: input.gender ?? null }).eq('id', userId as string);
    if (demoError) console.error('[signup] could not save demographics:', demoError);
  }

  // Businesses submit registration details at signup; they wait for review.
  if (input.role === 'business') {
    const { error: statusError } = await db().from('business_profiles').update({ verification_status: 'pending', submitted_at: new Date().toISOString() }).eq('user_id', userId as string);
    if (statusError) console.error('[signup] could not mark business pending:', statusError);
  }

  const user = await loadClientUser(userId as string);
  if (!user) throw new Error('Account created but could not be loaded');

  const res = NextResponse.json({ success: true, user }, { status: 201 });
  const deviceId = ensureDevice(req, res);
  await startSession(res, deviceId, { id: user.id, username: user.username, role: user.role }, {
    userAgent: req.headers.get('user-agent'),
    ipAddress: clientIp(req),
  });
  await audit('auth.signup', { userId: user.id, req, metadata: { role: user.role } });
  return res;
});
