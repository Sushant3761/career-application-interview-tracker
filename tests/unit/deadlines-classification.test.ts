import { classifyDeadlineTimeframe } from '../../backend/modules/deadlines/deadlines.classification';

describe('Deadline Timeframe Classification Logic', () => {
  const refDate = new Date('2026-10-07T12:00:00.000Z');

  it('should classify past deadlines as OVERDUE', () => {
    const pastDate = new Date('2026-10-07T11:59:59.999Z');
    expect(classifyDeadlineTimeframe(pastDate, refDate)).toBe('OVERDUE');

    const yesterday = new Date('2026-10-06T12:00:00.000Z');
    expect(classifyDeadlineTimeframe(yesterday, refDate)).toBe('OVERDUE');
  });

  it('should classify deadlines due later today as TODAY', () => {
    const exactNow = new Date('2026-10-07T12:00:00.000Z');
    expect(classifyDeadlineTimeframe(exactNow, refDate)).toBe('TODAY');

    const endOfToday = new Date('2026-10-07T23:59:59.999');
    expect(classifyDeadlineTimeframe(endOfToday, refDate)).toBe('TODAY');
  });

  it('should classify deadlines due tomorrow as TOMORROW', () => {
    const startOfTomorrow = new Date('2026-10-08T00:00:00.000');
    expect(classifyDeadlineTimeframe(startOfTomorrow, refDate)).toBe('TOMORROW');

    const endOfTomorrow = new Date('2026-10-08T23:59:59.999');
    expect(classifyDeadlineTimeframe(endOfTomorrow, refDate)).toBe('TOMORROW');
  });

  it('should classify deadlines due within 2-3 days as NEXT_3_DAYS', () => {
    const day2 = new Date('2026-10-09T10:00:00.000');
    expect(classifyDeadlineTimeframe(day2, refDate)).toBe('NEXT_3_DAYS');

    const day3End = new Date('2026-10-10T23:59:59.999');
    expect(classifyDeadlineTimeframe(day3End, refDate)).toBe('NEXT_3_DAYS');
  });

  it('should classify deadlines due within 4-7 days as NEXT_7_DAYS', () => {
    const day4 = new Date('2026-10-11T00:00:00.000');
    expect(classifyDeadlineTimeframe(day4, refDate)).toBe('NEXT_7_DAYS');

    const day7End = new Date('2026-10-14T23:59:59.999');
    expect(classifyDeadlineTimeframe(day7End, refDate)).toBe('NEXT_7_DAYS');
  });

  it('should classify deadlines due > 7 days as LATER', () => {
    const day8Start = new Date('2026-10-15T00:00:00.000');
    expect(classifyDeadlineTimeframe(day8Start, refDate)).toBe('LATER');

    const nextMonth = new Date('2026-11-01T12:00:00.000Z');
    expect(classifyDeadlineTimeframe(nextMonth, refDate)).toBe('LATER');
  });

  it('should throw validation error for invalid timestamp format', () => {
    expect(() => classifyDeadlineTimeframe('invalid-date', refDate)).toThrow(
      "Invalid deadline date/time timestamp: 'invalid-date'."
    );
  });
});
