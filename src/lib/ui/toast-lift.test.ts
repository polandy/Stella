import { describe, expect, it } from 'bun:test';
import { toastLift } from './toast-lift';

const REST = { top: 680, bottom: 720 };
const GAP = 8;

describe('toastLift', () => {
	it('leaves the toasts in place without a bar', () => {
		expect(toastLift(REST, [], GAP)).toBe(0);
	});

	it('lifts the toasts to stand a gap above a bar they would cover', () => {
		expect(toastLift(REST, [{ top: 640, bottom: 736 }], GAP)).toBe(720 - 640 + 8);
	});

	it('lifts them off a bar whose edge comes closer than the gap', () => {
		expect(toastLift(REST, [{ top: 724, bottom: 780 }], GAP)).toBe(4);
	});

	it('leaves them in place for a bar higher up the page, and for one below', () => {
		expect(toastLift(REST, [{ top: 400, bottom: 460 }], GAP)).toBe(0);
		expect(toastLift(REST, [{ top: 728, bottom: 780 }], GAP)).toBe(0);
	});

	it('clears the higher of two bars', () => {
		const bars = [
			{ top: 690, bottom: 730 },
			{ top: 650, bottom: 685 }
		];
		expect(toastLift(REST, bars, GAP)).toBe(720 - 650 + 8);
	});
});
