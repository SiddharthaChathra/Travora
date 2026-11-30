-- Indexes for foreign keys flagged by the Supabase performance advisor (2026-11-21).
-- Without them, deleting an account (ON DELETE CASCADE / SET NULL) scans these tables in full.
create index if not exists comments_author_idx on comments (author_id);
create index if not exists device_sessions_user_idx on device_sessions (user_id);
create index if not exists messages_sender_idx on messages (sender_id);
create index if not exists messages_receiver_idx on messages (receiver_id);
create index if not exists notifications_actor_idx on notifications (actor_id);
create index if not exists notifications_post_idx on notifications (post_id);
create index if not exists post_likes_user_idx on post_likes (user_id);
create index if not exists post_saves_post_idx on post_saves (post_id);
create index if not exists story_views_viewer_idx on story_views (viewer_id);
create index if not exists reviews_author_idx on reviews (author_id);
create index if not exists reviews_enquiry_idx on reviews (enquiry_id);
create index if not exists reports_resolved_by_idx on reports (resolved_by);
create index if not exists business_profiles_reviewed_by_idx on business_profiles (reviewed_by);
create index if not exists business_events_post_idx on business_events (post_id);
create index if not exists business_offers_offering_idx on business_offers (offering_id);
create index if not exists enquiries_offering_idx on enquiries (offering_id);
create index if not exists enquiries_offer_idx on enquiries (offer_id);
create index if not exists posts_offer_idx on posts (offer_id);
