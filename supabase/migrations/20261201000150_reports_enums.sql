-- Phase 7: a notification category for life-stage checklist reminders. (Its own migration, because
-- a new enum value can't be used in the same transaction that adds it.)
alter type public.pp_notification_category add value if not exists 'checklist';
