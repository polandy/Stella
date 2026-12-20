import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Query-only FTS5 definitions (docs/dev/03 §3.5), not in the Drizzle-managed schema: `ensureSearchIndex` creates the tables at startup.

export const contactFts = sqliteTable('contact_fts', {
	contactId: text('contact_id'),
	content: text('content')
});

export const noteFts = sqliteTable('note_fts', {
	noteId: text('note_id'),
	contactId: text('contact_id'),
	content: text('content')
});

export const giftFts = sqliteTable('gift_fts', {
	giftId: text('gift_id'),
	content: text('content')
});

export const journalFts = sqliteTable('journal_fts', {
	entryId: text('entry_id'),
	contactId: text('contact_id'),
	content: text('content')
});

export const todoFts = sqliteTable('todo_fts', {
	todoId: text('todo_id'),
	content: text('content')
});

export const planFts = sqliteTable('plan_fts', {
	planId: text('plan_id'),
	content: text('content')
});

export const giftStockFts = sqliteTable('gift_stock_fts', {
	stockItemId: text('stock_item_id'),
	content: text('content')
});
