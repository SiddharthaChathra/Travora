import 'server-only';
import { db, must } from './db';
import { notFound } from './http';
import { canViewContent } from './privacy';

interface ProfileRow {
  id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
  bio: string | null;
  website_url: string | null;
  role: 'traveller' | 'business';
  traveller_type: 'normal' | 'vlogger' | null;
  is_private: boolean;
  is_verified: boolean;
  created_at: string;
}

interface BusinessRow {
  business_type: 'agency' | 'hotel' | 'restaurant';
  business_name: string;
  phone: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  website_url: string | null;
  booking_model: 'direct' | 'redirect';
  verification_status: 'unverified' | 'pending' | 'verified' | 'rejected';
}

const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
  const { count: n, error } = await q;
  if (error) throw error;
  return n ?? 0;
};

/** Loads a user by username for a viewer. Blocked pairs get 404, as if the account didn't exist. */
export async function loadProfileOwner(username: string, viewerId: string | null) {
  const user = must(
    await db()
      .from('users')
      .select('id, username, full_name, avatar_url, bio, website_url, role, traveller_type, is_private, is_verified, created_at')
      .eq('username', username.toLowerCase())
      .maybeSingle(),
  ) as ProfileRow | null;
  if (!user) throw notFound('This account doesn’t exist.');
  if (!viewerId || viewerId === user.id) {
    return { user, followStatus: 'none' as const, followsYou: false, canView: !user.is_private || viewerId === user.id };
  }

  const [outgoing, incoming, blockedByViewer, blockedByOwner] = await Promise.all([
    db().from('follows').select('status').eq('follower_id', viewerId).eq('following_id', user.id).maybeSingle(),
    db().from('follows').select('status').eq('follower_id', user.id).eq('following_id', viewerId).eq('status', 'accepted').maybeSingle(),
    db().from('blocks').select('blocker_id').eq('blocker_id', viewerId).eq('blocked_id', user.id).maybeSingle(),
    db().from('blocks').select('blocker_id').eq('blocker_id', user.id).eq('blocked_id', viewerId).maybeSingle(),
  ]);
  if (must(blockedByViewer) !== null || must(blockedByOwner) !== null) throw notFound('This account doesn’t exist.');
  const follow = must(outgoing) as { status: 'pending' | 'accepted' } | null;
  const followStatus = follow?.status ?? ('none' as const);
  const canView = canViewContent(viewerId, { id: user.id, isPrivate: user.is_private }, { follows: followStatus === 'accepted', blocked: false });
  return { user, followStatus, followsYou: must(incoming) !== null, canView };
}

/** Public profile: what anyone may see about an account, plus the viewer's relationship to it. */
export async function publicProfile(username: string, viewerId: string | null) {
  const { user, followStatus, followsYou, canView } = await loadProfileOwner(username, viewerId);

  const [posts, followers, following, business, mutual] = await Promise.all([
    count(db().from('posts').select('id', { count: 'exact', head: true }).eq('author_id', user.id)),
    count(db().from('follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', user.id).eq('status', 'accepted')),
    count(db().from('follows').select('following_id', { count: 'exact', head: true }).eq('follower_id', user.id).eq('status', 'accepted')),
    user.role === 'business'
      ? db()
          .from('business_profiles')
          .select('business_type, business_name, phone, address, latitude, longitude, website_url, booking_model, verification_status')
          .eq('user_id', user.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    mutualFollowers(viewerId, user.id),
  ]);
  const b = must(business) as BusinessRow | null;

  return {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    avatarUrl: user.avatar_url,
    bio: user.bio,
    websiteUrl: user.website_url,
    role: user.role,
    travellerType: user.traveller_type,
    isPrivate: user.is_private,
    isVerified: user.is_verified,
    joinedAt: user.created_at,
    counts: { posts, followers, following },
    isMe: viewerId === user.id,
    followStatus,
    followsYou,
    /** False for private accounts the viewer doesn't follow: header only, no posts. */
    canViewContent: canView,
    mutualFollowers: mutual,
    business: b
      ? {
          businessType: b.business_type,
          businessName: b.business_name,
          verificationStatus: b.verification_status,
          // Contact and location are public so travellers can reach the business.
          phone: b.phone,
          address: b.address,
          latitude: b.latitude,
          longitude: b.longitude,
          websiteUrl: b.website_url,
          bookingModel: b.booking_model,
        }
      : null,
  };
}
export type PublicProfile = Awaited<ReturnType<typeof publicProfile>>;

/** People the viewer follows who also follow this account ("Followed by …"). */
async function mutualFollowers(viewerId: string | null, ownerId: string) {
  if (!viewerId || viewerId === ownerId) return { sample: [] as string[], total: 0 };
  const mine = must(
    await db().from('follows').select('following_id').eq('follower_id', viewerId).eq('status', 'accepted').limit(1000),
  ) as { following_id: string }[];
  if (mine.length === 0) return { sample: [], total: 0 };
  const rows = must(
    await db()
      .from('follows')
      .select('follower_id, users!follows_follower_id_fkey(username)')
      .eq('following_id', ownerId)
      .eq('status', 'accepted')
      .in('follower_id', mine.map((m) => m.following_id))
      .limit(200),
  ) as unknown as { follower_id: string; users: { username: string } | null }[];
  return { sample: rows.slice(0, 2).map((r) => r.users?.username ?? '').filter(Boolean), total: rows.length };
}
