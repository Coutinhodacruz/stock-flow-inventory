CREATE TYPE "public"."sales_channel" AS ENUM('DIRECT', 'WHATSAPP', 'INSTAGRAM', 'TIKTOK', 'WALK_IN', 'OTHER');--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "channel" "sales_channel" DEFAULT 'DIRECT' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "channel" "sales_channel" DEFAULT 'DIRECT' NOT NULL;--> statement-breakpoint
CREATE INDEX "sales_orders_workspace_channel_idx" ON "sales_orders" USING btree ("workspace_id","channel");