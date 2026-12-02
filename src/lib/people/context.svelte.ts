import { getContext, setContext } from 'svelte';
import type { PersonContext } from './context';

// The shell loads what the viewer may see of namesakes' ties and circles once per navigation, so every picker reads one map (docs/dev/02 §2.2.3).

const CONTEXT_KEY = Symbol('people-context');

type Read = () => Record<string, PersonContext> | undefined;

/** Puts the shell's context in reach of every picker below it. Call once, from the app shell. */
export function providePeopleContext(read: Read): void {
	setContext(CONTEXT_KEY, read);
}

/** The context by person id, reactive when read inside `$derived`; empty outside the shell. */
export function usePeopleContext(): () => ReadonlyMap<string, PersonContext> {
	const read = getContext<Read | undefined>(CONTEXT_KEY);
	return () => new Map(Object.entries(read?.() ?? {}));
}
