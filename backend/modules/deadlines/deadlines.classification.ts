import { DeadlineTimeframe, HTTP_STATUS, ERROR_CODES } from '../../config/constants';

/**
 * Classifies a deadline's timeframe relative to a reference date/time.
 * 
 * Classifications:
 * - OVERDUE: strictly in the past relative to referenceDate
 * - TODAY: due later today (until end of referenceDate's calendar day)
 * - TOMORROW: due on referenceDate + 1 day
 * - NEXT_3_DAYS: due within referenceDate + 3 days (excluding today/tomorrow)
 * - NEXT_7_DAYS: due within referenceDate + 7 days (excluding next 3 days)
 * - LATER: due more than 7 days from referenceDate
 */
export function classifyDeadlineTimeframe(
  dueAtInput: string | Date,
  referenceDate: Date = new Date()
): DeadlineTimeframe {
  const dueAt = dueAtInput instanceof Date ? dueAtInput : new Date(dueAtInput);

  if (isNaN(dueAt.getTime())) {
    const error: any = new Error(`Invalid deadline date/time timestamp: '${dueAtInput}'.`);
    error.statusCode = HTTP_STATUS.BAD_REQUEST;
    error.code = ERROR_CODES.VALIDATION_ERROR;
    throw error;
  }

  // Overdue check: strictly before referenceDate
  if (dueAt.getTime() < referenceDate.getTime()) {
    return 'OVERDUE';
  }

  // Calendar boundaries relative to referenceDate
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const date = referenceDate.getDate();

  const endOfToday = new Date(year, month, date, 23, 59, 59, 999);
  if (dueAt.getTime() <= endOfToday.getTime()) {
    return 'TODAY';
  }

  const endOfTomorrow = new Date(year, month, date + 1, 23, 59, 59, 999);
  if (dueAt.getTime() <= endOfTomorrow.getTime()) {
    return 'TOMORROW';
  }

  const endOf3Days = new Date(year, month, date + 3, 23, 59, 59, 999);
  if (dueAt.getTime() <= endOf3Days.getTime()) {
    return 'NEXT_3_DAYS';
  }

  const endOf7Days = new Date(year, month, date + 7, 23, 59, 59, 999);
  if (dueAt.getTime() <= endOf7Days.getTime()) {
    return 'NEXT_7_DAYS';
  }

  return 'LATER';
}
