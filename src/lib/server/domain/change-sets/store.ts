/** How long a change set is kept before the next written set or the next start deletes it. */
export const CHANGE_SET_RETENTION_MS = 24 * 60 * 60 * 1000;

/** One applied change set, as stored. */
export interface ChangeSet {
	/** The set's ULID. */
	id: string;
	householdId: string;
	memberId: string;
	createdAt: number;
	/** What takes the set back; kept as JSON. */
	inverse: unknown;
	undoneAt: number | null;
}

/** The port that stores change sets. */
export interface ChangeSetRepository {
	/** False when the id exists already: the earlier row stays. */
	insert(row: ChangeSet): Promise<boolean>;
	find(householdId: string, id: string): Promise<ChangeSet | null>;
	markUndone(householdId: string, id: string, at: number): Promise<void>;
	/** The files of photos kept in sets created before `at` alone: no photo and no later set names them. */
	filesOnlyKeptBefore(at: number): Promise<string[]>;
	/** Deletes the sets created before `at`; returns how many went. */
	pruneBefore(at: number): Promise<number>;
}
