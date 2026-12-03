import { deviceClock } from '#lib/dates/device-clock.svelte.js';
import type { CommandDraft } from './commands.js';

/** Stamps the time a member did it (docs/dev/04 §4.11.2); the one place a command gets its `issuedAt`. */
export function issueCommand<D extends CommandDraft>(draft: D): D & { issuedAt: number } {
	return { ...draft, issuedAt: deviceClock.now() };
}

/** `issueCommand` for a form that may not be a command yet (a builder answered null). */
export function issueCommandOrNull<D extends CommandDraft>(
	draft: D | null
): (D & { issuedAt: number }) | null {
	return draft === null ? null : issueCommand(draft);
}
