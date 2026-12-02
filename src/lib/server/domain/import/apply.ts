import type { Locale } from '../../../i18n/locales';
import type { Clock } from '../../clock';
import type { Visibility } from '../../access/visibility';
import {
	planMonicaImport,
	type ImportCounts,
	type ImportPlan,
	type ImportWording
} from './monica/plan';
import { readImportFile } from './read';

// The plan is written in one transaction; stable source ids make a re-run insert only what is new, and the outcome shows that.

/** What the repository actually inserted; equals the plan's counts on a first run. */
export interface ImportOutcome {
	inserted: ImportCounts;
}

/** Port the domain owns; the adapter writes a whole plan atomically. */
export interface ImportRepository {
	applyPlan(plan: ImportPlan): Promise<ImportOutcome>;
}

export interface ImportDeps {
	importer: ImportRepository;
	clock: Clock;
}

export interface ImportRequest {
	householdId: string;
	userId: string;
	visibility: Visibility;
	/** The words the plan writes into the imported records (docs/dev/02 §2.19). */
	wording: ImportWording;
	/** The member's language: a nickname in a shown name takes its quote marks. */
	locale: Locale;
}

/** Plans without writing; throws `SqlDumpError` or `MonicaJsonError` for a file Monica did not write. */
export function previewImport(
	deps: Pick<ImportDeps, 'clock'>,
	fileText: string,
	request: ImportRequest
): ImportPlan {
	return planMonicaImport(readImportFile(fileText), { ...request, now: deps.clock.now() });
}

/** Plan and apply a Monica export. Returns the plan (for the report) and what was written. */
export async function applyImport(
	deps: ImportDeps,
	fileText: string,
	request: ImportRequest
): Promise<{ plan: ImportPlan; outcome: ImportOutcome }> {
	const plan = previewImport(deps, fileText, request);
	const outcome = await deps.importer.applyPlan(plan);
	return { plan, outcome };
}
