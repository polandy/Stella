import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { todayFor } from '#lib/dates/today.js';
import { pickedDay } from '#lib/memories/memories.js';
import { memoriesOn } from '#lib/server/domain/memories/memories.js';
import { memoryYearsForView } from '../_shared/memories-view';
import type { PageServerLoad } from './$types';

// What the reader may see on a day in earlier years (docs/dev/02 §2.12.1); `?day=` is never one still to come.

export const load: PageServerLoad = async ({ locals, url }) => {
	const viewer = requireViewer(locals);
	const today = todayFor(systemClock);
	const day = pickedDay(url.searchParams.get('day'), today);
	const { years, photos } = await memoriesOn(locals.services.media.memoryDeps, viewer, day);
	return { today, day, years: memoryYearsForView(years, photos) };
};
