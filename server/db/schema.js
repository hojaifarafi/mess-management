import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const months = pgTable(
  'months',
  {
    id: serial('id').primaryKey(),
    user_id: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    month: integer('month').notNull(),
    title: text('title').notNull(),
    status: text('status').notNull().default('open'),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('months_user_year_month_unique').on(table.user_id, table.year, table.month),
    index('idx_months_user').on(table.user_id),
    check('months_month_check', sql`${table.month} >= 1 AND ${table.month} <= 12`),
    check('months_status_check', sql`${table.status} IN ('open', 'closed')`),
  ]
);

export const members = pgTable(
  'members',
  {
    id: serial('id').primaryKey(),
    month_id: integer('month_id')
      .notNull()
      .references(() => months.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sort_order: integer('sort_order').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_members_month').on(table.month_id)]
);

export const deposits = pgTable(
  'deposits',
  {
    id: serial('id').primaryKey(),
    month_id: integer('month_id')
      .notNull()
      .references(() => months.id, { onDelete: 'cascade' }),
    member_id: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    amount: doublePrecision('amount').notNull(),
    note: text('note').notNull().default(''),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_deposits_month').on(table.month_id)]
);

export const bazars = pgTable(
  'bazars',
  {
    id: serial('id').primaryKey(),
    month_id: integer('month_id')
      .notNull()
      .references(() => months.id, { onDelete: 'cascade' }),
    member_id: integer('member_id').references(() => members.id, { onDelete: 'set null' }),
    shopper_name: text('shopper_name').notNull().default(''),
    date: text('date').notNull(),
    description: text('description').notNull().default(''),
    amount: doublePrecision('amount').notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_bazars_month').on(table.month_id)]
);

export const meals = pgTable(
  'meals',
  {
    id: serial('id').primaryKey(),
    month_id: integer('month_id')
      .notNull()
      .references(() => months.id, { onDelete: 'cascade' }),
    member_id: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    day: integer('day').notNull(),
    meal_count: doublePrecision('meal_count').notNull().default(0),
  },
  (table) => [
    uniqueIndex('meals_month_member_day_unique').on(table.month_id, table.member_id, table.day),
    index('idx_meals_month').on(table.month_id),
    check('meals_day_check', sql`${table.day} >= 1 AND ${table.day} <= 31`),
  ]
);

export const expenseItems = pgTable(
  'expense_items',
  {
    id: serial('id').primaryKey(),
    month_id: integer('month_id')
      .notNull()
      .references(() => months.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    note: text('note').notNull().default(''),
    sort_order: integer('sort_order').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_expense_items_month').on(table.month_id)]
);

export const expenseCells = pgTable(
  'expense_cells',
  {
    id: serial('id').primaryKey(),
    expense_item_id: integer('expense_item_id')
      .notNull()
      .references(() => expenseItems.id, { onDelete: 'cascade' }),
    member_id: integer('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    amount: doublePrecision('amount').notNull().default(0),
  },
  (table) => [
    uniqueIndex('expense_cells_item_member_unique').on(table.expense_item_id, table.member_id),
    index('idx_expense_cells_item').on(table.expense_item_id),
  ]
);
