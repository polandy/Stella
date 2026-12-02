import type { CommandAnswer, RefusedTarget } from '../commands/commands';

/** What became of a watched save (docs/dev/04 ADR-076): *applied* with the result, *refused* with its reason, *kept* waiting on the device. */
export type Delivery =
	| { status: 'applied'; result: unknown }
	| { status: 'refused'; reason: string; refusals?: RefusedTarget[] }
	| { status: 'kept' };

/** What Stella's answer means for a watched save; null while unknown (a "not now", or photos still on their way). */
export function deliveryFor(answer: CommandAnswer, photosLeft: boolean): Delivery | null {
	if (answer.status === 'refused') {
		const { reason, refusals } = answer;
		return refusals ? { status: 'refused', reason, refusals } : { status: 'refused', reason };
	}
	if (answer.status === 'applied' && !photosLeft)
		return { status: 'applied', result: answer.result };
	return null;
}

/** A watched save unsettled when a round ends: done if Stella took it (only photos left), kept otherwise. */
export function deliveryLeftOver(applied: { result: unknown } | null): Delivery {
	return applied ? { status: 'applied', result: applied.result } : { status: 'kept' };
}
