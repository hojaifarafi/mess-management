CREATE TABLE "bazars" (
	"id" serial PRIMARY KEY NOT NULL,
	"month_id" integer NOT NULL,
	"member_id" integer,
	"shopper_name" text DEFAULT '' NOT NULL,
	"date" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"amount" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deposits" (
	"id" serial PRIMARY KEY NOT NULL,
	"month_id" integer NOT NULL,
	"member_id" integer NOT NULL,
	"date" text NOT NULL,
	"amount" double precision NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_cells" (
	"id" serial PRIMARY KEY NOT NULL,
	"expense_item_id" integer NOT NULL,
	"member_id" integer NOT NULL,
	"amount" double precision DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"month_id" integer NOT NULL,
	"name" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meals" (
	"id" serial PRIMARY KEY NOT NULL,
	"month_id" integer NOT NULL,
	"member_id" integer NOT NULL,
	"day" integer NOT NULL,
	"meal_count" double precision DEFAULT 0 NOT NULL,
	CONSTRAINT "meals_day_check" CHECK ("meals"."day" >= 1 AND "meals"."day" <= 31)
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" serial PRIMARY KEY NOT NULL,
	"month_id" integer NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "months" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "months_month_check" CHECK ("months"."month" >= 1 AND "months"."month" <= 12),
	CONSTRAINT "months_status_check" CHECK ("months"."status" IN ('open', 'closed'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "bazars" ADD CONSTRAINT "bazars_month_id_months_id_fk" FOREIGN KEY ("month_id") REFERENCES "public"."months"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bazars" ADD CONSTRAINT "bazars_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_month_id_months_id_fk" FOREIGN KEY ("month_id") REFERENCES "public"."months"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_cells" ADD CONSTRAINT "expense_cells_expense_item_id_expense_items_id_fk" FOREIGN KEY ("expense_item_id") REFERENCES "public"."expense_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_cells" ADD CONSTRAINT "expense_cells_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_items" ADD CONSTRAINT "expense_items_month_id_months_id_fk" FOREIGN KEY ("month_id") REFERENCES "public"."months"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_month_id_months_id_fk" FOREIGN KEY ("month_id") REFERENCES "public"."months"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_month_id_months_id_fk" FOREIGN KEY ("month_id") REFERENCES "public"."months"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "months" ADD CONSTRAINT "months_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_bazars_month" ON "bazars" USING btree ("month_id");--> statement-breakpoint
CREATE INDEX "idx_deposits_month" ON "deposits" USING btree ("month_id");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_cells_item_member_unique" ON "expense_cells" USING btree ("expense_item_id","member_id");--> statement-breakpoint
CREATE INDEX "idx_expense_cells_item" ON "expense_cells" USING btree ("expense_item_id");--> statement-breakpoint
CREATE INDEX "idx_expense_items_month" ON "expense_items" USING btree ("month_id");--> statement-breakpoint
CREATE UNIQUE INDEX "meals_month_member_day_unique" ON "meals" USING btree ("month_id","member_id","day");--> statement-breakpoint
CREATE INDEX "idx_meals_month" ON "meals" USING btree ("month_id");--> statement-breakpoint
CREATE INDEX "idx_members_month" ON "members" USING btree ("month_id");--> statement-breakpoint
CREATE UNIQUE INDEX "months_user_year_month_unique" ON "months" USING btree ("user_id","year","month");--> statement-breakpoint
CREATE INDEX "idx_months_user" ON "months" USING btree ("user_id");