import { asc, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Tag } from '../domain/tags/tags';
import type { TagColor } from '../../design/tag-colors';
import type * as schema from './schema';
import { tag } from './schema';

// Shared by the repository's lookup and the tag lists, so the two cannot drift apart.

export const tagColumns = {
	id: tag.id,
	householdId: tag.householdId,
	name: tag.name,
	color: tag.color
};

export const toTag = (row: {
	id: string;
	householdId: string;
	name: string;
	color: string;
}): Tag => ({
	id: row.id,
	householdId: row.householdId,
	name: row.name,
	color: row.color as TagColor
});

/** The household's tag of this name, whatever its case; the exact spelling first, else the oldest. Compared here, because SQLite's `lower()` folds only ASCII. */
export function tagNamed(
	db: BunSQLiteDatabase<typeof schema>,
	householdId: string,
	name: string
): Tag | null {
	const key = name.toLowerCase();
	const named = db
		.select(tagColumns)
		.from(tag)
		.where(eq(tag.householdId, householdId))
		.orderBy(asc(tag.createdAt), asc(tag.id))
		.all()
		.filter((row) => row.name.toLowerCase() === key);
	const row = named.find((candidate) => candidate.name === name) ?? named[0];
	return row ? toTag(row) : null;
}

/** The id of the household's tag of this name, the given tag being made where there is none. */
export function reuseOrAddTag(
	db: BunSQLiteDatabase<typeof schema>,
	wanted: typeof tag.$inferInsert
): { id: string; added: number } {
	const existing = tagNamed(db, wanted.householdId, wanted.name);
	if (existing) return { id: existing.id, added: 0 };
	const added = db.insert(tag).values(wanted).onConflictDoNothing().returning({ id: tag.id }).all();
	return { id: wanted.id, added: added.length };
}
