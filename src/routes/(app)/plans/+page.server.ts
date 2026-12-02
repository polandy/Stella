import { todayFor } from '#lib/dates/today.js';
import { systemClock } from '#lib/server/clock.js';
import { householdPlanActions, readHouseholdPlans } from '../_shared/household-plans';
import type { Actions, PageServerLoad } from './$types';

// Only ticking done happens here; the rest stays on the person's card (docs/dev/02 §2.27.9).

export const load: PageServerLoad = async ({ locals }) => ({
	today: todayFor(systemClock),
	plans: await readHouseholdPlans(locals)
});

export const actions = householdPlanActions('/plans') satisfies Actions;
