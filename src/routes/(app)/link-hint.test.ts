import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { relationshipPair } from '#lib/relationships/endpoints.js';
import { mentionToken } from '#lib/mentions/mentions.js';
import { COMMAND_SCHEMA_VERSION } from '#lib/commands/commands.js';
import { cid as id } from '#lib/server/db/demo-story.js';
import * as schema from '#lib/server/db/schema/index.js';
import { createServices, type AppServices } from '#lib/server/services/app-services.js';
import { demoServicesWiring } from '#lib/server/testing/demo-services.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { POST } from '../api/commands/+server';
import { actions, load } from './+page.server';

// "Link these two?" over the demo household (docs/dev/02 §2.22.1): both ways of saving a moment and the address they lead to ask only about people not linked yet.

const KEPT_ID = '01HZZZZZZZZZZZZZZZZZZZZZZA';
const POSTED_ID = '01HZZZZZZZZZZZZZZZZZZZZZZB';

let wiring: ReturnType<typeof demoServicesWiring>;
let services: AppServices;
let user: typeof MEMBER;

beforeEach(() => {
	wiring = demoServicesWiring();
	services = createServices(wiring);
	const { householdId, createdBy } = wiring.db
		.select()
		.from(schema.contact)
		.where(eq(schema.contact.id, id('lena')))
		.get()!;
	user = { ...MEMBER, id: createdBy, householdId };
});

const moment = (keys: string[]) => ({
	body: `Baked with ${keys.map((key) => mentionToken(id(key))).join(' ')}`,
	entryDate: '2026-12-01',
	visibility: 'shared'
});

/** Where the form's save leads. */
async function byForm(...keys: string[]) {
	const form = formOf({ commandId: POSTED_ID, ...moment(keys) });
	const answer = await answerOf(actions.capture!(routeEvent({ services, user, form })));
	if (answer.kind !== 'redirect') throw new Error(`not saved: ${JSON.stringify(answer)}`);
	return answer.location;
}

/** The pair a kept entry's answer offers. */
async function byCommand(...keys: string[]) {
	const command = {
		id: KEPT_ID,
		type: 'moment.capture',
		payload: { ...moment(keys), newPeople: [] },
		issuedAt: 0
	};
	const response = await POST(
		routeEvent({
			services,
			user,
			url: '/api/commands',
			body: JSON.stringify({ schemaVersion: COMMAND_SCHEMA_VERSION, commands: [command] }),
			headers: { 'content-type': 'application/json' }
		})
	);
	const { answers } = await response.json();
	expect(answers).toMatchObject([{ id: KEPT_ID, status: 'applied' }]);
	return answers[0].result.linkSuggestion;
}

/** The hint Home shows at an address. */
async function hintAt(url: string) {
	const answer = await answerOf(load(routeEvent({ services, user, url })));
	if (answer.kind !== 'data') throw new Error(`no page: ${JSON.stringify(answer)}`);
	return (answer.data as { linkSuggestion: unknown }).linkSuggestion;
}

describe('the link hint after saving a moment', () => {
	it.each([
		['friends', 'lena', 'mia'],
		['a child and a parent, stored the other way round', 'lena', 'markus'],
		['an uncle Stella works out itself', 'lena', 'daniel']
	])('does not ask about %s', async (_what, a, b) => {
		expect(await byCommand(a, b)).toBeNull();
		expect(await byForm(a, b)).toBe('/');
	});

	it('asks about the first person mentioned who is not linked with the anchor', async () => {
		expect(await byCommand('lena', 'mia', 'jan')).toEqual([id('lena'), id('jan')]);
		expect(await byForm('lena', 'mia', 'jan')).toBe(`/?link=${id('lena')},${id('jan')}`);
	});

	it('still asks about siblings only through a parent the writer may not see', async () => {
		const { contact, relationship } = schema;
		const other = wiring.db
			.select()
			.from(schema.user)
			.all()
			.find((one) => one.id !== user.id)!;
		wiring.db
			.update(contact)
			.set({ visibility: 'private', createdBy: other.id })
			.where(eq(contact.id, id('beat')))
			.run();
		const link = wiring.db
			.select()
			.from(relationship)
			.where(eq(relationship.id, 'demo-rel-beat-jan-parent_child'))
			.get()!;
		wiring.db
			.insert(relationship)
			.values({ ...link, id: 'rel-beat-nicole', toContactId: id('nicole') })
			.run();

		expect(await byCommand('jan', 'nicole')).toEqual([id('jan'), id('nicole')]);
		expect(await hintAt(`/?link=${id('jan')},${id('nicole')}`)).not.toBeNull();

		// The same parent in sight: now they are siblings, and the hint is gone.
		wiring.db
			.update(contact)
			.set({ visibility: 'shared' })
			.where(eq(contact.id, id('beat')))
			.run();
		expect(await hintAt(`/?link=${id('jan')},${id('nicole')}`)).toBeNull();
	});
});

describe('Home at the hint’s address', () => {
	it('asks until the two are linked, then no more on a reload', async () => {
		const address = `/?link=${id('lena')},${id('jan')}`;
		expect(await hintAt(address)).toEqual({
			a: { id: id('lena'), name: 'Lena Brunner' },
			b: { id: id('jan'), name: expect.stringMatching(/^Jan /) }
		});
		const friends = wiring.db
			.select()
			.from(schema.relationship)
			.where(eq(schema.relationship.id, 'demo-rel-lena-mia-friend'))
			.get()!;
		wiring.db
			.insert(schema.relationship)
			.values({ ...friends, id: 'rel-lena-jan', ...relationshipPair(id('lena'), id('jan'), true) })
			.run();
		expect(await hintAt(address)).toBeNull();
	});
});
