-- Travel agencies list the destinations they run trips to. Shown on their profile and used by the
-- AI trip planner to suggest agencies for a traveller's destination (matched by place name).
alter table business_profiles
  add column destinations text[] not null default '{}'
    check (cardinality(destinations) <= 20);
