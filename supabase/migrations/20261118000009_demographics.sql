-- Optional demographics (travellers choose to share; used only in aggregate for business analytics).
alter table users
  add column birth_year smallint check (birth_year between 1900 and 2100),
  add column gender text check (gender in ('woman', 'man', 'non_binary', 'other'));

-- Anonymous analytics carry the viewer's age band and gender (never the person).
alter table business_events
  add column viewer_age_band text check (viewer_age_band in ('13-17', '18-24', '25-34', '35-44', '45-54', '55+')),
  add column viewer_gender text check (viewer_gender in ('woman', 'man', 'non_binary', 'other'));
