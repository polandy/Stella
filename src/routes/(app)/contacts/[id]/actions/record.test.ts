import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { createTranslator } from '#lib/i18n/translate.js';
import * as schema from '#lib/server/db/schema/index.js';
import { createServices } from '#lib/server/services/app-services.js';
import { demoServicesWiring } from '#lib/server/testing/demo-services.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { seedMemberSurprise } from '#lib/server/testing/member-surprise.js';
import { recordActions } from './record';

// The page's four presses are the commands of the same name (docs/dev/02 §2.2); what the member reads stays as it was.

const t = createTranslator('en');
const ADMIN = {
	...MEMBER,
	id: 'demo-user-admin',
	householdId: 'demo-household',
	role: 'admin' as const
};
const PLAIN = { ...ADMIN, role: 'member' as const };
const { contact, tag, contactTag } = schema;

let world: ReturnType<typeof demoServicesWiring>;
let services: ReturnType<typeof createServices>;
beforeEach(() => {
	world = demoServicesWiring();
	services = createServices(world);
	const person = { householdId: ADMIN.householdId, createdBy: ADMIN.id };
	world.db
		.insert(contact)
		.values([
			{ id: 'lea', ...person, displayName: 'Lea' },
			{ id: 'ben', ...person, displayName: 'Ben' },
			{ id: 'secret', ...person, displayName: 'Secret', visibility: 'private' }
		])
		.run();
});

const personNow = (id: string) =>
	world.db.select().from(contact).where(eq(contact.id, id)).get() ?? null;

type Action = 'archive' | 'restore' | 'delete' | 'merge';
const press = (
	action: Action,
	id: string,
	fields: Record<string, string> = {},
	user: typeof MEMBER = ADMIN
) =>
	answerOf(
		recordActions[action](
			routeEvent({
				services,
				user: user,
				params: { id },
				form: formOf(fields)
			}) as never
		)
	);
const back = (location: string) => ({ kind: 'redirect', status: 303, location }) as const;
const notFound = {
	kind: 'error',
	status: 404,
	message: t('errors.contact.notFound')
} as const;

describe('archive and restore', () => {
	it('put a person away and back, for a plain member too', async () => {
		expect(await press('archive', 'lea', {}, PLAIN)).toEqual(back('/contacts/lea'));
		expect(personNow('lea')?.archivedAt).not.toBeNull();
		expect(await press('restore', 'lea', {}, PLAIN)).toEqual(back('/contacts/lea'));
		expect(personNow('lea')?.archivedAt).toBeNull();
	});

	it('answer 404 for nobody', async () => {
		for (const action of ['archive', 'restore'] as const)
			expect(await press(action, 'nobody')).toMatchObject(notFound);
	});
});

describe('delete', () => {
	it('deletes the person with the tag only they carried', async () => {
		const both = { householdId: ADMIN.householdId };
		world.db
			.insert(tag)
			.values([
				{ id: 'only', ...both, name: 'only-lea' },
				{ id: 'shared', ...both, name: 'lea-and-ben' }
			])
			.run();
		world.db
			.insert(contactTag)
			.values([
				{ contactId: 'lea', tagId: 'only' },
				{ contactId: 'lea', tagId: 'shared' },
				{ contactId: 'ben', tagId: 'shared' }
			])
			.run();
		expect(await press('delete', 'lea')).toEqual(back('/contacts'));
		expect(personNow('lea')).toBeNull();
		const names = world.db
			.select()
			.from(tag)
			.all()
			.map((one) => one.name);
		expect([names.includes('only-lea'), names.includes('lea-and-ben')]).toEqual([false, true]);
	});

	it('is refused for a plain member, and 404 for nobody', async () => {
		expect(await press('delete', 'lea', {}, PLAIN)).toMatchObject({
			kind: 'error',
			status: 403,
			message: t('errors.admin.only')
		});
		expect(personNow('lea')).not.toBeNull();
		expect(await press('delete', 'nobody')).toMatchObject(notFound);
	});

	it('answers the reason while it would give a surprise away, then goes through', async () => {
		seedMemberSurprise(world.db, { householdId: ADMIN.householdId, createdBy: ADMIN.id }, [
			'lea',
			'ben'
		]);
		expect(await press('delete', 'lea')).toEqual({
			kind: 'fail',
			status: 400,
			data: { deleteError: t('errors.contact.surpriseStays') }
		});
		expect(personNow('lea')).not.toBeNull();
		world.db.delete(schema.gift).where(eq(schema.gift.id, 'gift-ben')).run();
		expect(await press('delete', 'lea')).toEqual(back('/contacts'));
	});
});

describe('merge', () => {
	it('folds the other one into the person of the page', async () => {
		expect(await press('merge', 'lea', { mergedId: 'ben' })).toEqual(back('/contacts/lea'));
		expect([personNow('lea')?.displayName, personNow('ben')]).toEqual(['Lea', null]);
	});

	it('asks before a private person’s records become shared, then does it', async () => {
		expect(await press('merge', 'lea', { mergedId: 'secret' })).toEqual({
			kind: 'fail',
			status: 400,
			data: {
				mergeError: t('errors.merge.revealsPrivate', { keep: 'Lea', mergedAway: 'Secret' }),
				mergedId: 'secret',
				mergeNeedsConfirm: true
			}
		});
		expect(personNow('secret')).not.toBeNull();
		expect(await press('merge', 'lea', { mergedId: 'secret', confirmReveal: 'on' })).toEqual(
			back('/contacts/lea')
		);
		expect(personNow('secret')).toBeNull();
	});

	it('refuses to hide a shared person in a private one, and says when it failed', async () => {
		const refused = (mergeError: string, mergedId: string) => ({
			kind: 'fail' as const,
			status: 400,
			data: { mergeError, mergedId, mergeNeedsConfirm: false }
		});
		expect(await press('merge', 'secret', { mergedId: 'lea' })).toEqual(
			refused(t('errors.merge.wouldHide', { keep: 'Secret', mergedAway: 'Lea' }), 'lea')
		);
		expect(await press('merge', 'lea', { mergedId: 'nobody' })).toEqual(
			refused(t('errors.merge.failed'), 'nobody')
		);
		expect(personNow('lea')).not.toBeNull();
	});

	it('needs somebody chosen and an admin', async () => {
		expect(await press('merge', 'lea')).toEqual({
			kind: 'fail',
			status: 400,
			data: { mergeError: t('errors.merge.choose') }
		});
		expect(await press('merge', 'lea', { mergedId: 'ben' }, PLAIN)).toMatchObject({
			kind: 'error',
			status: 403
		});
		expect(personNow('ben')).not.toBeNull();
	});
});
