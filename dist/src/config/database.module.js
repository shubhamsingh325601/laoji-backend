"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.DatabaseModule = exports.DRIZZLE = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const node_postgres_1 = require("drizzle-orm/node-postgres");
const pg_1 = require("pg");
const schema = __importStar(require("../../drizzle/schema"));
exports.DRIZZLE = Symbol('DRIZZLE');
let DatabaseModule = class DatabaseModule {
};
exports.DatabaseModule = DatabaseModule;
exports.DatabaseModule = DatabaseModule = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({
        providers: [
            {
                provide: exports.DRIZZLE,
                inject: [config_1.ConfigService],
                useFactory: async (config) => {
                    const pool = new pg_1.Pool({ connectionString: config.get('DATABASE_URL') });
                    const runQuery = async (query) => {
                        try {
                            await pool.query(query);
                        }
                        catch (err) {
                            console.warn('[DB Init] Auto-migration notice:', err?.message || err);
                        }
                    };
                    const statements = [
                        `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "wholesale_price" double precision`,
                        `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "selling_price" double precision`,
                        `ALTER TABLE "vendor_products" ADD COLUMN IF NOT EXISTS "wholesale_price" double precision`,
                        `ALTER TABLE "vendor_products" ADD COLUMN IF NOT EXISTS "commission_pct" double precision`,
                        `ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "commission_pct" double precision`,
                        `ALTER TABLE "device_tokens" ADD COLUMN IF NOT EXISTS "notification_sound" varchar(40)`,
                        `ALTER TABLE "vendors" ADD COLUMN IF NOT EXISTS "schedule_state" boolean`,
                        `ALTER TABLE "grocery_orders" ADD COLUMN IF NOT EXISTS "rider_payout" double precision`,
                        `ALTER TABLE "food_orders" ADD COLUMN IF NOT EXISTS "rider_payout" double precision`,
                        `ALTER TABLE "grocery_orders" ADD COLUMN IF NOT EXISTS "payment_method" varchar(30)`,
                        `ALTER TABLE "food_orders" ADD COLUMN IF NOT EXISTS "payment_method" varchar(30)`,
                        `ALTER TABLE "grocery_orders" ADD COLUMN IF NOT EXISTS "wallet_amount" double precision DEFAULT 0 NOT NULL`,
                        `ALTER TABLE "food_orders" ADD COLUMN IF NOT EXISTS "wallet_amount" double precision DEFAULT 0 NOT NULL`,
                        `ALTER TYPE "payment_provider" ADD VALUE IF NOT EXISTS 'wallet'`,
                        `ALTER TABLE "vendors" ADD COLUMN IF NOT EXISTS "image_url" text`,
                        `UPDATE "vendors" v SET "image_url" = r."image_url" FROM "restaurants" r WHERE r."vendor_id" = v."id" AND (v."image_url" IS NULL OR v."image_url" = '') AND r."image_url" IS NOT NULL AND r."image_url" != ''`,
                        `UPDATE "restaurants" r SET "image_url" = v."image_url" FROM "vendors" v WHERE r."vendor_id" = v."id" AND (r."image_url" IS NULL OR r."image_url" = '') AND v."image_url" IS NOT NULL AND v."image_url" != ''`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "vendor_id" uuid`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "customer_id" uuid`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "source_order_id" uuid`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "beneficiary_user_id" uuid`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "show_in_app" boolean NOT NULL DEFAULT true`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "affiliate_commission_type" varchar(20)`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "affiliate_commission_value" double precision`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "max_uses_per_user" integer`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "max_total_uses" integer`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "total_redemptions" integer NOT NULL DEFAULT 0`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "starts_at" timestamp with time zone`,
                        `ALTER TABLE "coupons" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone`,
                        `CREATE TABLE IF NOT EXISTS "wallets" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            "user_id" uuid NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
            "balance" double precision NOT NULL DEFAULT 0,
            "total_earned" double precision NOT NULL DEFAULT 0,
            "total_withdrawn" double precision NOT NULL DEFAULT 0,
            "created_at" timestamp with time zone NOT NULL DEFAULT now(),
            "updated_at" timestamp with time zone NOT NULL DEFAULT now()
          )`,
                        `CREATE TABLE IF NOT EXISTS "wallet_transactions" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            "wallet_id" uuid NOT NULL REFERENCES "wallets"("id") ON DELETE CASCADE,
            "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
            "amount" double precision NOT NULL,
            "type" varchar(30) NOT NULL,
            "status" varchar(20) NOT NULL DEFAULT 'completed',
            "description" text NOT NULL,
            "order_id" uuid,
            "order_type" varchar(20),
            "coupon_code" varchar(50),
            "metadata" jsonb,
            "created_at" timestamp with time zone NOT NULL DEFAULT now()
          )`,
                        `CREATE TABLE IF NOT EXISTS "withdrawal_requests" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
            "wallet_id" uuid NOT NULL REFERENCES "wallets"("id") ON DELETE CASCADE,
            "amount" double precision NOT NULL,
            "payout_method" varchar(20) NOT NULL,
            "upi_id" varchar(100),
            "bank_account" varchar(50),
            "bank_ifsc" varchar(20),
            "account_holder_name" varchar(200),
            "status" varchar(20) NOT NULL DEFAULT 'pending',
            "admin_notes" text,
            "processed_at" timestamp with time zone,
            "created_at" timestamp with time zone NOT NULL DEFAULT now()
          )`,
                        `CREATE TABLE IF NOT EXISTS "vendor_discounts" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            "vendor_id" uuid NOT NULL REFERENCES "vendors"("id") ON DELETE CASCADE,
            "title" varchar(150) NOT NULL,
            "scope" varchar(30) NOT NULL DEFAULT 'entire_store',
            "product_id" uuid REFERENCES "products"("id") ON DELETE SET NULL,
            "menu_item_id" uuid REFERENCES "menu_items"("id") ON DELETE SET NULL,
            "discount_type" varchar(20) NOT NULL DEFAULT 'percentage',
            "discount_value" double precision NOT NULL DEFAULT 0,
            "max_discount" double precision,
            "min_order_value" double precision NOT NULL DEFAULT 0,
            "total_usage_limit" integer,
            "usage_count" integer NOT NULL DEFAULT 0,
            "per_user_limit" integer NOT NULL DEFAULT 1,
            "start_time" varchar(10),
            "end_time" varchar(10),
            "start_date" date,
            "end_date" date,
            "is_active" boolean NOT NULL DEFAULT true,
            "created_at" timestamp with time zone NOT NULL DEFAULT now(),
            "updated_at" timestamp with time zone NOT NULL DEFAULT now()
          )`,
                        `CREATE TABLE IF NOT EXISTS "vendor_discount_redemptions" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            "discount_id" uuid NOT NULL REFERENCES "vendor_discounts"("id") ON DELETE CASCADE,
            "vendor_id" uuid NOT NULL REFERENCES "vendors"("id") ON DELETE CASCADE,
            "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
            "order_id" uuid,
            "created_at" timestamp with time zone NOT NULL DEFAULT now()
          )`,
                        `CREATE TABLE IF NOT EXISTS "vendor_withdrawals" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            "vendor_id" uuid NOT NULL REFERENCES "vendors"("id") ON DELETE CASCADE,
            "amount" double precision NOT NULL,
            "available_before" double precision NOT NULL,
            "status" varchar(20) NOT NULL DEFAULT 'pending',
            "payout_method" varchar(20) NOT NULL,
            "upi_id" varchar(100),
            "bank_account" varchar(50),
            "bank_ifsc" varchar(20),
            "period_start" timestamp with time zone,
            "period_end" timestamp with time zone NOT NULL,
            "rejection_reason" text,
            "payout_reference" varchar(100),
            "processed_by" uuid REFERENCES "users"("id"),
            "processed_at" timestamp with time zone,
            "created_at" timestamp with time zone NOT NULL DEFAULT now()
          )`,
                        `CREATE UNIQUE INDEX IF NOT EXISTS "vendor_withdrawals_one_pending_idx" ON "vendor_withdrawals" ("vendor_id") WHERE "status" = 'pending'`,
                        `CREATE INDEX IF NOT EXISTS "vendor_withdrawals_vendor_idx" ON "vendor_withdrawals" ("vendor_id", "created_at")`,
                        `CREATE TABLE IF NOT EXISTS "rider_payout_tiers" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "from_km" double precision NOT NULL,
            "to_km" double precision,
            "amount" double precision NOT NULL,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL
          )`,
                        `CREATE TABLE IF NOT EXISTS "platform_settings" (
            "key" varchar(100) PRIMARY KEY,
            "value" text NOT NULL,
            "description" text,
            "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
            "updated_by" uuid REFERENCES "users"("id")
          )`,
                        `INSERT INTO "platform_settings" ("key", "value", "description")
           VALUES ('vendor_min_withdrawal_limit', '500', 'Default minimum withdrawal limit for vendors in INR')
           ON CONFLICT ("key") DO NOTHING`,
                        `INSERT INTO "platform_settings" ("key", "value", "description")
           VALUES ('customer_upi_vpa', '8005949152-3@ybl', 'Default customer UPI payment VPA address')
           ON CONFLICT ("key") DO NOTHING`,
                        `INSERT INTO "platform_settings" ("key", "value", "description")
           VALUES ('customer_upi_payee_name', 'Laoji', 'Default customer UPI payee name')
           ON CONFLICT ("key") DO NOTHING`,
                        `CREATE TABLE IF NOT EXISTS "new_customer_delivery_settings" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "enabled" boolean DEFAULT true NOT NULL,
            "max_km" double precision DEFAULT 5 NOT NULL,
            "max_orders" integer DEFAULT 3 NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
          )`,
                        `INSERT INTO "new_customer_delivery_settings" ("enabled", "max_km", "max_orders")
           SELECT true, 5, 3 WHERE NOT EXISTS (SELECT 1 FROM "new_customer_delivery_settings")`,
                        `CREATE TABLE IF NOT EXISTS "customer_free_delivery_bonus" (
            "customer_id" uuid PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
            "extra_orders" integer DEFAULT 0 NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
          )`,
                        `CREATE TABLE IF NOT EXISTS "customer_delivery_fee_tiers" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "from_km" double precision NOT NULL,
            "to_km" double precision,
            "amount" double precision NOT NULL,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL
          )`,
                        `ALTER TABLE "food_order_ratings" ALTER COLUMN "food_order_id" DROP NOT NULL`,
                        `ALTER TABLE "food_order_ratings" ADD COLUMN IF NOT EXISTS "grocery_order_id" uuid`,
                        `DO $$ BEGIN
             ALTER TABLE "food_order_ratings"
               ADD CONSTRAINT "food_order_ratings_grocery_order_id_grocery_orders_id_fk"
               FOREIGN KEY ("grocery_order_id") REFERENCES "grocery_orders"("id") ON DELETE CASCADE;
           EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
                        `DO $$ BEGIN
             ALTER TABLE "food_order_ratings"
               ADD CONSTRAINT "food_order_ratings_grocery_order_id_unique" UNIQUE ("grocery_order_id");
           EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$`,
                        `DO $$ BEGIN
             ALTER TABLE "food_order_ratings"
               ADD CONSTRAINT "food_order_ratings_one_order"
               CHECK (("food_order_id" is not null) <> ("grocery_order_id" is not null));
           EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
                        `UPDATE "restaurants" r SET "rating_avg" = 0
           WHERE r."rating_avg" <> 0
             AND NOT EXISTS (SELECT 1 FROM "food_order_ratings" fr WHERE fr."restaurant_id" = r."id")`,
                        `CREATE TABLE IF NOT EXISTS "scratch_cards" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
            "order_id" uuid NOT NULL,
            "order_type" varchar(20) NOT NULL,
            "status" varchar(20) DEFAULT 'unscratched' NOT NULL,
            "amount" integer,
            "scratched_at" timestamp with time zone,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            CONSTRAINT "scratch_cards_amount_range" CHECK ("amount" is null or "amount" between 1 and 5)
          )`,
                        `CREATE UNIQUE INDEX IF NOT EXISTS "scratch_cards_order_idx" ON "scratch_cards" ("order_type", "order_id")`,
                        `CREATE INDEX IF NOT EXISTS "scratch_cards_user_idx" ON "scratch_cards" ("user_id", "created_at")`,
                        `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "variant_group_id" uuid`,
                        `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "variant_label" varchar(50)`,
                        `CREATE INDEX IF NOT EXISTS "products_variant_group_idx" ON "products" ("variant_group_id")`,
                        `ALTER TABLE "vendors" ADD COLUMN IF NOT EXISTS "avg_prep_time_minutes" integer`,
                        `ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "prep_time_minutes" integer`,
                        `ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL`,
                        `ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision`,
                        `ALTER TABLE "vendor_products" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL`,
                        `ALTER TABLE "vendor_products" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision`,
                        `ALTER TABLE "revenue_config" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL`,
                        `ALTER TABLE "revenue_config" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision`,
                        `ALTER TABLE "grocery_orders" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL`,
                        `ALTER TABLE "grocery_orders" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision`,
                        `ALTER TABLE "food_orders" ADD COLUMN IF NOT EXISTS "commission_type" varchar(20) DEFAULT 'percentage' NOT NULL`,
                        `ALTER TABLE "food_orders" ADD COLUMN IF NOT EXISTS "commission_fixed" double precision`,
                    ];
                    for (const stmt of statements) {
                        await runQuery(stmt);
                    }
                    return (0, node_postgres_1.drizzle)(pool, { schema });
                },
            },
        ],
        exports: [exports.DRIZZLE],
    })
], DatabaseModule);
//# sourceMappingURL=database.module.js.map