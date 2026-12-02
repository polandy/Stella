// One entry as the idea draws near, so there is time to plan, never a second on the day (docs/dev/02 §2.27.11).

import { addDays } from '../dates/month';
import type { PartialDate } from '../dates/partial-date';
import { dayOfInstant } from '../dates/today';
import { WHEN_LEAD_DAYS, whenDay } from '../when/resolve';
import { planState, type PlanTiming } from './card';

/** `WHEN_LEAD_DAYS` before, or the noted day if later; fixed once set; none for *some time*, a past day, an age, an estimated year or a done idea. */
export function planLeadDay(
	plan: PlanTiming,
	birth: PartialDate | null,
	today: string
): string | null {
	if (plan.doneOn !== null || plan.when === null) return null;
	const state = planState(plan, birth, today);
	const day = whenDay(plan.when, birth);
	if (!state || !day || day.approximate || state.kind === 'passed') return null;
	// An age reached holds from then on: there is no day left to stand before.
	if (plan.when.kind === 'from_age' && state.kind === 'due') return null;
	const lead = addDays(day.on, -WHEN_LEAD_DAYS);
	const noted = dayOfInstant(plan.createdAt);
	return lead > noted ? lead : noted;
}
