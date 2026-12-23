import { describe, expect, it } from 'bun:test';
import { urgencyDay } from './urgency-day';

// The day `/coming` sorts an outing by (docs/dev/design/screens/coming-up.md).

describe('urgencyDay', () => {
	const exact = (on: string) => ({ on, approximate: false });
	const month = { kind: 'in_month' as const, on: '2050-06' };
	const atAge = { kind: 'at_age' as const, age: 10 };
	const estimated = { on: '2050-01-01', approximate: true };

	it('places a running month on its last day, from its first day on', () => {
		expect(urgencyDay(month, exact('2050-06-01'), '2050-06-01')).toBe('2050-06-30');
		expect(urgencyDay(month, exact('2050-06-01'), '2050-06-30')).toBe('2050-06-30');
	});

	it('places a running estimated year on 31 December', () => {
		expect(urgencyDay(atAge, estimated, '2050-06-15')).toBe('2050-12-31');
	});

	it('leaves a month or year ahead on its first day', () => {
		expect(urgencyDay(month, exact('2050-06-01'), '2050-05-31')).toBe('2050-06-01');
		expect(urgencyDay(atAge, estimated, '2049-12-31')).toBe('2050-01-01');
	});

	it('leaves a period that is over on its first day, so it counts as overdue', () => {
		expect(urgencyDay(month, exact('2050-06-01'), '2050-07-01')).toBe('2050-06-01');
	});

	it('leaves a single day as it is', () => {
		const when = { kind: 'on_date' as const, on: '2050-06-13' };
		expect(urgencyDay(when, exact('2050-06-13'), '2050-06-15')).toBe('2050-06-13');
	});
});
