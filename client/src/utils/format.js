export function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function formatMoney(n) {
  const num = Number(n || 0);
  return num.toLocaleString('en-US', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export function formatCurrency(n) {
  const num = Number(n || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}৳${formatMoney(Math.abs(num))}`;
}

export function formatMeal(n) {
  const num = Number(n || 0);
  if (!num) return '';
  return Number.isInteger(num) ? String(num) : String(round2(num));
}

export function colIndexToLetter(index) {
  let n = index;
  let letters = '';
  while (n >= 0) {
    letters = String.fromCharCode((n % 26) + 65) + letters;
    n = Math.floor(n / 26) - 1;
  }
  return letters;
}

export function getDayLabel(year, month, day) {
  const date = new Date(year, month - 1, day);
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' });
  const isWeekend = date.getDay() === 5 || date.getDay() === 6; // Fri/Sat
  return { weekday, isWeekend };
}

export function defaultDateForMonth(year, month) {
  const now = new Date();
  const isSameMonth = now.getFullYear() === year && now.getMonth() + 1 === month;
  const day = isSameMonth ? now.getDate() : 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function downloadCsv(filename, rows) {
  const escape = (val) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = rows.map((r) => r.map(escape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function computeLiveSummary(data) {
  if (!data) return null;
  const { members, deposits, bazars, meals, expenseCells } = data;

  const depositByMember = new Map();
  let totalDeposit = 0;
  for (const d of deposits) {
    const amt = Number(d.amount) || 0;
    totalDeposit += amt;
    depositByMember.set(d.member_id, (depositByMember.get(d.member_id) || 0) + amt);
  }

  let totalBazar = 0;
  for (const b of bazars) {
    totalBazar += Number(b.amount) || 0;
  }

  const mealsByMember = new Map();
  let totalMeals = 0;
  for (const [key, val] of Object.entries(meals || {})) {
    const cnt = Number(val) || 0;
    if (!cnt) continue;
    const memberId = Number(key.split(':')[1]);
    totalMeals += cnt;
    mealsByMember.set(memberId, (mealsByMember.get(memberId) || 0) + cnt);
  }

  const expenseByMember = new Map();
  let totalExpense = 0;
  for (const [key, val] of Object.entries(expenseCells || {})) {
    const amt = Number(val) || 0;
    if (!amt) continue;
    const memberId = Number(key.split(':')[1]);
    totalExpense += amt;
    expenseByMember.set(memberId, (expenseByMember.get(memberId) || 0) + amt);
  }

  const mealRate = totalMeals > 0 ? totalBazar / totalMeals : 0;

  const memberSummaries = members.map((member) => {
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
    totalDeposit: round2(totalDeposit),
    totalBazar: round2(totalBazar),
    totalMeals: round2(totalMeals),
    mealRate: round2(mealRate),
    totalExpense: round2(totalExpense),
    totalCost: round2(totalCost),
    netBalance: round2(totalDeposit - totalCost),
    bazarBalance: round2(totalDeposit - totalBazar),
    members: memberSummaries,
  };
}
