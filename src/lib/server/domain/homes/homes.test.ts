import { describe, expect, it } from 'bun:test';
import type { Viewer } from '../../access/visibility';
import type { Contact } from '../contacts/contacts';
import { ContactGoneError } from '../contacts/require-visible';
import { fixedClock, sequentialIds } from '../testing';
import { homeRepositoryWith, type HomeWorld } from '../testing/homes';
import { undoHomeLine, watchHomeLine } from './home-undo';
import {
	changeHomeLine,
	EmptyAddressLineError,
	HomeGoneError,
	leaveHome,
	shareAddress,
	type HomeDeps
} from './homes';

const viewer: Viewer = { id: 'u-1', householdId: 'h-1' };
const NOW = 1_000;

function depsOver(world: Partial<HomeWorld>, seen: string[] = ['tim', 'anna', 'peter', 'ruth']) {
	const homes = homeRepositoryWith({ homes: [], members: [], fields: [], ...world }, new Set(seen));
	const deps: HomeDeps = {
		homes,
		contacts: {
			findByIdVisibleTo: async (_v, id) => (seen.includes(id) ? ({ id } as Contact) : null)
		},
		ids: sequentialIds('home-new', 'field-new', 'field-new-2'),
		clock: fixedClock(NOW)
	};
	return { deps, world: homes.world };
}

const address = (id: string, contactId: string, value: string, label: string | null = null) => ({
	id,
	contactId,
	kind: 'address' as const,
	label,
	value,
	meta: null
});

const aHome = (id: string, value: string, label: string | null = null) => ({
	id,
	householdId: 'h-1',
	label,
	value,
	meta: null,
	createdBy: 'u-1',
	createdAt: 0,
	updatedAt: 0
});

const livesIn = (homeId: string, ...contactIds: string[]) =>
	contactIds.map((contactId) => ({ homeId, contactId }));

const membersOf = (world: HomeWorld, homeId: string) =>
	world.members
		.filter((m) => m.homeId === homeId)
		.map((m) => m.contactId)
		.sort();

describe('shareAddress', () => {
	it('turns an own address into a home the picked people move into', async () => {
		const { deps, world } = depsOver({
			fields: [address('f-tim', 'tim', 'Lindenweg 4\n8800 Thalwil', 'Home')]
		});

		const outcome = await shareAddress(deps, viewer, {
			contactId: 'tim',
			address: { field: 'f-tim' },
			withIds: ['anna', 'peter'],
			replace: null
		});

		expect(outcome).toEqual({ status: 'shared', homeId: 'home-new', joined: 2 });
		expect(world.homes).toEqual([
			{ ...aHome('home-new', 'Lindenweg 4\n8800 Thalwil', 'Home'), createdAt: NOW, updatedAt: NOW }
		]);
		expect(membersOf(world, 'home-new')).toEqual(['anna', 'peter', 'tim']);
		expect(world.fields).toEqual([]);
	});

	it('lets a same line someone already has give way without asking', async () => {
		const { deps, world } = depsOver({
			fields: [
				address('f-tim', 'tim', 'Lindenweg 4, 8800 Thalwil'),
				address('f-anna', 'anna', 'lindenweg 4\n8800 thalwil'),
				address('f-anna-work', 'anna', 'Lindenweg 4, 8800 Thalwil', 'Work')
			]
		});

		const outcome = await shareAddress(deps, viewer, {
			contactId: 'tim',
			address: { field: 'f-tim' },
			withIds: ['anna'],
			replace: null
		});

		expect(outcome.status).toBe('shared');
		expect(world.fields).toEqual([]);
	});

	it('asks about a different address before anything is written', async () => {
		const { deps, world } = depsOver({
			homes: [aHome('home-ruth', 'Seestrasse 1')],
			members: livesIn('home-ruth', 'ruth'),
			fields: [address('f-tim', 'tim', 'Lindenweg 4'), address('f-ruth', 'ruth', 'Dorfstrasse 12')]
		});

		const outcome = await shareAddress(deps, viewer, {
			contactId: 'tim',
			address: { field: 'f-tim' },
			withIds: ['ruth'],
			replace: null
		});

		expect(outcome).toEqual({
			status: 'decide',
			addresses: [
				{ contactId: 'ruth', id: 'f-ruth', value: 'Dorfstrasse 12' },
				{ contactId: 'ruth', id: 'home-ruth', value: 'Seestrasse 1' }
			]
		});
		expect(world.fields).toHaveLength(2);
		expect(world.homes.map((h) => h.id)).toEqual(['home-ruth']);
	});

	it('then replaces what was ticked and keeps the rest as theirs', async () => {
		const { deps, world } = depsOver({
			homes: [aHome('home-ruth', 'Seestrasse 1')],
			members: livesIn('home-ruth', 'ruth'),
			fields: [address('f-tim', 'tim', 'Lindenweg 4'), address('f-ruth', 'ruth', 'Dorfstrasse 12')]
		});

		await shareAddress(deps, viewer, {
			contactId: 'tim',
			address: { field: 'f-tim' },
			withIds: ['ruth'],
			replace: ['home-ruth']
		});

		expect(world.fields.map((f) => f.id)).toEqual(['f-ruth']);
		// Ruth was the last one in her old home, so it went with her.
		expect(world.homes.map((h) => h.id)).toEqual(['home-new']);
		expect(membersOf(world, 'home-new')).toEqual(['ruth', 'tim']);
	});

	it('adds people to a home the person already lives in', async () => {
		const { deps, world } = depsOver({
			homes: [aHome('home-1', 'Lindenweg 4')],
			members: livesIn('home-1', 'tim', 'anna')
		});

		const outcome = await shareAddress(deps, viewer, {
			contactId: 'tim',
			address: { home: 'home-1' },
			withIds: ['anna', 'peter', 'tim'],
			replace: null
		});

		expect(outcome).toEqual({ status: 'shared', homeId: 'home-1', joined: 1 });
		expect(membersOf(world, 'home-1')).toEqual(['anna', 'peter', 'tim']);
	});

	it('refuses someone the viewer may not see', async () => {
		const { deps } = depsOver({ fields: [address('f-tim', 'tim', 'Lindenweg 4')] });

		expect(
			shareAddress(deps, viewer, {
				contactId: 'tim',
				address: { field: 'f-tim' },
				withIds: ['lena'],
				replace: null
			})
		).rejects.toBeInstanceOf(ContactGoneError);
	});

	it('refuses an address that is no longer theirs', async () => {
		const { deps } = depsOver({ fields: [address('f-anna', 'anna', 'Lindenweg 4')] });

		expect(
			shareAddress(deps, viewer, {
				contactId: 'tim',
				address: { field: 'f-anna' },
				withIds: ['peter'],
				replace: null
			})
		).rejects.toBeInstanceOf(HomeGoneError);
	});
});

describe('changeHomeLine', () => {
	const world = () => ({
		homes: [aHome('home-1', 'Lindenweg 4', 'Home')],
		members: livesIn('home-1', 'tim', 'anna', 'peter')
	});

	it('rewrites the line for everyone who lives there', async () => {
		const { deps, world: after } = depsOver(world());

		const outcome = await changeHomeLine(deps, viewer, {
			contactId: 'tim',
			homeId: 'home-1',
			label: 'Home',
			value: ' Seeweg 9 ',
			scope: 'everyone'
		});

		expect(outcome).toEqual({ changedFor: 3 });
		expect(after.homes[0]).toMatchObject({ value: 'Seeweg 9', label: 'Home' });
		expect(membersOf(after, 'home-1')).toEqual(['anna', 'peter', 'tim']);
	});

	it('moves only this person out, with the new line as their own', async () => {
		const { deps, world: after } = depsOver(world());

		const outcome = await changeHomeLine(deps, viewer, {
			contactId: 'tim',
			homeId: 'home-1',
			label: '',
			value: 'Bahnhofstrasse 3',
			scope: 'only'
		});

		expect(outcome).toEqual({ changedFor: 1 });
		expect(after.homes[0]).toMatchObject({ value: 'Lindenweg 4' });
		expect(membersOf(after, 'home-1')).toEqual(['anna', 'peter']);
		expect(after.fields).toEqual([
			{
				...address('home-new', 'tim', 'Bahnhofstrasse 3'),
				sortOrder: 0,
				createdAt: NOW,
				updatedAt: NOW
			}
		]);
	});

	it('rewrites the home itself when nobody else lives there, whatever was chosen', async () => {
		const { deps, world: after } = depsOver({
			homes: [aHome('home-1', 'Lindenweg 4')],
			members: livesIn('home-1', 'tim')
		});

		await changeHomeLine(deps, viewer, {
			contactId: 'tim',
			homeId: 'home-1',
			label: null,
			value: 'Seeweg 9',
			scope: 'only'
		});

		expect(after.homes[0]).toMatchObject({ value: 'Seeweg 9' });
		expect(after.fields).toEqual([]);
	});

	it('leaves a member the viewer may not see on the old line, as their own address', async () => {
		const { deps, world: after } = depsOver(
			{
				homes: [aHome('home-1', 'Lindenweg 4', 'Home')],
				members: livesIn('home-1', 'tim', 'anna', 'lena')
			},
			['tim', 'anna']
		);

		const outcome = await changeHomeLine(deps, viewer, {
			contactId: 'tim',
			homeId: 'home-1',
			label: 'Home',
			value: 'Seeweg 9',
			scope: 'everyone'
		});

		expect(outcome).toEqual({ changedFor: 2 });
		expect(membersOf(after, 'home-1')).toEqual(['anna', 'tim']);
		expect(after.fields).toEqual([
			{
				...address('home-new', 'lena', 'Lindenweg 4', 'Home'),
				sortOrder: 0,
				createdAt: NOW,
				updatedAt: NOW
			}
		]);
	});

	it('keeps the label of the home when none is sent', async () => {
		const { deps, world: after } = depsOver(world());
		const change = { contactId: 'tim', homeId: 'home-1', value: 'Seeweg 9' };
		await changeHomeLine(deps, viewer, { ...change, scope: 'everyone' });
		await changeHomeLine(deps, viewer, { ...change, value: 'Rosenstrasse 4', scope: 'only' });
		expect(after.homes[0]).toMatchObject({ value: 'Seeweg 9', label: 'Home' });
		expect(after.fields).toMatchObject([{ value: 'Rosenstrasse 4', label: 'Home' }]);
	});

	it('refuses a home the person does not live in', async () => {
		const { deps } = depsOver(world());

		expect(
			changeHomeLine(deps, viewer, {
				contactId: 'ruth',
				homeId: 'home-1',
				label: null,
				value: 'Seeweg 9',
				scope: 'everyone'
			})
		).rejects.toBeInstanceOf(HomeGoneError);
	});

	it('refuses a blank line: taking the address off is removing it', async () => {
		const { deps } = depsOver(world());

		await expect(
			changeHomeLine(deps, viewer, {
				contactId: 'tim',
				homeId: 'home-1',
				label: null,
				value: '  ',
				scope: 'everyone'
			})
		).rejects.toBeInstanceOf(EmptyAddressLineError);
	});
});

describe('undoHomeLine', () => {
	const joined = { createdBy: 'u-9', createdAt: 7 };
	/** Lindenweg 4, where Lena lives too, whom the viewer does not see. */
	const world = (...ids: string[]) => ({
		homes: [aHome('home-1', 'Lindenweg 4', 'Home')],
		members: livesIn('home-1', ...ids).map((one) => ({ ...one, ...joined }))
	});
	const seen = ['tim', 'anna'];
	const byPerson = (one: { contactId: string }, other: { contactId: string }) =>
		one.contactId.localeCompare(other.contactId);

	async function changed(scope: 'everyone' | 'only', ...ids: string[]) {
		const { deps, world: after } = depsOver(world(...ids), seen);
		const home = { contactId: 'tim', homeId: 'home-1' };
		const finish = await watchHomeLine(deps, viewer, home);
		await changeHomeLine(deps, viewer, { ...home, value: 'Rosenstrasse 4', scope });
		const undo = await finish();
		return { after, undo, back: () => undoHomeLine(deps, viewer, undo) };
	}

	it.each([
		['only', 'the person moves back in'],
		['everyone', 'the line and an unseen member split off come back']
	] as const)('%s: %s, with the old memberships', async (scope) => {
		const { after, back } = await changed(scope, 'tim', 'anna', 'lena');
		expect(after.fields).toHaveLength(1);
		expect(await back()).toBe(true);
		expect(after.homes).toEqual([aHome('home-1', 'Lindenweg 4', 'Home')]);
		expect(after.fields).toEqual([]);
		expect(after.members.toSorted(byPerson)).toEqual(
			world('anna', 'lena', 'tim').members.toSorted(byPerson)
		);
	});

	it('only, with nobody else there: the line itself comes back', async () => {
		const { after, back } = await changed('only', 'tim');
		expect(after.homes[0]?.value).toBe('Rosenstrasse 4');
		expect(await back()).toBe(true);
		expect(after.homes[0]?.value).toBe('Lindenweg 4');
	});

	it('leaves everything when the home is gone since', async () => {
		const { after, back } = await changed('only', 'tim', 'anna');
		after.members = [];
		after.homes = [];
		expect(await back()).toBe(false);
		expect(after.fields).toMatchObject([{ contactId: 'tim', value: 'Rosenstrasse 4' }]);
	});

	it.each(['only', 'everyone'] as const)(
		'%s: leaves everything when the line of the home says something else since',
		async (scope) => {
			const { after, back } = await changed(scope, 'tim', 'anna');
			after.homes = [aHome('home-1', 'Seeweg 9', 'Home')];
			expect(await back()).toBe(false);
			expect(after.homes[0]?.value).toBe('Seeweg 9');
		}
	);

	it('leaves everything when the own address was changed since, or the person left the home', async () => {
		const only = await changed('only', 'tim', 'anna');
		only.after.fields = only.after.fields.map((field) => ({ ...field, value: 'Seeweg 9' }));
		expect(await only.back()).toBe(false);
		expect(membersOf(only.after, 'home-1')).toEqual(['anna']);
		const everyone = await changed('everyone', 'tim', 'anna');
		everyone.after.members = livesIn('home-1', 'anna');
		expect(await everyone.back()).toBe(false);
		expect(everyone.after.homes[0]?.value).toBe('Rosenstrasse 4');
	});

	it('leaves an unseen member who changed their address since where they are, and says nothing of it', async () => {
		const { after, back } = await changed('everyone', 'tim', 'lena');
		after.fields = after.fields.map((field) => ({ ...field, value: 'Seeweg 9' }));
		expect(await back()).toBe(true);
		expect(membersOf(after, 'home-1')).toEqual(['tim']);
		expect(after.fields).toMatchObject([{ contactId: 'lena', value: 'Seeweg 9' }]);
	});

	it('writes nothing for a person out of sight since', async () => {
		const { undo } = await changed('only', 'tim', 'anna');
		const { deps } = depsOver(world('anna'), ['anna']);
		expect(await undoHomeLine(deps, viewer, undo)).toBe(false);
	});
});

describe('leaveHome', () => {
	it('moves one person out and leaves everyone else in', async () => {
		const { deps, world } = depsOver({
			homes: [aHome('home-1', 'Lindenweg 4')],
			members: livesIn('home-1', 'tim', 'anna')
		});

		await leaveHome(deps, viewer, { contactId: 'anna', homeId: 'home-1' });

		expect(membersOf(world, 'home-1')).toEqual(['tim']);
	});

	it('takes the home with its last member, and a second leave changes nothing', async () => {
		const { deps, world } = depsOver({
			homes: [aHome('home-1', 'Lindenweg 4')],
			members: livesIn('home-1', 'tim')
		});

		await leaveHome(deps, viewer, { contactId: 'tim', homeId: 'home-1' });
		await leaveHome(deps, viewer, { contactId: 'tim', homeId: 'home-1' });

		expect(world.homes).toEqual([]);
	});

	it('refuses someone the viewer may not see', async () => {
		const { deps } = depsOver({});

		expect(leaveHome(deps, viewer, { contactId: 'lena', homeId: 'home-1' })).rejects.toBeInstanceOf(
			ContactGoneError
		);
	});
});
