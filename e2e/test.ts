import { test as base } from '@playwright/test';

export * from '@playwright/test';

/** The instant both clocks start at: the server through `STELLA_FIXED_NOW` (`e2e:server`), the browser here; a Wednesday mid-month, so no month edge and no leap day is near. */
export const FIXED_NOW = '2050-06-15T12:00:00Z';

/* Only `Date` is shifted and keeps running; faked timers would change the timing of every spec. */
const shiftDate = (start: number) => {
	const RealDate = Date;
	const offset = start - RealDate.now();
	class ShiftedDate extends RealDate {
		constructor(...args: unknown[]) {
			super(...((args.length === 0 ? [RealDate.now() + offset] : args) as [number]));
		}
		static now() {
			return RealDate.now() + offset;
		}
	}
	globalThis.Date = ShiftedDate as DateConstructor;
};

/* A spec that installs its own fake clock turns the shift off with `test.use({ shiftedDate: false })`: the two do not combine. */
export const test = base.extend<{ shiftedDate: boolean }>({
	shiftedDate: [true, { option: true }],
	context: async ({ context, shiftedDate }, use) => {
		if (shiftedDate) await context.addInitScript(shiftDate, new Date(FIXED_NOW).getTime());
		await use(context);
	}
});
