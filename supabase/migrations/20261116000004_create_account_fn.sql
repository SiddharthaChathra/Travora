-- Atomic signup: the user row and (for businesses) the business profile are
-- created in one transaction, so a failure can never leave an orphan user.
create function public.create_account(p_user jsonb, p_business jsonb)
returns uuid
language plpgsql
set search_path = public, extensions, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into users (username, email, password_hash, full_name, phone, role, traveller_type, is_private)
  values (
    p_user->>'username',
    p_user->>'email',
    p_user->>'password_hash',
    p_user->>'full_name',
    nullif(p_user->>'phone', ''),
    (p_user->>'role')::account_role,
    (p_user->>'traveller_type')::traveller_type,
    coalesce((p_user->>'is_private')::boolean, false)
  )
  returning id into v_id;

  if p_business is not null then
    insert into business_profiles (
      user_id, business_type, business_name, registration_number, gst_number,
      phone, address, latitude, longitude, website_url, booking_model
    ) values (
      v_id,
      (p_business->>'business_type')::business_type,
      p_business->>'business_name',
      p_business->>'registration_number',
      nullif(p_business->>'gst_number', ''),
      p_business->>'phone',
      p_business->>'address',
      (p_business->>'latitude')::double precision,
      (p_business->>'longitude')::double precision,
      nullif(p_business->>'website_url', ''),
      coalesce(p_business->>'booking_model', 'redirect')
    );
  end if;

  return v_id;
end $$;

revoke execute on function public.create_account(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_account(jsonb, jsonb) to service_role;
