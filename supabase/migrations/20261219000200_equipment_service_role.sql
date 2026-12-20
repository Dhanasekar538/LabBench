-- LAB-2 follow-up: let server-side code and the seed/test scripts (service_role) read and change equipment.
-- 20261219000100_us002_equipment.sql granted SELECT to authenticated only, so service_role got 42501 on this table
-- (the same gap LAB-1 fixed for profiles in 20261219000002). Additive grant only; the applied migration is unchanged.
-- Signed off by THARUN on 2026-12-20 (new database permission, per CLAUDE.md), stated in chat by the user.
grant select, insert, update, delete on table public.equipment to service_role;
