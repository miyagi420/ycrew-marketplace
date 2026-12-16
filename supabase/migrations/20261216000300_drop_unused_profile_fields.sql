-- Data minimisation: remove two crew profile columns the app never uses.
--
-- `nationality` was in the first schema but is not asked for, shown or used
-- for matching (the product does not collect nationality, see CLAUDE.md), and
-- `photo_url` was never wired to any screen. Holding personal data with no
-- purpose goes against GDPR Art. 5(1)(c), so the columns go.
--
-- DATA DELETION: when pushed to a cloud project this permanently removes any
-- value still stored in these two columns.

alter table public.crew_profiles drop column if exists nationality;
alter table public.crew_profiles drop column if exists photo_url;
