import { occasionDayOf } from '../../../gifts/occasions';
import type { PartialDate } from '../../../dates/partial-date';
import type { Viewer } from '../../access/visibility';
import type { GiftDeps, OpenIdea } from './gifts';

/** The visible open and bought gifts, each with its occasion's day or null and its recipient's birth date (docs/dev/02 §2.25.6). */
export async function listPlanned(
	deps: Pick<GiftDeps, 'gifts'>,
	viewer: Viewer
): Promise<(OpenIdea & { on: string | null; birth: PartialDate | null })[]> {
	return (await deps.gifts.listPlannedVisibleTo(viewer)).map((gift) => ({
		...gift,
		on: occasionDayOf(gift, gift.birth)
	}));
}
