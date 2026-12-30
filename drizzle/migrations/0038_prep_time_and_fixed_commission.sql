ALTER TABLE "vendors" ADD COLUMN IF NOT EXISTS "avg_prep_time_minutes" integer;
--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "prep_time_minutes" integer;
--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL;
--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision;
--> statement-breakpoint
ALTER TABLE "vendor_products" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL;
--> statement-breakpoint
ALTER TABLE "vendor_products" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision;
--> statement-breakpoint
ALTER TABLE "revenue_config" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL;
--> statement-breakpoint
ALTER TABLE "revenue_config" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision;
--> statement-breakpoint
ALTER TABLE "grocery_orders" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL;
--> statement-breakpoint
ALTER TABLE "grocery_orders" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision;
--> statement-breakpoint
ALTER TABLE "food_orders" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL;
--> statement-breakpoint
ALTER TABLE "food_orders" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision;
