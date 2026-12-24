import { describe, expect, it } from 'bun:test';
import { NO_GIVER, type OpenIdea } from '#lib/server/domain/gifts/gifts.js';
import { openIdeaView } from './idea-view';

const idea: OpenIdea & { whenState: null } = {
	id: 'g-1',
	...NO_GIVER,
	storedAt: null,
	value: null,
	stockItemId: null,
	contactId: 'c-1',
	contactName: 'Hilde Brunner',
	avatarPhotoId: 'p-1',
	createdBy: 'u-2',
	visibility: 'shared',
	state: 'idea',
	title: 'Teapot',
	note: 'The black one',
	url: 'https://shop.example',
	givenOn: null,
	occasion: null,
	when: null,
	whenCheckedOn: null,
	groupId: null,
	hiddenFromRecipient: false,
	whenState: null,
	createdAt: 1,
	updatedAt: 1
};
const names = (id: string) => (id === 'u-2' ? 'Sandra Brunner' : null);
const none = new Set<string>();

describe('openIdeaView', () => {
	it('names who noted it by first name', () => {
		expect(openIdeaView(idea, 'u-1', names, [], none)).toEqual({
			id: 'g-1',
			contactId: 'c-1',
			contactName: 'Hilde Brunner',
			avatarPhotoId: 'p-1',
			title: 'Teapot',
			value: null,
			note: 'The black one',
			url: 'https://shop.example',
			visibility: 'shared',
			when: null,
			whenState: null,
			hiddenFromRecipient: false,
			giver: { kind: 'none' },
			mine: false,
			notedBy: 'Sandra',
			group: null,
			ours: true
		});
	});

	it('carries who gives it, nameless when the viewer may not see them', () => {
		expect(openIdeaView({ ...idea, giverIsHousehold: true }, 'u-1', names, [], none).giver).toEqual(
			{
				kind: 'household'
			}
		);
		expect(
			openIdeaView({ ...idea, giverContactId: 'c-9', giverName: null }, 'u-1', names, [], none)
				.giver
		).toEqual({ kind: 'unseen' });
	});

	it('names everyone else a group’s idea is for, linked to its panel (§2.25.11)', () => {
		const grouped = { ...idea, groupId: 'gg' };
		const group = {
			id: 'gg',
			members: [
				{ contactId: 'c-1', name: 'Hilde Brunner' },
				{ contactId: 'c-2', name: 'Ben Brunner' }
			]
		};
		expect(openIdeaView(grouped, 'u-1', names, [group], none).group).toEqual({
			names: ['Ben Brunner'],
			href: '/contacts/c-1?group=gg#section-gifts'
		});
		expect(openIdeaView(grouped, 'u-1', names, [], none).group).toBeNull();
	});

	it('says nothing more of the viewer’s own idea than that it is theirs', () => {
		expect(openIdeaView(idea, 'u-2', names, [], none)).toMatchObject({ mine: true, notedBy: null });
	});

	it('names nobody once the member who noted it has left', () => {
		expect(
			openIdeaView({ ...idea, createdBy: 'u-gone' }, 'u-1', names, [], none).notedBy
		).toBeNull();
	});

	it('is ours when nobody is named or the giver is the household’s own, not when someone else gives (D17)', () => {
		const ours = new Set(['c-7']);
		const read = (fields: object) =>
			openIdeaView({ ...idea, ...fields }, 'u-1', names, [], ours).ours;
		expect(read({})).toBe(true);
		expect(read({ giverContactId: 'c-7', giverName: 'Ann' })).toBe(true);
		expect(read({ giverContactId: 'c-8', giverName: 'Aunt Mia' })).toBe(false);
		expect(read({ giverContactId: 'c-9', giverName: null })).toBe(false);
		expect(read({ giverLeftName: 'Uncle Otto' })).toBe(false);
	});
});
