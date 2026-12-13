-- New profiles are private until the student opts in.
-- Paste this whole script into the Supabase SQL editor. Isaac applies it himself.
-- Do not run it from the app, from CI, or against production until that review.
--
-- This changes only the column default. It does not update existing rows,
-- rewrite the table, or change grants. Row level security stays as it is:
-- profiles_select_public still requires is_public = true, so a new row is
-- visible to its owner and hidden from everyone else until they opt in.
-- The column stays NOT NULL. An insert that omits is_public fails closed
-- to private. Running this again sets the same default.

alter table public.profiles
  alter column is_public set default false;
