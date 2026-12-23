-- ============================================================================
-- Module:  core
-- Date:    2026-12-22
-- Changes: initial schema (all tables, constraints, indexes, views)
-- ============================================================================
-- Run in the pgAdmin Query Tool on om_jay_creation. After it is run on the live
-- database, move this file into docs/database/changes/applied/.

BEGIN;

CREATE TYPE "public"."challan_status" AS ENUM('active', 'on_hold', 'cancelled');
CREATE TYPE "public"."department" AS ENUM('machine', 'stitch', 'value_add');
CREATE TYPE "public"."label_color" AS ENUM('blue', 'green', 'yellow', 'orange', 'red', 'purple', 'pink', 'grey');
CREATE TYPE "public"."loss_type" AS ENUM('short', 'damaged', 'rejected');
CREATE TYPE "public"."movement_kind" AS ENUM('forward', 'undo', 'loss');
CREATE TYPE "public"."permission_key" AS ENUM('client.view', 'client.add', 'client.edit', 'client.delete', 'design.view', 'design.add', 'design.edit', 'design.delete', 'fabric.view', 'fabric.add', 'fabric.edit', 'fabric.delete', 'job_worker.view', 'job_worker.add', 'job_worker.edit', 'job_worker.delete', 'challan.view', 'challan.add', 'challan.edit', 'challan.delete', 'challan.hold', 'challan.edit_remark', 'rate.view', 'loss.record', 'step.raw_check.do', 'step.raw_check.undo', 'step.machine.do', 'step.machine.undo', 'step.stitch.do', 'step.stitch.undo', 'step.value_add.do', 'step.value_add.undo', 'step.delivery.do', 'step.delivery.undo', 'job_work.view', 'job_work.send', 'job_work.receive', 'refinish.view', 'refinish.add', 'refinish.edit', 'refinish.delete', 'refinish.move', 'refinish.undo', 'report.view', 'bin.restore');
CREATE TYPE "public"."reason_kind" AS ENUM('undo', 'refinish', 'hold', 'cancel');
CREATE TYPE "public"."refinish_status" AS ENUM('completed', 'delivered');
CREATE TYPE "public"."user_role" AS ENUM('super_admin', 'admin', 'user');
CREATE SEQUENCE "public"."challan_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;
CREATE SEQUENCE "public"."design_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;
CREATE SEQUENCE "public"."from_refinish_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;
CREATE SEQUENCE "public"."job_order_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;
CREATE SEQUENCE "public"."refinish_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"action" varchar(40) NOT NULL,
	"entity" varchar(40) NOT NULL,
	"entity_id" uuid,
	"before" jsonb,
	"after" jsonb,
	"ip" "inet",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "challan_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"challan_id" uuid NOT NULL,
	"design_id" uuid NOT NULL,
	"fabric_id" uuid,
	"pieces" integer NOT NULL,
	"rate" numeric(12, 2),
	"position" smallint DEFAULT 0 NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "challan_items_pieces_check" CHECK ("challan_items"."pieces" > 0),
	CONSTRAINT "challan_items_rate_check" CHECK ("challan_items"."rate" IS NULL OR "challan_items"."rate" >= 0)
);

CREATE TABLE "challan_labels" (
	"challan_id" uuid NOT NULL,
	"label_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "challan_labels_challan_id_label_id_pk" PRIMARY KEY("challan_id","label_id")
);

CREATE TABLE "challans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"challan_no" varchar(40) NOT NULL,
	"client_id" uuid NOT NULL,
	"challan_date" date NOT NULL,
	"notes" text,
	"status" "challan_status" DEFAULT 'active' NOT NULL,
	"status_reason_id" uuid,
	"completed_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"request_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "challans_challan_no_unique" UNIQUE("challan_no"),
	CONSTRAINT "challans_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "challans_reason_check" CHECK ("challans"."status" = 'active' OR "challans"."status_reason_id" IS NOT NULL),
	CONSTRAINT "challans_version_check" CHECK ("challans"."version" > 0)
);

CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(150) NOT NULL,
	"mobile" varchar(10) NOT NULL,
	"address" text,
	"gstin" varchar(15),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "clients_mobile_check" CHECK ("clients"."mobile" ~ '^[6-9][0-9]{9}$'),
	CONSTRAINT "clients_gstin_check" CHECK ("clients"."gstin" IS NULL OR "clients"."gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')
);

CREATE TABLE "designs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"design_no" varchar(40) NOT NULL,
	"is_custom" boolean DEFAULT false NOT NULL,
	"photo_key" text,
	"thumb_key" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "designs_photo_check" CHECK ("designs"."is_custom" OR ("designs"."photo_key" IS NOT NULL AND "designs"."thumb_key" IS NOT NULL))
);

CREATE TABLE "fabrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(80) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid
);

CREATE TABLE "job_order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_order_id" uuid NOT NULL,
	"challan_item_id" uuid NOT NULL,
	"pieces_sent" integer NOT NULL,
	"rate" numeric(12, 2),
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "job_order_items_pieces_check" CHECK ("job_order_items"."pieces_sent" > 0),
	CONSTRAINT "job_order_items_rate_check" CHECK ("job_order_items"."rate" IS NULL OR "job_order_items"."rate" >= 0)
);

CREATE TABLE "job_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_no" varchar(40) NOT NULL,
	"challan_id" uuid NOT NULL,
	"job_worker_id" uuid NOT NULL,
	"department" "department" NOT NULL,
	"sent_on" date NOT NULL,
	"due_on" date NOT NULL,
	"cancelled_at" timestamp with time zone,
	"request_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "job_orders_job_no_unique" UNIQUE("job_no"),
	CONSTRAINT "job_orders_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "job_orders_due_check" CHECK ("job_orders"."due_on" >= "job_orders"."sent_on")
);

CREATE TABLE "job_workers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"firm_name" varchar(150) NOT NULL,
	"mobile" varchar(10) NOT NULL,
	"departments" "department"[] NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "job_workers_mobile_check" CHECK ("job_workers"."mobile" ~ '^[6-9][0-9]{9}$'),
	CONSTRAINT "job_workers_departments_check" CHECK (cardinality("job_workers"."departments") >= 1)
);

CREATE TABLE "labels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(40) NOT NULL,
	"color" "label_color" DEFAULT 'blue' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid
);

CREATE TABLE "login_attempts" (
	"key" varchar(200) PRIMARY KEY NOT NULL,
	"failed_count" smallint DEFAULT 0 NOT NULL,
	"window_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	CONSTRAINT "login_attempts_count_check" CHECK ("login_attempts"."failed_count" >= 0)
);

CREATE TABLE "movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"challan_item_id" uuid NOT NULL,
	"kind" "movement_kind" NOT NULL,
	"from_step" smallint,
	"to_step" smallint,
	"pieces" integer NOT NULL,
	"loss_type" "loss_type",
	"job_order_item_id" uuid,
	"reason_id" uuid,
	"note" text,
	"reverses_id" uuid,
	"request_id" uuid NOT NULL,
	"by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movements_reverses_key" UNIQUE("reverses_id"),
	CONSTRAINT "movements_request_key" UNIQUE("request_id","challan_item_id"),
	CONSTRAINT "movements_pieces_check" CHECK ("movements"."pieces" > 0),
	CONSTRAINT "movements_step_check" CHECK (coalesce("movements"."from_step", "movements"."to_step") IS NOT NULL AND coalesce("movements"."from_step", 0) BETWEEN 0 AND 10 AND coalesce("movements"."to_step", 0) BETWEEN 0 AND 10),
	CONSTRAINT "movements_forward_check" CHECK ("movements"."kind" <> 'forward' OR ("movements"."from_step" IS NOT NULL AND "movements"."to_step" = "movements"."from_step" + 1)),
	CONSTRAINT "movements_loss_check" CHECK ("movements"."kind" <> 'loss' OR ("movements"."loss_type" IS NOT NULL AND "movements"."from_step" IS NOT NULL AND "movements"."to_step" IS NULL)),
	CONSTRAINT "movements_undo_check" CHECK ("movements"."kind" <> 'undo' OR ("movements"."reverses_id" IS NOT NULL AND "movements"."reason_id" IS NOT NULL))
);

CREATE TABLE "reasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "reason_kind" NOT NULL,
	"label" varchar(80) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid
);

CREATE TABLE "refinish_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"refinish_id" uuid NOT NULL,
	"challan_item_id" uuid NOT NULL,
	"parent_item_id" uuid,
	"pieces" integer NOT NULL,
	"completed_pieces" integer DEFAULT 0 NOT NULL,
	"delivered_pieces" integer DEFAULT 0 NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "refinish_items_pieces_check" CHECK ("refinish_items"."pieces" > 0),
	CONSTRAINT "refinish_items_completed_check" CHECK ("refinish_items"."completed_pieces" BETWEEN 0 AND "refinish_items"."pieces"),
	CONSTRAINT "refinish_items_delivered_check" CHECK ("refinish_items"."delivered_pieces" BETWEEN 0 AND "refinish_items"."completed_pieces")
);

CREATE TABLE "refinish_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"refinish_item_id" uuid NOT NULL,
	"kind" "movement_kind" NOT NULL,
	"to_status" "refinish_status" NOT NULL,
	"pieces" integer NOT NULL,
	"reason_id" uuid,
	"note" text,
	"reverses_id" uuid,
	"request_id" uuid NOT NULL,
	"by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refinish_movements_reverses_key" UNIQUE("reverses_id"),
	CONSTRAINT "refinish_movements_request_key" UNIQUE("request_id","refinish_item_id","to_status"),
	CONSTRAINT "refinish_movements_pieces_check" CHECK ("refinish_movements"."pieces" > 0),
	CONSTRAINT "refinish_movements_kind_check" CHECK ("refinish_movements"."kind" IN ('forward', 'undo')),
	CONSTRAINT "refinish_movements_undo_check" CHECK ("refinish_movements"."kind" = 'forward' OR ("refinish_movements"."reason_id" IS NOT NULL AND "refinish_movements"."reverses_id" IS NOT NULL))
);

CREATE TABLE "refinishes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"refinish_no" varchar(40) NOT NULL,
	"challan_id" uuid NOT NULL,
	"parent_id" uuid,
	"reason_id" uuid NOT NULL,
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"request_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "refinishes_refinish_no_unique" UNIQUE("refinish_no"),
	CONSTRAINT "refinishes_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "refinishes_parent_check" CHECK ("refinishes"."parent_id" <> "refinishes"."id")
);

CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" char(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);

CREATE TABLE "settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"company_name" varchar(150) NOT NULL,
	"gstin" varchar(15),
	"address" text,
	"phone" varchar(10),
	"logo_key" text,
	"number_prefix" varchar(8) DEFAULT 'OJC' NOT NULL,
	"overdue_days" smallint DEFAULT 30 NOT NULL,
	"value_add_alert_days" smallint DEFAULT 5 NOT NULL,
	"job_work_due_days" smallint DEFAULT 7 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_single_row_check" CHECK ("settings"."id" = 1),
	CONSTRAINT "settings_overdue_check" CHECK ("settings"."overdue_days" BETWEEN 1 AND 365),
	CONSTRAINT "settings_value_add_check" CHECK ("settings"."value_add_alert_days" BETWEEN 1 AND 365),
	CONSTRAINT "settings_job_due_check" CHECK ("settings"."job_work_due_days" BETWEEN 1 AND 365),
	CONSTRAINT "settings_prefix_check" CHECK ("settings"."number_prefix" ~ '^[A-Z0-9]{2,8}$'),
	CONSTRAINT "settings_gstin_check" CHECK ("settings"."gstin" IS NULL OR "settings"."gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')
);

CREATE TABLE "user_permissions" (
	"user_id" uuid NOT NULL,
	"permission" "permission_key" NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "user_permissions_user_id_permission_pk" PRIMARY KEY("user_id","permission")
);

CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"email" varchar(150),
	"mobile" varchar(15),
	"password" varchar(72) NOT NULL,
	"role" "user_role" DEFAULT 'user' NOT NULL,
	"is_base_admin" boolean DEFAULT false NOT NULL,
	"prompt_password_change" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "users_login_check" CHECK ("users"."email" IS NOT NULL OR "users"."mobile" IS NOT NULL),
	CONSTRAINT "users_mobile_check" CHECK ("users"."mobile" ~ '^[+]?[0-9]{10,14}$'),
	CONSTRAINT "users_base_admin_check" CHECK (NOT "users"."is_base_admin" OR ("users"."role" = 'admin' AND "users"."deleted_at" IS NULL AND "users"."is_active"))
);

ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challan_items" ADD CONSTRAINT "challan_items_challan_id_challans_id_fk" FOREIGN KEY ("challan_id") REFERENCES "public"."challans"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challan_items" ADD CONSTRAINT "challan_items_design_id_designs_id_fk" FOREIGN KEY ("design_id") REFERENCES "public"."designs"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challan_items" ADD CONSTRAINT "challan_items_fabric_id_fabrics_id_fk" FOREIGN KEY ("fabric_id") REFERENCES "public"."fabrics"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challan_items" ADD CONSTRAINT "challan_items_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challan_labels" ADD CONSTRAINT "challan_labels_challan_id_challans_id_fk" FOREIGN KEY ("challan_id") REFERENCES "public"."challans"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challan_labels" ADD CONSTRAINT "challan_labels_label_id_labels_id_fk" FOREIGN KEY ("label_id") REFERENCES "public"."labels"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challan_labels" ADD CONSTRAINT "challan_labels_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challans" ADD CONSTRAINT "challans_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challans" ADD CONSTRAINT "challans_status_reason_id_reasons_id_fk" FOREIGN KEY ("status_reason_id") REFERENCES "public"."reasons"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challans" ADD CONSTRAINT "challans_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "challans" ADD CONSTRAINT "challans_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "clients" ADD CONSTRAINT "clients_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "clients" ADD CONSTRAINT "clients_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "designs" ADD CONSTRAINT "designs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "designs" ADD CONSTRAINT "designs_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "fabrics" ADD CONSTRAINT "fabrics_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "job_order_items" ADD CONSTRAINT "job_order_items_job_order_id_job_orders_id_fk" FOREIGN KEY ("job_order_id") REFERENCES "public"."job_orders"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "job_order_items" ADD CONSTRAINT "job_order_items_challan_item_id_challan_items_id_fk" FOREIGN KEY ("challan_item_id") REFERENCES "public"."challan_items"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "job_order_items" ADD CONSTRAINT "job_order_items_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_challan_id_challans_id_fk" FOREIGN KEY ("challan_id") REFERENCES "public"."challans"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_job_worker_id_job_workers_id_fk" FOREIGN KEY ("job_worker_id") REFERENCES "public"."job_workers"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "job_workers" ADD CONSTRAINT "job_workers_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "labels" ADD CONSTRAINT "labels_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movements" ADD CONSTRAINT "movements_challan_item_id_challan_items_id_fk" FOREIGN KEY ("challan_item_id") REFERENCES "public"."challan_items"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movements" ADD CONSTRAINT "movements_job_order_item_id_job_order_items_id_fk" FOREIGN KEY ("job_order_item_id") REFERENCES "public"."job_order_items"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movements" ADD CONSTRAINT "movements_reason_id_reasons_id_fk" FOREIGN KEY ("reason_id") REFERENCES "public"."reasons"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movements" ADD CONSTRAINT "movements_reverses_id_movements_id_fk" FOREIGN KEY ("reverses_id") REFERENCES "public"."movements"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "movements" ADD CONSTRAINT "movements_by_user_id_users_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "reasons" ADD CONSTRAINT "reasons_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinish_items" ADD CONSTRAINT "refinish_items_refinish_id_refinishes_id_fk" FOREIGN KEY ("refinish_id") REFERENCES "public"."refinishes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinish_items" ADD CONSTRAINT "refinish_items_challan_item_id_challan_items_id_fk" FOREIGN KEY ("challan_item_id") REFERENCES "public"."challan_items"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinish_items" ADD CONSTRAINT "refinish_items_parent_item_id_refinish_items_id_fk" FOREIGN KEY ("parent_item_id") REFERENCES "public"."refinish_items"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinish_items" ADD CONSTRAINT "refinish_items_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinish_movements" ADD CONSTRAINT "refinish_movements_refinish_item_id_refinish_items_id_fk" FOREIGN KEY ("refinish_item_id") REFERENCES "public"."refinish_items"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinish_movements" ADD CONSTRAINT "refinish_movements_reason_id_reasons_id_fk" FOREIGN KEY ("reason_id") REFERENCES "public"."reasons"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinish_movements" ADD CONSTRAINT "refinish_movements_reverses_id_refinish_movements_id_fk" FOREIGN KEY ("reverses_id") REFERENCES "public"."refinish_movements"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinish_movements" ADD CONSTRAINT "refinish_movements_by_user_id_users_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinishes" ADD CONSTRAINT "refinishes_challan_id_challans_id_fk" FOREIGN KEY ("challan_id") REFERENCES "public"."challans"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinishes" ADD CONSTRAINT "refinishes_parent_id_refinishes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."refinishes"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinishes" ADD CONSTRAINT "refinishes_reason_id_reasons_id_fk" FOREIGN KEY ("reason_id") REFERENCES "public"."reasons"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinishes" ADD CONSTRAINT "refinishes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "refinishes" ADD CONSTRAINT "refinishes_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "users" ADD CONSTRAINT "users_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "audit_log_date_idx" ON "audit_log" USING btree ("created_at" DESC NULLS LAST);
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity","entity_id");
CREATE UNIQUE INDEX "challan_items_design_key" ON "challan_items" USING btree ("challan_id","design_id") WHERE deleted_at IS NULL;
CREATE INDEX "challan_items_design_idx" ON "challan_items" USING btree ("design_id");
CREATE INDEX "challan_items_fabric_idx" ON "challan_items" USING btree ("fabric_id");
CREATE INDEX "challan_labels_label_idx" ON "challan_labels" USING btree ("label_id");
CREATE INDEX "challans_date_idx" ON "challans" USING btree ("challan_date" DESC NULLS LAST) WHERE deleted_at IS NULL;
CREATE INDEX "challans_client_idx" ON "challans" USING btree ("client_id");
CREATE INDEX "challans_completed_idx" ON "challans" USING btree ("completed_at") WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX "clients_name_key" ON "clients" USING btree (lower("name")) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX "clients_mobile_key" ON "clients" USING btree ("mobile") WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX "designs_no_key" ON "designs" USING btree (lower("design_no")) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX "fabrics_name_key" ON "fabrics" USING btree (lower("name")) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX "job_order_items_line_key" ON "job_order_items" USING btree ("job_order_id","challan_item_id") WHERE deleted_at IS NULL;
CREATE INDEX "job_order_items_item_idx" ON "job_order_items" USING btree ("challan_item_id");
CREATE INDEX "job_orders_worker_idx" ON "job_orders" USING btree ("job_worker_id");
CREATE INDEX "job_orders_challan_idx" ON "job_orders" USING btree ("challan_id");
CREATE UNIQUE INDEX "job_workers_mobile_key" ON "job_workers" USING btree ("mobile") WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX "labels_name_key" ON "labels" USING btree (lower("name")) WHERE deleted_at IS NULL;
CREATE INDEX "movements_item_idx" ON "movements" USING btree ("challan_item_id","created_at");
CREATE INDEX "movements_date_idx" ON "movements" USING btree ("created_at");
CREATE INDEX "movements_job_idx" ON "movements" USING btree ("job_order_item_id");
CREATE UNIQUE INDEX "reasons_label_key" ON "reasons" USING btree ("kind",lower("label")) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX "refinish_items_line_key" ON "refinish_items" USING btree ("refinish_id","challan_item_id") WHERE deleted_at IS NULL;
CREATE INDEX "refinish_items_item_idx" ON "refinish_items" USING btree ("challan_item_id");
CREATE INDEX "refinish_items_parent_idx" ON "refinish_items" USING btree ("parent_item_id");
CREATE INDEX "refinish_movements_item_idx" ON "refinish_movements" USING btree ("refinish_item_id","created_at");
CREATE INDEX "refinishes_date_idx" ON "refinishes" USING btree ("created_at" DESC NULLS LAST) WHERE deleted_at IS NULL;
CREATE INDEX "refinishes_challan_idx" ON "refinishes" USING btree ("challan_id");
CREATE INDEX "refinishes_parent_idx" ON "refinishes" USING btree ("parent_id");
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id") WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX "users_email_key" ON "users" USING btree (lower("email")) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX "users_mobile_key" ON "users" USING btree ("mobile") WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX "users_one_super_admin" ON "users" USING btree ("role") WHERE role = 'super_admin';
CREATE UNIQUE INDEX "users_one_base_admin" ON "users" USING btree ("is_base_admin") WHERE is_base_admin;

-- Pieces of each challan line at each step (0 = not yet received, 10 = delivered).
CREATE VIEW "item_step_balances" AS
SELECT moved.challan_item_id, moved.step::smallint AS step, sum(moved.pieces)::integer AS pieces
FROM (
  SELECT id AS challan_item_id, 0 AS step, pieces FROM challan_items
  UNION ALL
  SELECT challan_item_id, to_step, pieces FROM movements WHERE to_step IS NOT NULL
  UNION ALL
  SELECT challan_item_id, from_step, -pieces FROM movements WHERE from_step IS NOT NULL
) AS moved
JOIN challan_items AS item ON item.id = moved.challan_item_id AND item.deleted_at IS NULL
GROUP BY moved.challan_item_id, moved.step
HAVING sum(moved.pieces) > 0;

COMMIT;

-- ============================================================================
-- Added later the same day. If the script above was already run, run ONLY this
-- part; it is safe to run more than once.
-- ============================================================================
-- Designs imported from Excel have no photo yet (it is added from the list).
ALTER TABLE "designs" DROP CONSTRAINT IF EXISTS "designs_photo_check";
