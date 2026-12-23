import { monthEnd } from '../when/resolve';
import type { When } from '../when/when';

/** The day a list by urgency puts an idea on: a running month or estimated year by its last day. */
export function urgencyDay(
	when: When,
	{ on, approximate }: { on: string; approximate: boolean },
	today: string
): string {
	const end = approximate ? `${on.slice(0, 4)}-12-31` : on;
	const last = when.kind === 'in_month' ? monthEnd(when.on) : end;
	return on <= today && today <= last ? last : on;
}
