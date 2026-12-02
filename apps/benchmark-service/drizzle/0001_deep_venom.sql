ALTER TABLE "benchmark_runs" ADD COLUMN "max_llm_rpm" integer DEFAULT 900 NOT NULL;--> statement-breakpoint
ALTER TABLE "benchmark_runs" ADD COLUMN "run_invalidation_test" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "benchmark_runs" ADD COLUMN "invalidation_result" jsonb;