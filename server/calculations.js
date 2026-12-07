import { and, asc, desc, eq, sql } from 'drizzle-orm';
import {
  bazars,
  db,
  deposits,
  expenseCells,
  expenseItems,
  getDaysInMonth,
  meals,
  members,
  months,
} from './db.js';

export async function getMonthPayload(monthId, userId = null) {
  const monthWhere =
    userId !== null
      ? and(eq(months.id, monthId), eq(months.user_id, userId))
      : eq(months.id, monthId);

  const [month] = await db.select().from(months).where(monthWhere).limit(1);
  if (!month) return null;

  const daysInMonth = getDaysInMonth(month.year, month.month);

  const [
    memberRows,
    depositRows,
    bazarRows,
    mealRows,
    expenseItemRows,
    expenseCellRows,
  ] = await Promise.all([
    db
      .select()
      .from(members)
      .where(eq(members.month_id, monthId))
      .orderBy(asc(members.sort_order), asc(members.id)),

    db
      .select({
        id: deposits.id,
        month_id: deposits.month_id,
        member_id: deposits.member_id,
        date: deposits.date,
        amount: deposits.amount,
        note: deposits.note,
        created_at: deposits.created_at,
        member_name: members.name,
      })
      .from(deposits)
      .innerJoin(members, eq(members.id, deposits.member_id))
      .where(eq(deposits.month_id, monthId))
      .orderBy(desc(deposits.date), desc(deposits.id)),

    db
      .select({
        id: bazars.id,
        month_id: bazars.month_id,
        member_id: bazars.member_id,
        shopper_name: bazars.shopper_name,
        date: bazars.date,
        description: bazars.description,
        amount: bazars.amount,
        created_at: bazars.created_at,
        resolved_shopper: sql`COALESCE(${members.name}, ${bazars.shopper_name}, '')`.as(
          'resolved_shopper'
        ),
      })
      .from(bazars)
      .leftJoin(members, eq(members.id, bazars.member_id))
      .where(eq(bazars.month_id, monthId))
      .orderBy(desc(bazars.date), desc(bazars.id)),

    db
      .select({
        member_id: meals.member_id,
        day: meals.day,
        meal_count: meals.meal_count,
      })
      .from(meals)
      .where(eq(meals.month_id, monthId)),

    db
      .select()
      .from(expenseItems)
      .where(eq(expenseItems.month_id, monthId))
      .orderBy(asc(expenseItems.sort_order), asc(expenseItems.id)),

    db
      .select({
        expense_item_id: expenseCells.expense_item_id,
        member_id: expenseCells.member_id,
        amount: expenseCells.amount,
      })
      .from(expenseCells)
      .innerJoin(expenseItems, eq(expenseItems.id, expenseCells.expense_item_id))
      .where(eq(expenseItems.month_id, monthId)),
  ]);

  // Build lookup maps for fast frontend spreadsheet access
  const mealsMap = {};
  for (const row of mealRows) {
    mealsMap[`${row.day}:${row.member_id}`] = Number(row.meal_count);
  }

  const expenseCellsMap = {};
  for (const row of expenseCellRows) {
    expenseCellsMap[`${row.expense_item_id}:${row.member_id}`] = Number(row.amount);
  }

  // Compute summary
  const depositByMember = new Map();
  let totalDeposit = 0;
  for (const d of depositRows) {
    const amt = Number(d.amount) || 0;
    totalDeposit += amt;
    depositByMember.set(d.member_id, (depositByMember.get(d.member_id) || 0) + amt);
  }

  let totalBazar = 0;
  for (const b of bazarRows) {
    totalBazar += Number(b.amount) || 0;
  }

  const mealsByMember = new Map();
  let totalMeals = 0;
  for (const r of mealRows) {
    const cnt = Number(r.meal_count) || 0;
    totalMeals += cnt;
    mealsByMember.set(r.member_id, (mealsByMember.get(r.member_id) || 0) + cnt);
  }

  const expenseByMember = new Map();
  let totalExpense = 0;
  for (const c of expenseCellRows) {
    const amt = Number(c.amount) || 0;
    totalExpense += amt;
    expenseByMember.set(c.member_id, (expenseByMember.get(c.member_id) || 0) + amt);
  }

  const mealRate = totalMeals > 0 ? totalBazar / totalMeals : 0;

  const memberSummaries = memberRows.map((member) => {
    const memberDeposits = depositByMember.get(member.id) || 0;
    const memberMeals = mealsByMember.get(member.id) || 0;
    const mealCost = memberMeals * mealRate;
    const memberExpense = expenseByMember.get(member.id) || 0;
    const totalCost = mealCost + memberExpense;
    const balance = memberDeposits - totalCost;

    return {
      member_id: member.id,
      name: member.name,
      totalDeposit: round2(memberDeposits),
      totalMeals: round2(memberMeals),
      mealCost: round2(mealCost),
      totalExpense: round2(memberExpense),
      totalCost: round2(totalCost),
      balance: round2(balance),
    };
  });

  const totalCost = (totalMeals > 0 ? totalBazar : 0) + totalExpense;

  return {
    month,
    daysInMonth,
    members: memberRows,
    deposits: depositRows,
    bazars: bazarRows,
    meals: mealsMap,
    expenseItems: expenseItemRows,
    expenseCells: expenseCellsMap,
    summary: {
      totalDeposit: round2(totalDeposit),
      totalBazar: round2(totalBazar),
      totalMeals: round2(totalMeals),
      mealRate: round2(mealRate),
      totalExpense: round2(totalExpense),
      totalCost: round2(totalCost),
      netBalance: round2(totalDeposit - totalCost),
      bazarBalance: round2(totalDeposit - totalBazar),
      members: memberSummaries,
    },
  };
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}
