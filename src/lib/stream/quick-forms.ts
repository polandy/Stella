import { addDays } from '../dates/month';

// The checks and the day of the write field's short forms (docs/dev/02 §2.22.1).

export type DueChoice = 'today' | 'tomorrow' | 'week' | 'none';
export type QuickProblem = 'person' | 'title';

const DAYS_AHEAD = { today: 0, tomorrow: 1, week: 7 } as const;

/** The ISO day a to-do is due by, or '' for none. */
export function dueOnFor(choice: DueChoice, today: string): string {
	return choice === 'none' ? '' : addDays(today, DAYS_AHEAD[choice]);
}

interface QuickEntry {
	contactId: string;
	title: string;
}

function problemOf({ contactId, title }: QuickEntry): QuickProblem | null {
	if (!contactId) return 'person';
	return title.trim() ? null : 'title';
}

export const checkQuickGift: (entry: QuickEntry) => QuickProblem | null = problemOf;
export const checkQuickTodo: (entry: QuickEntry) => QuickProblem | null = problemOf;
