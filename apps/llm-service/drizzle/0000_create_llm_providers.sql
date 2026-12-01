CREATE TYPE "public"."llm_provider_type" AS ENUM('openrouter', 'gemini');--> statement-breakpoint
CREATE TABLE "llm_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" uuid NOT NULL,
	"model_id" varchar(160) NOT NULL,
	"display_name" varchar(160) NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "llm_providers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"type" "llm_provider_type" NOT NULL,
	"base_url" varchar(500),
	"encrypted_api_key" text NOT NULL,
	"api_key_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"timeout_ms" integer DEFAULT 180000 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "llm_providers_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "llm_routing_config" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"active_provider_id" uuid,
	"active_model_id" uuid,
	"fallback_provider_id" uuid,
	"fallback_model_id" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "llm_models" ADD CONSTRAINT "llm_models_provider_id_llm_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."llm_providers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_routing_config" ADD CONSTRAINT "llm_routing_config_active_provider_id_llm_providers_id_fk" FOREIGN KEY ("active_provider_id") REFERENCES "public"."llm_providers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_routing_config" ADD CONSTRAINT "llm_routing_config_active_model_id_llm_models_id_fk" FOREIGN KEY ("active_model_id") REFERENCES "public"."llm_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_routing_config" ADD CONSTRAINT "llm_routing_config_fallback_provider_id_llm_providers_id_fk" FOREIGN KEY ("fallback_provider_id") REFERENCES "public"."llm_providers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_routing_config" ADD CONSTRAINT "llm_routing_config_fallback_model_id_llm_models_id_fk" FOREIGN KEY ("fallback_model_id") REFERENCES "public"."llm_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "llm_models_provider_model_uidx" ON "llm_models" USING btree ("provider_id","model_id");--> statement-breakpoint
CREATE INDEX "llm_models_provider_id_idx" ON "llm_models" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "llm_providers_type_idx" ON "llm_providers" USING btree ("type");--> statement-breakpoint
CREATE INDEX "llm_providers_enabled_idx" ON "llm_providers" USING btree ("enabled");