import { describe, expect, it } from 'bun:test';
import type { ApiContactField, ApiExistingPerson } from './document';
import type { KnownField, KnownHome } from './plan';
import { context, doc, idOf, ME, NOW, person, planned, refused, SOURCE } from './plan.fixture';

const address = (value: string): ApiContactField => ({ kind: 'address', value, label: null });
const phone = (value: string): ApiContactField => ({ kind: 'phone', value, label: null });

const homeIdOf = (ref: string) => `api~${SOURCE}~h~${ref}`;
const resident = (homeId: string, contactId: string) => ({
	homeId,
	contactId,
	createdBy: ME,
	createdAt: NOW
});

const ANNA = { id: 'c-anna', displayName: 'Anna Brunner', birthDate: null };
const TIM = { id: 'c-tim', displayName: 'Tim Brunner', birthDate: null };

const existing = (
	ref: string,
	id: string,
	over: Partial<ApiExistingPerson> = {}
): ApiExistingPerson => ({ ref, existingId: id, fields: [], ...over });

const field = (over: Partial<KnownField> & Pick<KnownField, 'id'>): KnownField => ({
	kind: 'address',
	value: 'Lindenweg 4, 3000 Bern',
	label: null,
	meta: null,
	sortOrder: 0,
	...over
});

const LINDENWEG: KnownHome = { id: 'h-lindenweg', label: 'Home', value: 'Lindenweg 4, 3000 Bern' };

/** Anna (and Tim) visible, with what they hold. */
const household = (
	held: {
		fieldsOf?: [string, KnownField[]][];
		homesOf?: [string, KnownHome[]][];
		derivedHomes?: [string, string][];
	} = {}
) =>
	context({
		people: new Map([
			[ANNA.id, ANNA],
			[TIM.id, TIM]
		]),
		fieldsOf: new Map(held.fieldsOf ?? []),
		homesOf: new Map(held.homesOf ?? []),
		derivedHomes: new Map(held.derivedHomes ?? [])
	});

describe('moving in with someone the document names', () => {
	it('turns a new person’s one address into a home the others join, instead of a field', () => {
		const plan = planned(
			doc({
				people: [
					person('anna', { fields: [phone('+41 79'), address('Lindenweg 4, 3000 Bern')] }),
					person('tim', { home: { with: 'anna' } }),
					person('mia', { home: { with: 'anna' } })
				]
			})
		);
		expect(plan.homes).toEqual([
			{
				id: homeIdOf('anna'),
				householdId: 'household-1',
				label: null,
				value: 'Lindenweg 4, 3000 Bern',
				meta: null,
				createdBy: ME,
				createdAt: NOW,
				updatedAt: NOW
			}
		]);
		expect(plan.fields.map((f) => f.kind)).toEqual(['phone']);
		expect(plan.residents).toEqual([
			resident(homeIdOf('anna'), idOf('anna')),
			resident(homeIdOf('anna'), idOf('tim')),
			resident(homeIdOf('anna'), idOf('mia'))
		]);
	});

	it('may name someone listed later in the document', () => {
		const plan = planned(
			doc({
				people: [
					person('tim', { home: { with: 'anna' } }),
					person('anna', { fields: [address('Lindenweg 4')] })
				]
			})
		);
		expect(plan.residents.map((r) => r.contactId)).toEqual([idOf('anna'), idOf('tim')]);
	});

	it('joins the home an existing person already lives in', () => {
		const plan = planned(
			doc({ people: [existing('anna', ANNA.id), person('mia', { home: { with: 'anna' } })] }),
			household({ homesOf: [[ANNA.id, [LINDENWEG]]] })
		);
		expect(plan.homes).toEqual([]);
		expect(plan.residents).toEqual([resident(LINDENWEG.id, idOf('mia'))]);
	});

	it('leaves a holder who moved out of the home an earlier sending made, with their new address', () => {
		const plan = planned(
			doc({
				people: [existing('anna', ANNA.id), existing('tim', TIM.id, { home: { with: 'anna' } })]
			}),
			household({
				fieldsOf: [
					[ANNA.id, [field({ id: 'f-new', value: 'Seeweg 2, 3000 Bern' })]],
					[TIM.id, [field({ id: 'f-tim', value: 'lindenweg 4 3000 bern' })]]
				],
				derivedHomes: [[homeIdOf('anna'), 'Lindenweg 4, 3000 Bern']]
			})
		);
		expect(plan.homes).toEqual([]);
		// Tim is not in it, so he left: neither moved back nor stripped of his own line.
		expect(plan.droppedFields).toEqual([]);
		expect(plan.residents).toEqual([]);
		expect(plan.report.alreadyThere.residents).toBe(1);
	});

	it('still moves someone new into the home an earlier sending made', () => {
		const plan = planned(
			doc({ people: [existing('anna', ANNA.id), person('mia', { home: { with: 'anna' } })] }),
			household({ derivedHomes: [[homeIdOf('anna'), 'Lindenweg 4']] })
		);
		expect(plan.residents).toEqual([resident(homeIdOf('anna'), idOf('mia'))]);
	});

	it('does not write the address a holder sent for the home an earlier sending made', () => {
		const plan = planned(
			doc({
				people: [
					existing('anna', ANNA.id, { fields: [address('Lindenweg 4, 3000 Bern')] }),
					existing('tim', TIM.id, { home: { with: 'anna' } })
				]
			}),
			household({
				fieldsOf: [[ANNA.id, [field({ id: 'f-new', value: 'Seeweg 2, 3000 Bern' })]]],
				derivedHomes: [[homeIdOf('anna'), 'Lindenweg 4, 3000 Bern']]
			})
		);
		expect(plan.fields).toEqual([]);
		expect(plan.droppedFields).toEqual([]);
		expect(plan.report.people.find((p) => p.ref === 'anna')?.fieldsAdded).toBe(0);
		expect(plan.report.alreadyThere.fields).toBe(1);
	});

	it('keeps housemates in the home an earlier sending made when the holder moved to another home', () => {
		const plan = planned(
			doc({
				people: [existing('anna', ANNA.id), existing('tim', TIM.id, { home: { with: 'anna' } })]
			}),
			household({
				homesOf: [
					[ANNA.id, [LINDENWEG]],
					[TIM.id, [{ id: homeIdOf('anna'), label: null, value: 'Seeweg 2, 3000 Bern' }]]
				],
				derivedHomes: [[homeIdOf('anna'), 'Seeweg 2, 3000 Bern']]
			})
		);
		expect(plan.homes).toEqual([]);
		expect(plan.residents).toEqual([]);
		expect(plan.droppedFields).toEqual([]);
		expect(plan.report.alreadyThere.residents).toBe(1);
	});

	it('makes a home of an existing person’s own address, which leaves their fields', () => {
		const plan = planned(
			doc({ people: [existing('anna', ANNA.id), person('mia', { home: { with: 'anna' } })] }),
			household({
				fieldsOf: [[ANNA.id, [field({ id: 'f-anna', label: 'Home', meta: '{"city":"Bern"}' })]]]
			})
		);
		expect(plan.homes).toEqual([
			expect.objectContaining({
				id: homeIdOf('anna'),
				label: 'Home',
				value: 'Lindenweg 4, 3000 Bern',
				meta: '{"city":"Bern"}'
			})
		]);
		expect(plan.droppedFields).toEqual([{ contactId: ANNA.id, fieldId: 'f-anna' }]);
		expect(plan.residents.map((r) => r.contactId)).toEqual([ANNA.id, idOf('mia')]);
	});

	it('makes a home of the address the document completes an existing person with', () => {
		const plan = planned(
			doc({
				people: [
					existing('anna', ANNA.id, { fields: [address('Lindenweg 4')] }),
					existing('tim', TIM.id, { home: { with: 'anna' } })
				]
			}),
			household()
		);
		expect(plan.fields).toEqual([]);
		expect(plan.homes.map((h) => h.value)).toEqual(['Lindenweg 4']);
		expect(plan.residents.map((r) => r.contactId)).toEqual([ANNA.id, TIM.id]);
	});

	it('lets the same line someone moving in has as their own give way, as on the person page', () => {
		const plan = planned(
			doc({
				people: [
					existing('anna', ANNA.id),
					existing('tim', TIM.id, { home: { with: 'anna' } }),
					person('mia', { home: { with: 'anna' }, fields: [address('lindenweg 4 3000 BERN')] })
				]
			}),
			household({
				homesOf: [[ANNA.id, [LINDENWEG]]],
				fieldsOf: [
					[
						TIM.id,
						[
							field({ id: 'f-tim-same', value: 'Lindenweg 4 · 3000 Bern' }),
							field({ id: 'f-tim-work', value: 'Bahnhofplatz 1, 3011 Bern', sortOrder: 1 })
						]
					]
				]
			})
		);
		// A different address stays theirs: the API cannot tell whether it is a second home.
		expect(plan.droppedFields).toEqual([{ contactId: TIM.id, fieldId: 'f-tim-same' }]);
		expect(plan.fields).toEqual([]);
		expect(plan.report.people.find((p) => p.ref === 'mia')?.fieldsAdded).toBe(0);
		expect(plan.report.alreadyThere.fields).toBe(1);
	});

	it('changes nothing when sent again', () => {
		const plan = planned(
			doc({
				people: [existing('anna', ANNA.id), existing('tim', TIM.id, { home: { with: 'anna' } })]
			}),
			household({
				homesOf: [
					[ANNA.id, [LINDENWEG]],
					[TIM.id, [LINDENWEG]]
				]
			})
		);
		expect(plan.homes).toEqual([]);
		expect(plan.residents).toEqual([]);
		expect(plan.report.alreadyThere.residents).toBe(1);
	});

	it('changes nothing for people the document created before', () => {
		// The second sending: Anna's address is a home by now, and Tim lives in it.
		const sentBefore = (ref: string) => ({ id: idOf(ref), displayName: ref, birthDate: null });
		const home = { id: homeIdOf('anna'), label: null, value: 'Lindenweg 4' };
		const plan = planned(
			doc({
				people: [
					person('anna', { fields: [address('Lindenweg 4')] }),
					person('tim', { home: { with: 'anna' } })
				]
			}),
			context({
				people: new Map([
					[idOf('anna'), sentBefore('anna')],
					[idOf('tim'), sentBefore('tim')]
				]),
				homesOf: new Map([
					[idOf('anna'), [home]],
					[idOf('tim'), [home]]
				])
			})
		);
		expect(plan.homes).toEqual([]);
		expect(plan.residents).toEqual([]);
		expect(plan.report.alreadyThere.residents).toBe(1);
	});
});

describe('a home the planner cannot settle', () => {
	it('refuses the home of an earlier sending that the member may not see, as a taken id', () => {
		const taken = context({
			people: new Map([
				[ANNA.id, ANNA],
				[TIM.id, TIM]
			]),
			homesOf: new Map([[ANNA.id, [LINDENWEG]]]),
			hiddenIds: new Set([homeIdOf('anna')])
		});
		expect(
			refused(
				doc({
					people: [existing('anna', ANNA.id), existing('tim', TIM.id, { home: { with: 'anna' } })]
				}),
				taken
			)
		).toEqual([{ code: 'idTaken', path: 'people[1].home.with', ref: 'anna' }]);
	});

	it('refuses a ref the document does not have', () => {
		expect(refused(doc({ people: [person('tim', { home: { with: 'anna' } })] }))).toEqual([
			{ code: 'unknownRef', path: 'people[0].home.with', ref: 'anna' }
		]);
	});

	it('refuses living with oneself', () => {
		expect(refused(doc({ people: [person('tim', { home: { with: 'tim' } })] }))).toEqual([
			{ code: 'homeSelf', path: 'people[0].home.with', ref: 'tim' }
		]);
	});

	it('refuses naming someone who lives with somebody else in turn: one holds the address', () => {
		const problems = refused(
			doc({
				people: [
					person('anna', { fields: [address('Lindenweg 4')] }),
					person('tim', { home: { with: 'anna' } }),
					person('mia', { home: { with: 'tim' } })
				]
			})
		);
		expect(problems).toEqual([{ code: 'homeChain', path: 'people[2].home.with', ref: 'tim' }]);
	});

	it('refuses someone with no address to share', () => {
		const problems = refused(
			doc({ people: [person('anna'), person('tim', { home: { with: 'anna' } })] })
		);
		expect(problems).toEqual([{ code: 'homeNoAddress', path: 'people[1].home.with', ref: 'anna' }]);
	});

	it('refuses someone with more than one address: the API cannot tell which is meant', () => {
		const twoAddresses = refused(
			doc({
				people: [
					person('anna', { fields: [address('Lindenweg 4'), address('Bahnhofplatz 1')] }),
					person('tim', { home: { with: 'anna' } })
				]
			})
		);
		const twoHomes = refused(
			doc({ people: [existing('anna', ANNA.id), person('tim', { home: { with: 'anna' } })] }),
			household({
				homesOf: [[ANNA.id, [LINDENWEG, { id: 'h-2', label: null, value: 'Seeweg 2' }]]]
			})
		);
		const expected = [{ code: 'homeAmbiguous' as const, path: 'people[1].home.with', ref: 'anna' }];
		expect(twoAddresses).toEqual(expected);
		expect(twoHomes).toEqual(expected);
	});
});

describe('a re-send with someone an earlier sending dealt with', () => {
	const sentBefore = { id: idOf('tim'), displayName: 'tim', birthDate: null };
	const annaAndTim = (over: Parameters<typeof context>[0] = {}) =>
		context({
			people: new Map([
				[ANNA.id, ANNA],
				[idOf('tim'), sentBefore]
			]),
			...over
		});
	const sent = (anna: string[], ...more: ReturnType<typeof person>[]) =>
		doc({
			people: [
				existing('anna', ANNA.id, { fields: anna.map(address) }),
				person('tim', { home: { with: 'anna' } }),
				...more
			]
		});

	it('leaves out an existing person’s sent line that is the home’s or the holder’s, and keeps any other', () => {
		const plan = planned(
			doc({
				people: [
					existing('anna', ANNA.id, { fields: [address('Lindenweg 4')] }),
					existing('tim', TIM.id, {
						home: { with: 'anna' },
						fields: ['Seeweg 2', 'Lindenweg 4', 'Feldweg 9'].map(address)
					})
				]
			}),
			household({ derivedHomes: [[homeIdOf('anna'), 'Seeweg 2']] })
		);
		expect(plan.fields.map((f) => f.value)).toEqual(['Feldweg 9']);
		expect(plan.residents).toEqual([]);
	});

	it('leaves the further address of a holder living in a home the document did not make', () => {
		const plan = planned(
			sent(['Werkstrasse 1']),
			annaAndTim({ homesOf: new Map([[ANNA.id, [LINDENWEG]]]) })
		);
		expect(plan.fields.map((f) => f.value)).toEqual(['Werkstrasse 1']);
		expect(plan.residents).toEqual([]);
	});

	it('keeps the address of a holder who is new, and makes no home for someone who stays', () => {
		const plan = planned(
			doc({
				people: [
					person('anna', { fields: [address('Lindenweg 4')] }),
					person('tim', { home: { with: 'anna' } })
				]
			}),
			context({ people: new Map([[idOf('tim'), sentBefore]]) })
		);
		expect(plan.fields.map((f) => f.value)).toEqual(['Lindenweg 4']);
		expect(plan.homes).toEqual([]);
		expect(plan.residents).toEqual([]);
	});

	it('still makes the home for someone new listed after someone who stays', () => {
		const plan = planned(
			sent(['Lindenweg 4'], person('mia', { home: { with: 'anna' } })),
			annaAndTim()
		);
		expect(plan.homes.map((h) => h.value)).toEqual(['Lindenweg 4']);
		expect(plan.residents.map((r) => r.contactId)).toEqual([ANNA.id, idOf('mia')]);
		expect(plan.fields).toEqual([]);
	});

	it('leaves out a new address of an existing holder who lives nowhere, though no home was made of it', () => {
		const plan = planned(sent(['Seeweg 2']), annaAndTim());
		expect(plan.fields).toEqual([]);
		expect(plan.homes).toEqual([]);
		expect(plan.residents).toEqual([]);
		expect(plan.report.alreadyThere.fields).toBe(1);
	});

	it('writes that address when the same document names no home', () => {
		const plan = planned(
			doc({
				people: [existing('anna', ANNA.id, { fields: [address('Seeweg 2')] }), person('tim')]
			}),
			annaAndTim()
		);
		expect(plan.fields.map((f) => f.value)).toEqual(['Seeweg 2']);
		expect(plan.report.alreadyThere.fields).toBe(0);
	});
});
