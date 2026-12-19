-- LAB-1 FIX-001: let the seed script (service_role) read and insert profiles.
-- Additive grant only; 20261219000001_profiles.sql is unchanged.
grant select, insert on table public.profiles to service_role;
