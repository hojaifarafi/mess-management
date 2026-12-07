export * from './db/index.js';

const MONTH_NAMES = [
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

export function formatMonthTitle(year, month) {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

export function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}
