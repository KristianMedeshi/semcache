CREATE TYPE "public"."benchmark_cache_mode" AS ENUM('disabled', 'fixed', 'adaptive');--> statement-breakpoint
CREATE TYPE "public"."benchmark_mode_status" AS ENUM('pending', 'running', 'completed', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."benchmark_run_status" AS ENUM('queued', 'running', 'completed', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "benchmark_mode_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"mode" "benchmark_cache_mode" NOT NULL,
	"status" "benchmark_mode_status" DEFAULT 'pending' NOT NULL,
	"total_requests" integer NOT NULL,
	"completed_requests" integer DEFAULT 0 NOT NULL,
	"failed_requests" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"rps" double precision DEFAULT 0 NOT NULL,
	"error_rate" double precision DEFAULT 0 NOT NULL,
	"latency_ms" jsonb DEFAULT '{"min":0,"avg":0,"p50":0,"p95":0,"p99":0,"max":0}'::jsonb NOT NULL,
	"cache_hit_rate" double precision DEFAULT 0 NOT NULL,
	"cache_false_hit_rate" double precision DEFAULT 0 NOT NULL,
	"hard_negative_false_hit_rate" double precision DEFAULT 0 NOT NULL,
	"paraphrase_hit_rate" double precision DEFAULT 0 NOT NULL,
	"cache_source_linkage_rate" double precision DEFAULT 0 NOT NULL,
	"response_accuracy" double precision DEFAULT 1 NOT NULL,
	"tokens_consumed" integer DEFAULT 0 NOT NULL,
	"tokens_saved" integer DEFAULT 0 NOT NULL,
	"estimated_cost_usd" double precision DEFAULT 0 NOT NULL,
	"estimated_cost_saved_usd" double precision DEFAULT 0 NOT NULL,
	"prometheus_metrics" jsonb,
	"db_stats" jsonb,
	"grafana_url" text,
	"error_message" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "benchmark_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" "benchmark_run_status" DEFAULT 'queued' NOT NULL,
	"total_requests_per_mode" integer NOT NULL,
	"concurrency" integer DEFAULT 4 NOT NULL,
	"fixed_threshold" double precision DEFAULT 0.9 NOT NULL,
	"model" varchar(120),
	"modes" jsonb NOT NULL,
	"current_mode" "benchmark_cache_mode",
	"completed_requests" integer DEFAULT 0 NOT NULL,
	"total_planned_requests" integer NOT NULL,
	"clear_cache_before_each_mode" boolean DEFAULT true NOT NULL,
	"ensure_kb_ingested" boolean DEFAULT true NOT NULL,
	"triggered_by" uuid,
	"grafana_url" text,
	"error_message" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "benchmark_mode_results" ADD CONSTRAINT "benchmark_mode_results_run_id_benchmark_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."benchmark_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "benchmark_mode_results_run_id_idx" ON "benchmark_mode_results" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "benchmark_runs_status_idx" ON "benchmark_runs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "benchmark_runs_created_at_idx" ON "benchmark_runs" USING btree ("created_at");