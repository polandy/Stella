import * as v from 'valibot';
import type { StoryCursorView } from './item';

// Anything else is refused, not coerced: "from the top" re-serves the story, "finished" truncates it, both undiagnosable on screen (docs/dev/02 §2.23).

const PointSchema = v.object({
	day: v.pipe(v.string(), v.minLength(1)),
	recordedAt: v.number()
});

/** A source resumes at the top, after a point, or not at all. */
const ResumeSchema = v.union([v.literal('top'), v.literal('finished'), PointSchema]);

// Every source required: a cursor from a page older than a source is refused (*Show earlier* says so) rather than repeating or dropping its items.
const CursorSchema = v.object({
	journal: ResumeSchema,
	interactions: ResumeSchema,
	gifts: ResumeSchema,
	todos: ResumeSchema,
	plans: ResumeSchema
});

/** Parse a posted story cursor, or `null` when it is not one. */
export function parseStoryCursor(body: unknown): StoryCursorView | null {
	const parsed = v.safeParse(CursorSchema, body);
	return parsed.success ? parsed.output : null;
}
