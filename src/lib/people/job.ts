// Job title and company (docs/dev/02 §2.2, §2.9): one short form and one "found by the job" rule for every surface.

/** The most characters either field holds; the domain refuses more, the inputs stop there. */
export const JOB_FIELD_MAX_LENGTH = 200;

/** The two parts, trimmed; at least one is set wherever a `Job` is passed around. */
export interface Job {
	jobTitle: string | null;
	company: string | null;
}

/** The two parts as a record carries them — either may be missing or blank. */
interface JobFields {
	jobTitle?: string | null;
	company?: string | null;
}

const trimmedOrNull = (value: string | null | undefined): string | null => value?.trim() || null;

/** Lower-case with accents stripped, the folding every other name match uses. */
const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The job as shown, or null when neither part is on record. */
export function jobOf(person: JobFields): Job | null {
	const jobTitle = trimmedOrNull(person.jobTitle);
	const company = trimmedOrNull(person.company);
	return jobTitle === null && company === null ? null : { jobTitle, company };
}

/** "Teacher at …", or one part alone, or null; `at` keeps this language-free. */
export function jobShortForm(
	person: JobFields,
	at: (parts: { job: string; company: string }) => string
): string | null {
	const job = jobOf(person);
	if (job === null) return null;
	if (job.jobTitle !== null && job.company !== null)
		return at({ job: job.jobTitle, company: job.company });
	return job.jobTitle ?? job.company;
}

/** What a person is otherwise found by: every name they go by, and their description. */
interface Searchable extends JobFields {
	displayName: string;
	firstName?: string | null;
	lastName?: string | null;
	nickname?: string | null;
	formerName?: string | null;
	description?: string | null;
}

/** Whether a query word is only in the job, so the row says *Job* (as `foundByFormerName`). */
export function foundByJob(person: Searchable, query: string): boolean {
	const job = jobOf(person);
	if (job === null) return false;
	const words = fold(query).split(/\s+/).filter(Boolean);
	const jobText = fold([job.jobTitle, job.company].filter(Boolean).join(' '));
	const otherText = fold(
		[
			person.displayName,
			person.firstName,
			person.lastName,
			person.nickname,
			person.formerName,
			person.description
		]
			.filter((part): part is string => typeof part === 'string')
			.join(' ')
	);
	return words.some((word) => jobText.includes(word) && !otherText.includes(word));
}

/** Where a job is edited: under the name in the header, or the profile card's *Job* row. */
export const JOB_EDITOR_PLACES = ['header', 'profile'] as const;
export type JobEditorPlace = (typeof JOB_EDITOR_PLACES)[number];

/** The last job save's error for the editor that posted it, or null. */
export function jobErrorFor(
	place: JobEditorPlace,
	/** The page's last form result, whichever action produced it. */
	result: Record<string, unknown> | null | undefined
): string | null {
	if (result?.jobErrorAt !== place) return null;
	return typeof result.jobError === 'string' ? result.jobError : null;
}
