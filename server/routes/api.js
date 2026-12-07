import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import {
  bazars,
  db,
  deposits,
  expenseCells,
  expenseItems,
  formatMonthTitle,
  getDaysInMonth,
  meals,
  members,
  months,
} from '../db.js';
import { getMonthPayload } from '../calculations.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// All mess calculation endpoints require a valid JWT
router.use(requireAuth);

const DEFAULT_EXPENSE_ITEMS = [
  'House Rent',
  'Electricity',
  'Gas',
  'Water',
  'WiFi',
  'Maid (Bua)',
];

function parseId(raw) {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

async function getMonthOr404(req, res) {
  const monthId = parseId(req.params.monthId);
  if (!monthId) {
    res.status(400).json({ error: 'Invalid month ID.' });
    return null;
  }
  const [month] = await db
    .select()
    .from(months)
    .where(and(eq(months.id, monthId), eq(months.user_id, req.user.id)))
    .limit(1);

  if (!month) {
    res.status(404).json({ error: 'Month not found.' });
    return null;
  }
  return month;
}

async function requireOpenMonth(req, res) {
  const month = await getMonthOr404(req, res);
  if (!month) return null;
  if (month.status === 'closed') {
    res.status(409).json({
      error: 'This month is locked. Unlock it first to make changes.',
    });
    return null;
  }
  return month;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

// ==========================================
// MONTHS
// ==========================================

router.get('/months', async (req, res) => {
  const monthRows = await db
    .select()
    .from(months)
    .where(eq(months.user_id, req.user.id))
    .orderBy(desc(months.year), desc(months.month));

  if (monthRows.length === 0) {
    return res.json({ months: [] });
  }

  const monthIds = monthRows.map((m) => m.id);

  const [memberCounts, depositSums, bazarSums, mealSums, expenseSums] =
    await Promise.all([
      db
        .select({
          month_id: members.month_id,
          count: sql`COUNT(*)::int`,
        })
        .from(members)
        .where(inArray(members.month_id, monthIds))
        .groupBy(members.month_id),

      db
        .select({
          month_id: deposits.month_id,
          total: sql`COALESCE(SUM(${deposits.amount}), 0)::double precision`,
        })
        .from(deposits)
        .where(inArray(deposits.month_id, monthIds))
        .groupBy(deposits.month_id),

      db
        .select({
          month_id: bazars.month_id,
          total: sql`COALESCE(SUM(${bazars.amount}), 0)::double precision`,
        })
        .from(bazars)
        .where(inArray(bazars.month_id, monthIds))
        .groupBy(bazars.month_id),

      db
        .select({
          month_id: meals.month_id,
          total: sql`COALESCE(SUM(${meals.meal_count}), 0)::double precision`,
        })
        .from(meals)
        .where(inArray(meals.month_id, monthIds))
        .groupBy(meals.month_id),

      db
        .select({
          month_id: expenseItems.month_id,
          total: sql`COALESCE(SUM(${expenseCells.amount}), 0)::double precision`,
        })
        .from(expenseCells)
        .innerJoin(expenseItems, eq(expenseItems.id, expenseCells.expense_item_id))
        .where(inArray(expenseItems.month_id, monthIds))
        .groupBy(expenseItems.month_id),
    ]);

  const memberCountMap = new Map(memberCounts.map((r) => [r.month_id, Number(r.count) || 0]));
  const depositMap = new Map(depositSums.map((r) => [r.month_id, Number(r.total) || 0]));
  const bazarMap = new Map(bazarSums.map((r) => [r.month_id, Number(r.total) || 0]));
  const mealMap = new Map(mealSums.map((r) => [r.month_id, Number(r.total) || 0]));
  const expenseMap = new Map(expenseSums.map((r) => [r.month_id, Number(r.total) || 0]));

  const enriched = monthRows.map((m) => {
    const totalDeposit = round2(depositMap.get(m.id) || 0);
    const totalBazar = round2(bazarMap.get(m.id) || 0);
    const totalMeals = round2(mealMap.get(m.id) || 0);
    const totalExpense = round2(expenseMap.get(m.id) || 0);
    return {
      ...m,
      member_count: memberCountMap.get(m.id) || 0,
      total_deposit: totalDeposit,
      total_bazar: totalBazar,
      total_meals: totalMeals,
      total_expense: totalExpense,
      meal_rate: totalMeals > 0 ? round2(totalBazar / totalMeals) : 0,
    };
  });

  res.json({ months: enriched });
});

router.post('/months', async (req, res) => {
  const year = Number(req.body?.year);
  const month = Number(req.body?.month);
  const copyMembersFromMonthId = req.body?.copyMembersFromMonthId
    ? parseId(req.body.copyMembersFromMonthId)
    : null;
  const includeDefaultExpenses = Boolean(req.body?.includeDefaultExpenses);

  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return res.status(400).json({ error: 'Please provide a valid year.' });
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return res.status(400).json({ error: 'Please provide a valid month (1-12).' });
  }

  const title =
    typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim()
      : formatMonthTitle(year, month);

  const [existing] = await db
    .select({ id: months.id })
    .from(months)
    .where(
      and(
        eq(months.user_id, req.user.id),
        eq(months.year, year),
        eq(months.month, month)
      )
    )
    .limit(1);

  if (existing) {
    return res.status(409).json({
      error: `Calculation for ${formatMonthTitle(year, month)} already exists.`,
    });
  }

  const createdId = await db.transaction(async (tx) => {
    const [createdMonth] = await tx
      .insert(months)
      .values({
        user_id: req.user.id,
        year,
        month,
        title,
      })
      .returning({ id: months.id });

    const newMonthId = createdMonth.id;

    if (copyMembersFromMonthId) {
      const [sourceMonth] = await tx
        .select({ id: months.id })
        .from(months)
        .where(
          and(
            eq(months.id, copyMembersFromMonthId),
            eq(months.user_id, req.user.id)
          )
        )
        .limit(1);

      if (sourceMonth) {
        const prevMembers = await tx
          .select({ name: members.name, sort_order: members.sort_order })
          .from(members)
          .where(eq(members.month_id, sourceMonth.id))
          .orderBy(asc(members.sort_order), asc(members.id));

        if (prevMembers.length > 0) {
          await tx.insert(members).values(
            prevMembers.map((m, idx) => ({
              month_id: newMonthId,
              name: m.name,
              sort_order: idx,
            }))
          );
        }
      }
    }

    if (includeDefaultExpenses) {
      await tx.insert(expenseItems).values(
        DEFAULT_EXPENSE_ITEMS.map((name, idx) => ({
          month_id: newMonthId,
          name,
          sort_order: idx,
        }))
      );
    }

    return newMonthId;
  });

  res.status(201).json(await getMonthPayload(createdId, req.user.id));
});

router.patch('/months/:monthId', async (req, res) => {
  const month = await getMonthOr404(req, res);
  if (!month) return;

  const nextTitle =
    typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim()
      : month.title;
  const nextStatus =
    req.body?.status === 'open' || req.body?.status === 'closed'
      ? req.body.status
      : month.status;

  await db
    .update(months)
    .set({ title: nextTitle, status: nextStatus })
    .where(and(eq(months.id, month.id), eq(months.user_id, req.user.id)));

  res.json(await getMonthPayload(month.id, req.user.id));
});

router.delete('/months/:monthId', async (req, res) => {
  const month = await getMonthOr404(req, res);
  if (!month) return;

  await db
    .delete(months)
    .where(and(eq(months.id, month.id), eq(months.user_id, req.user.id)));
  res.json({ deleted: true, id: month.id });
});

router.get('/months/:monthId/data', async (req, res) => {
  const month = await getMonthOr404(req, res);
  if (!month) return;
  res.json(await getMonthPayload(month.id, req.user.id));
});

// Optional sample month seeder for quick exploration
router.post('/months/seed-demo', async (req, res) => {
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth() + 1;

  const userMonths = await db
    .select({ year: months.year, month: months.month })
    .from(months)
    .where(eq(months.user_id, req.user.id));

  const existingKeys = new Set(userMonths.map((m) => `${m.year}-${m.month}`));

  // Find first unused month starting from current month
  for (let i = 0; i < 24; i++) {
    if (!existingKeys.has(`${year}-${month}`)) break;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  const mm = String(month).padStart(2, '0');
  const monthId = await db.transaction(async (tx) => {
    const [createdMonth] = await tx
      .insert(months)
      .values({
        user_id: req.user.id,
        year,
        month,
        title: formatMonthTitle(year, month),
      })
      .returning({ id: months.id });
    const mId = createdMonth.id;

    const names = ['Rahim', 'Karim', 'Tanvir', 'Nayeem', 'Sajib'];
    const insertedMembers = await tx
      .insert(members)
      .values(names.map((name, idx) => ({ month_id: mId, name, sort_order: idx })))
      .returning({ id: members.id });

    const memberIds = insertedMembers.map((m) => m.id);

    // Deposits
    const initialDeposits = [6500, 6000, 6500, 5500, 6000];
    await tx.insert(deposits).values(
      memberIds.map((memberId, idx) => ({
        month_id: mId,
        member_id: memberId,
        date: `${year}-${mm}-01`,
        amount: initialDeposits[idx],
        note: 'Monthly opening deposit',
      }))
    );

    // Bazars
    await tx.insert(bazars).values([
      {
        month_id: mId,
        member_id: memberIds[0],
        shopper_name: 'Rahim',
        date: `${year}-${mm}-01`,
        description: 'Rice 25kg, Oil 5L, Lentils, Spices',
        amount: 3250,
      },
      {
        month_id: mId,
        member_id: memberIds[1],
        shopper_name: 'Karim',
        date: `${year}-${mm}-03`,
        description: 'Chicken, Vegetables, Potatoes, Onion',
        amount: 1480,
      },
      {
        month_id: mId,
        member_id: memberIds[2],
        shopper_name: 'Tanvir',
        date: `${year}-${mm}-05`,
        description: 'Fish, Eggs (2 trays), Green chili',
        amount: 1620,
      },
      {
        month_id: mId,
        member_id: memberIds[3],
        shopper_name: 'Nayeem',
        date: `${year}-${mm}-07`,
        description: 'Beef, Vegetables, Garlic, Ginger',
        amount: 1850,
      },
    ]);

    // Meals for first 7 days
    const mealPattern = [
      [2, 2, 2, 1.5, 2],
      [2, 2, 1, 2, 2],
      [2, 1.5, 2, 2, 2],
      [2, 2, 2, 2, 1],
      [2.5, 2, 2, 1.5, 2],
      [2, 2, 2, 2, 2],
      [2, 1, 2, 2, 2],
    ];
    const mealValues = [];
    mealPattern.forEach((dayRow, dayIdx) => {
      dayRow.forEach((cnt, memberIdx) => {
        mealValues.push({
          month_id: mId,
          member_id: memberIds[memberIdx],
          day: dayIdx + 1,
          meal_count: cnt,
        });
      });
    });
    await tx.insert(meals).values(mealValues);

    // Expenses
    const expensesSeed = [
      ['House Rent', 'Room-wise rent', [3500, 3500, 3200, 3200, 3000]],
      ['Electricity', 'Split equally', [520, 520, 520, 520, 520]],
      ['Gas & Water', 'Split equally', [300, 300, 300, 300, 300]],
      ['WiFi', '100Mbps Broadband', [240, 240, 240, 240, 240]],
      ['Maid (Bua)', 'Cooking & cleaning', [600, 600, 600, 600, 600]],
    ];

    const insertedItems = await tx
      .insert(expenseItems)
      .values(
        expensesSeed.map(([name, note], idx) => ({
          month_id: mId,
          name,
          note,
          sort_order: idx,
        }))
      )
      .returning({ id: expenseItems.id });

    const cellValues = [];
    expensesSeed.forEach(([, , amounts], idx) => {
      const itemId = insertedItems[idx].id;
      amounts.forEach((amt, mIdx) => {
        cellValues.push({
          expense_item_id: itemId,
          member_id: memberIds[mIdx],
          amount: amt,
        });
      });
    });
    await tx.insert(expenseCells).values(cellValues);

    return mId;
  });

  res.status(201).json(await getMonthPayload(monthId, req.user.id));
});

// ==========================================
// MEMBERS
// ==========================================

router.post('/months/:monthId/members', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    return res.status(400).json({ error: 'Member name is required.' });
  }

  const [maxRow] = await db
    .select({
      max_order: sql`COALESCE(MAX(${members.sort_order}), -1)::int`,
    })
    .from(members)
    .where(eq(members.month_id, month.id));

  await db.insert(members).values({
    month_id: month.id,
    name,
    sort_order: Number(maxRow?.max_order ?? -1) + 1,
  });

  res.status(201).json(await getMonthPayload(month.id, req.user.id));
});

router.patch('/months/:monthId/members/:memberId', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const memberId = parseId(req.params.memberId);
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!memberId || !name) {
    return res.status(400).json({ error: 'Valid member ID and name are required.' });
  }

  const updated = await db
    .update(members)
    .set({ name })
    .where(and(eq(members.id, memberId), eq(members.month_id, month.id)))
    .returning({ id: members.id });

  if (updated.length === 0) {
    return res.status(404).json({ error: 'Member not found.' });
  }

  res.json(await getMonthPayload(month.id, req.user.id));
});

router.delete('/months/:monthId/members/:memberId', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const memberId = parseId(req.params.memberId);
  if (!memberId) {
    return res.status(400).json({ error: 'Invalid member ID.' });
  }

  const deleted = await db
    .delete(members)
    .where(and(eq(members.id, memberId), eq(members.month_id, month.id)))
    .returning({ id: members.id });

  if (deleted.length === 0) {
    return res.status(404).json({ error: 'Member not found.' });
  }

  res.json(await getMonthPayload(month.id, req.user.id));
});

// ==========================================
// DEPOSITS
// ==========================================

router.post('/months/:monthId/deposits', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const memberId = parseId(req.body?.member_id);
  const amount = Number(req.body?.amount);
  const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';

  if (!memberId) {
    return res.status(400).json({ error: 'Please select a member.' });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Deposit amount must be greater than 0.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Please provide a valid date (YYYY-MM-DD).' });
  }

  const [member] = await db
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.id, memberId), eq(members.month_id, month.id)))
    .limit(1);

  if (!member) {
    return res.status(404).json({ error: 'Member not found in this month.' });
  }

  await db.insert(deposits).values({
    month_id: month.id,
    member_id: memberId,
    date,
    amount: round2(amount),
    note,
  });

  res.status(201).json(await getMonthPayload(month.id, req.user.id));
});

router.patch('/months/:monthId/deposits/:id', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const id = parseId(req.params.id);
  const [existing] = id
    ? await db
        .select()
        .from(deposits)
        .where(and(eq(deposits.id, id), eq(deposits.month_id, month.id)))
        .limit(1)
    : [];

  if (!existing) {
    return res.status(404).json({ error: 'Deposit not found.' });
  }

  const memberId =
    req.body?.member_id !== undefined ? parseId(req.body.member_id) : existing.member_id;
  const amount =
    req.body?.amount !== undefined ? Number(req.body.amount) : existing.amount;
  const date =
    typeof req.body?.date === 'string' ? req.body.date.trim() : existing.date;
  const note =
    typeof req.body?.note === 'string' ? req.body.note.trim() : existing.note;

  if (
    !memberId ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    return res.status(400).json({ error: 'Invalid deposit details.' });
  }

  const [member] = await db
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.id, memberId), eq(members.month_id, month.id)))
    .limit(1);

  if (!member) {
    return res.status(404).json({ error: 'Member not found in this month.' });
  }

  await db
    .update(deposits)
    .set({
      member_id: memberId,
      date,
      amount: round2(amount),
      note,
    })
    .where(and(eq(deposits.id, id), eq(deposits.month_id, month.id)));

  res.json(await getMonthPayload(month.id, req.user.id));
});

router.delete('/months/:monthId/deposits/:id', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid deposit ID.' });

  const deleted = await db
    .delete(deposits)
    .where(and(eq(deposits.id, id), eq(deposits.month_id, month.id)))
    .returning({ id: deposits.id });

  if (deleted.length === 0) {
    return res.status(404).json({ error: 'Deposit not found.' });
  }

  res.json(await getMonthPayload(month.id, req.user.id));
});

// ==========================================
// BAZARS
// ==========================================

router.post('/months/:monthId/bazars', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const memberId = req.body?.member_id ? parseId(req.body.member_id) : null;
  let shopperName =
    typeof req.body?.shopper_name === 'string' ? req.body.shopper_name.trim() : '';
  const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
  const description =
    typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const amount = Number(req.body?.amount);

  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Bazar amount must be greater than 0.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Please provide a valid date (YYYY-MM-DD).' });
  }

  if (memberId) {
    const [member] = await db
      .select({ id: members.id, name: members.name })
      .from(members)
      .where(and(eq(members.id, memberId), eq(members.month_id, month.id)))
      .limit(1);

    if (!member) {
      return res.status(404).json({ error: 'Selected shopper not found in this month.' });
    }
    if (!shopperName) shopperName = member.name;
  }

  await db.insert(bazars).values({
    month_id: month.id,
    member_id: memberId,
    shopper_name: shopperName,
    date,
    description,
    amount: round2(amount),
  });

  res.status(201).json(await getMonthPayload(month.id, req.user.id));
});

router.patch('/months/:monthId/bazars/:id', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const id = parseId(req.params.id);
  const [existing] = id
    ? await db
        .select()
        .from(bazars)
        .where(and(eq(bazars.id, id), eq(bazars.month_id, month.id)))
        .limit(1)
    : [];

  if (!existing) {
    return res.status(404).json({ error: 'Bazar entry not found.' });
  }

  const memberId =
    req.body?.member_id === null || req.body?.member_id === ''
      ? null
      : req.body?.member_id !== undefined
        ? parseId(req.body.member_id)
        : existing.member_id;
  let shopperName =
    typeof req.body?.shopper_name === 'string'
      ? req.body.shopper_name.trim()
      : existing.shopper_name;
  const date =
    typeof req.body?.date === 'string' ? req.body.date.trim() : existing.date;
  const description =
    typeof req.body?.description === 'string'
      ? req.body.description.trim()
      : existing.description;
  const amount =
    req.body?.amount !== undefined ? Number(req.body.amount) : existing.amount;

  if (!Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: 'Invalid bazar details.' });
  }

  if (memberId) {
    const [member] = await db
      .select({ id: members.id, name: members.name })
      .from(members)
      .where(and(eq(members.id, memberId), eq(members.month_id, month.id)))
      .limit(1);

    if (!member) {
      return res.status(404).json({ error: 'Selected shopper not found in this month.' });
    }
    shopperName = member.name;
  } else if (req.body?.member_id === null || req.body?.member_id === '') {
    shopperName = '';
  }

  await db
    .update(bazars)
    .set({
      member_id: memberId,
      shopper_name: shopperName,
      date,
      description,
      amount: round2(amount),
    })
    .where(and(eq(bazars.id, id), eq(bazars.month_id, month.id)));

  res.json(await getMonthPayload(month.id, req.user.id));
});

router.delete('/months/:monthId/bazars/:id', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid bazar ID.' });

  const deleted = await db
    .delete(bazars)
    .where(and(eq(bazars.id, id), eq(bazars.month_id, month.id)))
    .returning({ id: bazars.id });

  if (deleted.length === 0) {
    return res.status(404).json({ error: 'Bazar entry not found.' });
  }

  res.json(await getMonthPayload(month.id, req.user.id));
});

// ==========================================
// DAILY MEALS (SHEET BATCH API)
// ==========================================

router.put('/months/:monthId/meals/batch', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const entries = Array.isArray(req.body?.entries) ? req.body.entries : null;
  if (!entries) {
    return res.status(400).json({ error: 'entries array is required.' });
  }

  const daysInMonth = getDaysInMonth(month.year, month.month);
  const memberRows = await db
    .select({ id: members.id })
    .from(members)
    .where(eq(members.month_id, month.id));
  const validMembers = new Set(memberRows.map((m) => m.id));

  // Deduplicate by (memberId, day) keeping the last entry
  const deduped = new Map();
  for (const entry of entries) {
    const memberId = parseId(entry.member_id);
    const day = Number(entry.day);
    const mealCount = Number(entry.meal_count);

    if (!memberId || !validMembers.has(memberId)) continue;
    if (!Number.isInteger(day) || day < 1 || day > daysInMonth) continue;
    if (!Number.isFinite(mealCount) || mealCount < 0) continue;

    deduped.set(`${memberId}:${day}`, {
      month_id: month.id,
      member_id: memberId,
      day,
      meal_count: round2(mealCount),
    });
  }

  const toUpsert = [];
  const toDelete = [];
  for (const item of deduped.values()) {
    if (item.meal_count === 0) {
      toDelete.push(item);
    } else {
      toUpsert.push(item);
    }
  }

  await db.transaction(async (tx) => {
    if (toDelete.length > 0) {
      const deleteConditions = toDelete.map((d) =>
        and(eq(meals.member_id, d.member_id), eq(meals.day, d.day))
      );
      await tx
        .delete(meals)
        .where(and(eq(meals.month_id, month.id), or(...deleteConditions)));
    }

    if (toUpsert.length > 0) {
      await tx
        .insert(meals)
        .values(toUpsert)
        .onConflictDoUpdate({
          target: [meals.month_id, meals.member_id, meals.day],
          set: { meal_count: sql`excluded.meal_count` },
        });
    }
  });

  res.json(await getMonthPayload(month.id, req.user.id));
});

// ==========================================
// EXPENSES (SHEET API)
// ==========================================

router.post('/months/:monthId/expenses', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  const totalToSplit =
    req.body?.totalToSplit !== undefined && req.body?.totalToSplit !== ''
      ? Number(req.body.totalToSplit)
      : null;

  if (!name) {
    return res.status(400).json({ error: 'Expense name is required.' });
  }

  await db.transaction(async (tx) => {
    const [maxRow] = await tx
      .select({
        max_order: sql`COALESCE(MAX(${expenseItems.sort_order}), -1)::int`,
      })
      .from(expenseItems)
      .where(eq(expenseItems.month_id, month.id));

    const [createdItem] = await tx
      .insert(expenseItems)
      .values({
        month_id: month.id,
        name,
        note,
        sort_order: Number(maxRow?.max_order ?? -1) + 1,
      })
      .returning({ id: expenseItems.id });

    if (totalToSplit !== null && Number.isFinite(totalToSplit) && totalToSplit > 0) {
      const monthMembers = await tx
        .select({ id: members.id })
        .from(members)
        .where(eq(members.month_id, month.id))
        .orderBy(asc(members.sort_order), asc(members.id));

      if (monthMembers.length > 0) {
        const share = round2(totalToSplit / monthMembers.length);
        await tx.insert(expenseCells).values(
          monthMembers.map((m) => ({
            expense_item_id: createdItem.id,
            member_id: m.id,
            amount: share,
          }))
        );
      }
    }
  });

  res.status(201).json(await getMonthPayload(month.id, req.user.id));
});

router.patch('/months/:monthId/expenses/:itemId', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const itemId = parseId(req.params.itemId);
  const [existing] = itemId
    ? await db
        .select()
        .from(expenseItems)
        .where(and(eq(expenseItems.id, itemId), eq(expenseItems.month_id, month.id)))
        .limit(1)
    : [];

  if (!existing) {
    return res.status(404).json({ error: 'Expense row not found.' });
  }

  const name =
    typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim()
      : existing.name;
  const note =
    typeof req.body?.note === 'string' ? req.body.note.trim() : existing.note;

  await db
    .update(expenseItems)
    .set({ name, note })
    .where(and(eq(expenseItems.id, itemId), eq(expenseItems.month_id, month.id)));

  res.json(await getMonthPayload(month.id, req.user.id));
});

router.delete('/months/:monthId/expenses/:itemId', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const itemId = parseId(req.params.itemId);
  if (!itemId) return res.status(400).json({ error: 'Invalid expense ID.' });

  const deleted = await db
    .delete(expenseItems)
    .where(and(eq(expenseItems.id, itemId), eq(expenseItems.month_id, month.id)))
    .returning({ id: expenseItems.id });

  if (deleted.length === 0) {
    return res.status(404).json({ error: 'Expense row not found.' });
  }

  res.json(await getMonthPayload(month.id, req.user.id));
});

router.put('/months/:monthId/expenses/cells/batch', async (req, res) => {
  const month = await requireOpenMonth(req, res);
  if (!month) return;

  const entries = Array.isArray(req.body?.entries) ? req.body.entries : null;
  if (!entries) {
    return res.status(400).json({ error: 'entries array is required.' });
  }

  const [itemRows, memberRows] = await Promise.all([
    db
      .select({ id: expenseItems.id })
      .from(expenseItems)
      .where(eq(expenseItems.month_id, month.id)),
    db
      .select({ id: members.id })
      .from(members)
      .where(eq(members.month_id, month.id)),
  ]);

  const validItems = new Set(itemRows.map((i) => i.id));
  const validMembers = new Set(memberRows.map((m) => m.id));

  const deduped = new Map();
  for (const entry of entries) {
    const itemId = parseId(entry.expense_item_id);
    const memberId = parseId(entry.member_id);
    const amount = Number(entry.amount);

    if (!itemId || !validItems.has(itemId)) continue;
    if (!memberId || !validMembers.has(memberId)) continue;
    if (!Number.isFinite(amount) || amount < 0) continue;

    deduped.set(`${itemId}:${memberId}`, {
      expense_item_id: itemId,
      member_id: memberId,
      amount: round2(amount),
    });
  }

  const toUpsert = [];
  const toDelete = [];
  for (const cell of deduped.values()) {
    if (cell.amount === 0) {
      toDelete.push(cell);
    } else {
      toUpsert.push(cell);
    }
  }

  await db.transaction(async (tx) => {
    if (toDelete.length > 0) {
      const deleteConditions = toDelete.map((d) =>
        and(
          eq(expenseCells.expense_item_id, d.expense_item_id),
          eq(expenseCells.member_id, d.member_id)
        )
      );
      await tx.delete(expenseCells).where(or(...deleteConditions));
    }

    if (toUpsert.length > 0) {
      await tx
        .insert(expenseCells)
        .values(toUpsert)
        .onConflictDoUpdate({
          target: [expenseCells.expense_item_id, expenseCells.member_id],
          set: { amount: sql`excluded.amount` },
        });
    }
  });

  res.json(await getMonthPayload(month.id, req.user.id));
});

export default router;
