ALTER TABLE public."blogs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."jokes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."rate_limit_buckets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Audit tables created by 0002 and 0004 are not declared in db/schema.js; IF EXISTS because a
-- database whose baseline was only marked as applied may not have them.
ALTER TABLE IF EXISTS public."jokes_top10_rank_backup_0002" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE IF EXISTS public."blogs_featured_slot_backup_0004" ENABLE ROW LEVEL SECURITY;
