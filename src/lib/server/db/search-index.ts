import type { Database } from 'bun:sqlite';
import { MENTION_TOKEN_PREFIX } from '../../mentions/mentions';

// Full-text search index (docs/dev/03 §3.5): FTS5 tables and their sync triggers, built on every startup, a no-op when the fingerprint matches; raw SQL since FTS5 is outside Drizzle.

const contactContent = (t: string) =>
	`coalesce(${t}.display_name,'')||' '||coalesce(${t}.first_name,'')||' '||coalesce(${t}.last_name,'')||' '||coalesce(${t}.nickname,'')||' '||coalesce(${t}.former_name,'')||' '||coalesce(${t}.description,'')||' '||coalesce(${t}.how_we_met,'')||' '||coalesce(${t}.met_place,'')||' '||coalesce(${t}.job_title,'')||' '||coalesce(${t}.company,'')`;

// A body with its @-mention tokens cut out: the token holds only ids and the word "contact"; SQLite has no regex, so one token at a time, stopping at none left or an unclosed one.
const strippedBody = (t: string) => `(WITH RECURSIVE strip(s) AS (
			SELECT coalesce(${t}.body,'')
			UNION ALL
			SELECT substr(s,1,instr(s,'${MENTION_TOKEN_PREFIX}')-1)||' '||substr(s,instr(s,'${MENTION_TOKEN_PREFIX}')+instr(substr(s,instr(s,'${MENTION_TOKEN_PREFIX}')),'}'))
			FROM strip WHERE instr(s,'${MENTION_TOKEN_PREFIX}')>0 AND instr(substr(s,instr(s,'${MENTION_TOKEN_PREFIX}')),'}')>0
		) SELECT s FROM strip WHERE instr(s,'${MENTION_TOKEN_PREFIX}')=0 OR instr(substr(s,instr(s,'${MENTION_TOKEN_PREFIX}')),'}')=0 LIMIT 1)`;

// A note's title, body without mention tokens, and the mentioned people's *current* names, so a rename follows (`note_fts_contact_au`).
const noteContent = (t: string) =>
	`coalesce(${t}.title,'')||' '||${strippedBody(t)}||' '||coalesce((SELECT group_concat(c.display_name,' ') FROM note_mention m JOIN contact c ON c.id = m.contact_id WHERE m.note_id = ${t}.id),'')`;

// A gift's title and note; not the link (a shop's address) nor the occasion, a preset key that reads differently per language (docs/dev/02 §2.25.5).
const giftContent = (t: string) => `coalesce(${t}.title,'')||' '||coalesce(${t}.note,'')`;

// A moment's as a note's; its `#tags` are body words, so a tag is found by its plain word too (docs/dev/02 §2.20.2).
const journalContent = (t: string) =>
	`coalesce(${t}.title,'')||' '||${strippedBody(t)}||' '||coalesce((SELECT group_concat(c.display_name,' ') FROM journal_mention m JOIN contact c ON c.id = m.contact_id WHERE m.journal_entry_id = ${t}.id),'')`;

/** `where` is evaluated against `journal_entry j`. */
const reindexMoments = (where: string) => `
			DELETE FROM journal_fts WHERE entry_id IN (SELECT j.id FROM journal_entry j WHERE ${where});
			INSERT INTO journal_fts(entry_id, contact_id, content)
				SELECT j.id, j.contact_id, ${journalContent('j')} FROM journal_entry j WHERE ${where};`;

/** `where` is evaluated against `note n`. */
const reindexNotes = (where: string) => `
			DELETE FROM note_fts WHERE note_id IN (SELECT n.id FROM note n WHERE ${where});
			INSERT INTO note_fts(note_id, contact_id, content)
				SELECT n.id, n.contact_id, ${noteContent('n')} FROM note n WHERE ${where};`;

const TRIGGERS: Record<string, string> = {
	contact_fts_ai: `AFTER INSERT ON contact BEGIN
			INSERT INTO contact_fts(contact_id, content) VALUES (new.id, ${contactContent('new')});
		END`,
	contact_fts_ad: `AFTER DELETE ON contact BEGIN
			DELETE FROM contact_fts WHERE contact_id = old.id;
		END`,
	contact_fts_au: `AFTER UPDATE ON contact BEGIN
			DELETE FROM contact_fts WHERE contact_id = old.id;
			INSERT INTO contact_fts(contact_id, content) VALUES (new.id, ${contactContent('new')});
		END`,
	note_fts_ai: `AFTER INSERT ON note BEGIN
			INSERT INTO note_fts(note_id, contact_id, content) VALUES (new.id, new.contact_id, ${noteContent('new')});
		END`,
	note_fts_ad: `AFTER DELETE ON note BEGIN
			DELETE FROM note_fts WHERE note_id = old.id;
		END`,
	note_fts_au: `AFTER UPDATE ON note BEGIN
			DELETE FROM note_fts WHERE note_id = old.id;
			INSERT INTO note_fts(note_id, contact_id, content) VALUES (new.id, new.contact_id, ${noteContent('new')});
		END`,
	// Mentions are written after the note and rewritten when its body changes, so the index follows them.
	note_fts_mention_ai: `AFTER INSERT ON note_mention BEGIN${reindexNotes('n.id = new.note_id')}
		END`,
	note_fts_mention_ad: `AFTER DELETE ON note_mention BEGIN${reindexNotes('n.id = old.note_id')}
		END`,
	// Only the id is stored (docs/dev/02 §2.20.1), so a rename reaches every note mentioning them.
	note_fts_contact_au: `AFTER UPDATE OF display_name ON contact BEGIN${reindexNotes(
		'n.id IN (SELECT note_id FROM note_mention WHERE contact_id = new.id)'
	)}
		END`,
	// A moment follows its row, its mentions and a mentioned person's rename, as a note does.
	journal_fts_ai: `AFTER INSERT ON journal_entry BEGIN
			INSERT INTO journal_fts(entry_id, contact_id, content) VALUES (new.id, new.contact_id, ${journalContent('new')});
		END`,
	journal_fts_ad: `AFTER DELETE ON journal_entry BEGIN
			DELETE FROM journal_fts WHERE entry_id = old.id;
		END`,
	journal_fts_au: `AFTER UPDATE ON journal_entry BEGIN
			DELETE FROM journal_fts WHERE entry_id = old.id;
			INSERT INTO journal_fts(entry_id, contact_id, content) VALUES (new.id, new.contact_id, ${journalContent('new')});
		END`,
	journal_fts_mention_ai: `AFTER INSERT ON journal_mention BEGIN${reindexMoments('j.id = new.journal_entry_id')}
		END`,
	journal_fts_mention_ad: `AFTER DELETE ON journal_mention BEGIN${reindexMoments('j.id = old.journal_entry_id')}
		END`,
	journal_fts_contact_au: `AFTER UPDATE OF display_name ON contact BEGIN${reindexMoments(
		'j.id IN (SELECT journal_entry_id FROM journal_mention WHERE contact_id = new.id)'
	)}
		END`
};

// Only the title (docs/dev/02 §2.26); done ones stay in the index, the search marks them.
const todoContent = (t: string) => `coalesce(${t}.title,'')`;

// Title, note and link (docs/dev/02 §2.27.10).
const planContent = (t: string) =>
	`coalesce(${t}.title,'') || ' ' || coalesce(${t}.note,'') || ' ' || coalesce(${t}.url,'')`;

// Title, note and description (docs/dev/02 §2.25.17).
const stockContent = (t: string) =>
	`coalesce(${t}.title,'') || ' ' || coalesce(${t}.note,'') || ' ' || coalesce(${t}.description,'')`;

// Over a table only a part-migrated database (a migration test) may lack; left out and fingerprinted so, built at the start that has it.
interface OptionalPart {
	table: string;
	triggers: Record<string, string>;
	content: string;
	backfill: string;
}

// Every path (add, edit, give, remove, restore, merge, Monica import) writes through the one table, so its three triggers cover all.
const OPTIONAL_PARTS: readonly OptionalPart[] = [
	{
		table: 'gift',
		triggers: {
			gift_fts_ai: `AFTER INSERT ON gift BEGIN
			INSERT INTO gift_fts(gift_id, content) VALUES (new.id, ${giftContent('new')});
		END`,
			gift_fts_ad: `AFTER DELETE ON gift BEGIN
			DELETE FROM gift_fts WHERE gift_id = old.id;
		END`,
			gift_fts_au: `AFTER UPDATE ON gift BEGIN
			DELETE FROM gift_fts WHERE gift_id = old.id;
			INSERT INTO gift_fts(gift_id, content) VALUES (new.id, ${giftContent('new')});
		END`
		},
		content: giftContent('gift'),
		backfill: `INSERT INTO gift_fts(gift_id, content) SELECT id, ${giftContent('gift')} FROM gift;`
	},
	{
		table: 'todo',
		triggers: {
			todo_fts_ai: `AFTER INSERT ON todo BEGIN
			INSERT INTO todo_fts(todo_id, content) VALUES (new.id, ${todoContent('new')});
		END`,
			todo_fts_ad: `AFTER DELETE ON todo BEGIN
			DELETE FROM todo_fts WHERE todo_id = old.id;
		END`,
			todo_fts_au: `AFTER UPDATE OF title ON todo BEGIN
			DELETE FROM todo_fts WHERE todo_id = old.id;
			INSERT INTO todo_fts(todo_id, content) VALUES (new.id, ${todoContent('new')});
		END`
		},
		content: todoContent('todo'),
		backfill: `INSERT INTO todo_fts(todo_id, content) SELECT id, ${todoContent('todo')} FROM todo;`
	},
	{
		table: 'activity_idea',
		triggers: {
			plan_fts_ai: `AFTER INSERT ON activity_idea BEGIN
			INSERT INTO plan_fts(plan_id, content) VALUES (new.id, ${planContent('new')});
		END`,
			plan_fts_ad: `AFTER DELETE ON activity_idea BEGIN
			DELETE FROM plan_fts WHERE plan_id = old.id;
		END`,
			plan_fts_au: `AFTER UPDATE OF title, note, url ON activity_idea BEGIN
			DELETE FROM plan_fts WHERE plan_id = old.id;
			INSERT INTO plan_fts(plan_id, content) VALUES (new.id, ${planContent('new')});
		END`
		},
		content: planContent('activity_idea'),
		backfill: `INSERT INTO plan_fts(plan_id, content) SELECT id, ${planContent('activity_idea')} FROM activity_idea;`
	},
	{
		table: 'gift_stock_item',
		triggers: {
			gift_stock_fts_ai: `AFTER INSERT ON gift_stock_item BEGIN
			INSERT INTO gift_stock_fts(stock_item_id, content) VALUES (new.id, ${stockContent('new')});
		END`,
			gift_stock_fts_ad: `AFTER DELETE ON gift_stock_item BEGIN
			DELETE FROM gift_stock_fts WHERE stock_item_id = old.id;
		END`,
			gift_stock_fts_au: `AFTER UPDATE OF title, note, description ON gift_stock_item BEGIN
			DELETE FROM gift_stock_fts WHERE stock_item_id = old.id;
			INSERT INTO gift_stock_fts(stock_item_id, content) VALUES (new.id, ${stockContent('new')});
		END`
		},
		content: stockContent('gift_stock_item'),
		backfill: `INSERT INTO gift_stock_fts(stock_item_id, content) SELECT id, ${stockContent('gift_stock_item')} FROM gift_stock_item;`
	}
];

/** Outside Drizzle's schema management, hence the raw DDL. */
const TABLES = `
		CREATE VIRTUAL TABLE IF NOT EXISTS contact_fts USING fts5(
			contact_id UNINDEXED, content, tokenize='unicode61 remove_diacritics 2'
		);
		CREATE VIRTUAL TABLE IF NOT EXISTS note_fts USING fts5(
			note_id UNINDEXED, contact_id UNINDEXED, content, tokenize='unicode61 remove_diacritics 2'
		);
		CREATE VIRTUAL TABLE IF NOT EXISTS gift_fts USING fts5(
			gift_id UNINDEXED, content, tokenize='unicode61 remove_diacritics 2'
		);
		CREATE VIRTUAL TABLE IF NOT EXISTS journal_fts USING fts5(
			entry_id UNINDEXED, contact_id UNINDEXED, content, tokenize='unicode61 remove_diacritics 2'
		);
		CREATE VIRTUAL TABLE IF NOT EXISTS todo_fts USING fts5(
			todo_id UNINDEXED, content, tokenize='unicode61 remove_diacritics 2'
		);
		CREATE VIRTUAL TABLE IF NOT EXISTS plan_fts USING fts5(
			plan_id UNINDEXED, content, tokenize='unicode61 remove_diacritics 2'
		);
		CREATE VIRTUAL TABLE IF NOT EXISTS gift_stock_fts USING fts5(
			stock_item_id UNINDEXED, content, tokenize='unicode61 remove_diacritics 2'
		);`;

function presentParts(sqlite: Database): OptionalPart[] {
	const has = sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?");
	return OPTIONAL_PARTS.filter((part) => has.get(part.table) !== null);
}

const triggersFor = (parts: readonly OptionalPart[]): Record<string, string> =>
	Object.assign({}, TRIGGERS, ...parts.map((part) => part.triggers));

const definition = (parts: readonly OptionalPart[]): string =>
	TABLES +
	Object.entries(triggersFor(parts))
		.map(([name, body]) => `CREATE TRIGGER ${name} ${body};`)
		.join('') +
	contactContent('contact') +
	noteContent('note') +
	journalContent('journal_entry') +
	parts.map((part) => part.content).join('');

/** A content-addressed stamp of the definitions: triggers bake their SQL in at creation, so any edit above moves it and upgrades every database on its next start. */
function fingerprint(parts: readonly OptionalPart[]): string {
	return new Bun.CryptoHasher('sha256').update(definition(parts)).digest('hex');
}

/** Its own table, like the FTS tables outside Drizzle. */
const META_TABLE = 'search_index_meta';

function storedFingerprint(sqlite: Database): string | null {
	const row = sqlite.query(`SELECT fingerprint AS f FROM ${META_TABLE} LIMIT 1`).get() as {
		f: string;
	} | null;
	return row?.f ?? null;
}

function recreateTriggers(sqlite: Database, parts: readonly OptionalPart[]): void {
	sqlite.exec(
		Object.entries(triggersFor(parts))
			.map(([name, body]) => `DROP TRIGGER IF EXISTS ${name};CREATE TRIGGER ${name} ${body};`)
			.join('\n')
	);
}

function rebuild(sqlite: Database, parts: readonly OptionalPart[]): void {
	sqlite.exec(`
		DELETE FROM contact_fts;
		INSERT INTO contact_fts(contact_id, content) SELECT id, ${contactContent('contact')} FROM contact;
		DELETE FROM note_fts;
		INSERT INTO note_fts(note_id, contact_id, content) SELECT id, contact_id, ${noteContent('note')} FROM note;
		DELETE FROM journal_fts;
		INSERT INTO journal_fts(entry_id, contact_id, content) SELECT id, contact_id, ${journalContent('journal_entry')} FROM journal_entry;
		DELETE FROM gift_fts;
		DELETE FROM todo_fts;
		DELETE FROM plan_fts;
		DELETE FROM gift_stock_fts;`);
	for (const part of parts) sqlite.exec(part.backfill);
}

/** Creates the search index or rebuilds it when the definitions changed; a restart on an unchanged definition touches nothing. */
export function ensureSearchIndex(sqlite: Database): void {
	sqlite.exec(TABLES);
	sqlite.exec(`CREATE TABLE IF NOT EXISTS ${META_TABLE} (fingerprint TEXT NOT NULL);`);

	const parts = presentParts(sqlite);
	const current = fingerprint(parts);
	if (storedFingerprint(sqlite) === current) return;

	recreateTriggers(sqlite, parts);
	rebuild(sqlite, parts);
	sqlite.exec(`DELETE FROM ${META_TABLE};`);
	sqlite.query(`INSERT INTO ${META_TABLE}(fingerprint) VALUES (?)`).run(current);
}
