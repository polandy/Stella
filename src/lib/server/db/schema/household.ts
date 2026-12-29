import { index, integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import type { Locale } from '../../../i18n/locales';
import type { Role } from '../../domain/household/role';
import { now } from './columns';

export const household = sqliteTable('household', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	// Null while the household keeps the default form (docs/dev/02 §2.28.17).
	descriptionForm: text('description_form'),
	createdAt: integer('created_at').notNull().default(now),
	updatedAt: integer('updated_at').notNull().default(now)
});

export const user = sqliteTable('user', {
	id: text('id').primaryKey(),
	householdId: text('household_id')
		.notNull()
		.references(() => household.id, { onDelete: 'cascade' }),
	email: text('email').notNull().unique(),
	name: text('name').notNull(),
	passwordHash: text('password_hash'), // null for SSO-only users
	role: text('role').$type<Role>().notNull().default('member'),
	// `system` names a change from the linked Nextcloud book (docs/dev/02 §2.16.3): no password or session, never listed, an `.invalid` email no sign-in reaches.
	kind: text('kind').$type<'member' | 'system'>().notNull().default('member'),
	roleLocked: integer('role_locked').notNull().default(0),
	avatarPhotoId: text('avatar_photo_id'),
	// The contact this member *is*, or null while unsaid (docs/dev/02 §2.1.3); no foreign key, as ALTER TABLE cannot add one with ON DELETE: deleting the contact clears it, a merge repoints it.
	selfContactId: text('self_contact_id'),
	// Null until the member picks one: an unchosen language must not outrank the browser's.
	localePref: text('locale_pref').$type<Locale>(),
	themePref: text('theme_pref').$type<'system' | 'light' | 'dark'>().notNull().default('system'),
	accentPref: text('accent_pref').notNull().default('mauve'),
	// *Blur my private entries* (docs/dev/02 §2.10.1): 1 until the member turns it off.
	blurPrivate: integer('blur_private').notNull().default(1),
	// The version whose news this member last closed (docs/dev/09 §9.4); null until Home has first been opened.
	whatsNewSeen: text('whats_new_seen'),
	totpSecret: text('totp_secret'),
	// When an admin removed this member, or null while they belong (docs/dev/02 §2.1); the row stays so authors stay, and it signs nobody in.
	removedAt: integer('removed_at'),
	createdAt: integer('created_at').notNull().default(now),
	updatedAt: integer('updated_at').notNull().default(now)
});

export const session = sqliteTable(
	'session',
	{
		id: text('id').primaryKey(), // hashed session token id
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		expiresAt: integer('expires_at').notNull(),
		userAgent: text('user_agent'),
		ip: text('ip'),
		// ID token of the OIDC sign-in behind this session; the `id_token_hint` for single logout.
		oidcIdToken: text('oidc_id_token'),
		createdAt: integer('created_at').notNull().default(now)
	},
	(t) => [index('session_user_idx').on(t.userId)]
);

// A member's API token (docs/dev/02 §2.16.1), stored as the secret's SHA-256 with a name, last day and last use; scope `api` or `calendar` (§2.13.4), which lasts until revoked.
export const apiToken = sqliteTable(
	'api_token',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		tokenHash: text('token_hash').notNull().unique(),
		scope: text('scope', { enum: ['api', 'calendar'] })
			.notNull()
			.default('api'),
		// What an `api` token may do (§2.16.1): `read` only reads; `full`, what every older token is, also writes.
		access: text('access', { enum: ['read', 'full'] })
			.notNull()
			.default('full'),
		createdAt: integer('created_at').notNull().default(now),
		expiresAt: integer('expires_at'),
		lastUsedAt: integer('last_used_at')
	},
	(t) => [index('api_token_user_idx').on(t.userId)]
);

export const identity = sqliteTable(
	'identity',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		provider: text('provider').notNull(),
		issuer: text('issuer').notNull(),
		subject: text('subject').notNull(),
		emailAtLink: text('email_at_link'),
		lastLoginAt: integer('last_login_at'),
		createdAt: integer('created_at').notNull().default(now)
	},
	(t) => [unique('identity_iss_sub').on(t.issuer, t.subject)]
);

export const invitation = sqliteTable('invitation', {
	id: text('id').primaryKey(),
	householdId: text('household_id')
		.notNull()
		.references(() => household.id, { onDelete: 'cascade' }),
	email: text('email'),
	role: text('role').$type<Role>().notNull().default('member'),
	tokenHash: text('token_hash').notNull(),
	createdBy: text('created_by')
		.notNull()
		.references(() => user.id),
	expiresAt: integer('expires_at').notNull(),
	acceptedAt: integer('accepted_at'),
	createdAt: integer('created_at').notNull().default(now)
});

export type User = typeof user.$inferSelect;
export type Session = typeof session.$inferSelect;
