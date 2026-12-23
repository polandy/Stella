import { describe, expect, it } from 'bun:test';
import { ADD_FURTHER, contactChange, contactRemovalChange } from './contact-change';
import { contactRemovalOf, contactValueOf } from './contact-values';
import type { Picks } from './person-change';
import { NOBODY, type RecordedPerson } from './person-facts';

/** The member's texts and answers, none unless a case brings some. */
const picksOf = (picked: Record<string, string> = {}): Picks => ({
	contactId: 'jonas',
	text: (name) => picked[name],
	choice: (name) => picked[name],
	day: undefined
});
const jonas = (over: Partial<RecordedPerson> = {}): RecordedPerson => ({
	...NOBODY,
	displayName: 'Jonas Muster',
	firstName: 'Jonas',
	...over
});
const phone = (id: string, value: string, label: string | null = null) => ({
	id,
	kind: 'phone' as const,
	label,
	value
});
const home = (id: string, value: string, livesWith: string[] = []) => ({
	id,
	label: null,
	value,
	livesWith
});
const change = (
	text: string,
	person: RecordedPerson,
	picked: Record<string, string> = {},
	said = text
) => contactChange(contactValueOf(text, said)!, text, said, person, picksOf(picked));
const namesOf = ({ fields }: ReturnType<typeof change>) => fields.map(({ name }) => name);
const NEW = '044 555 12 34';

describe('contactChange', () => {
	it('adds a value where none of its kind is, and replaces the only one', () => {
		const mail = { id: 'm', kind: 'email' as const, label: null, value: 'j@example.org' };
		const added = change(NEW, jonas({ fields: [mail] }));
		expect(added).toMatchObject({ action: 'phone.set', expect: null, blocked: null });
		expect(added.command).toEqual({
			type: 'field.add',
			payload: { contactId: 'jonas', kind: 'phone', label: null, value: NEW }
		});
		const replaced = change(NEW, jonas({ fields: [phone('p', '044 555 77 00')] }));
		expect(replaced).toMatchObject({ expect: '044 555 77 00', blocked: null });
		expect(replaced.fields[0]).toMatchObject({ before: '044 555 77 00', after: NEW });
		expect(replaced.command).toEqual({
			type: 'field.edit',
			payload: { contactId: 'jonas', fieldId: 'p', value: NEW }
		});
		expect(namesOf(replaced)).toEqual(['phone', 'contactKind']);
	});

	it('asks which of two numbers, a further one last and chosen first', () => {
		const person = jonas({ fields: [phone('p', '079 1', 'Mobile'), phone('q', '044 2')] });
		const open = change(NEW, person);
		expect(open.command?.type).toBe('field.add');
		expect(open.fields.find(({ name }) => name === 'which')).toEqual({
			name: 'which',
			before: null,
			after: ADD_FURTHER,
			edit: [
				{ value: 'p', label: 'Mobile: 079 1' },
				{ value: 'q', label: '044 2' },
				{ value: ADD_FURTHER, label: null }
			]
		});
		expect(change(NEW, person, { which: 'q' })).toMatchObject({
			expect: '044 2',
			command: { type: 'field.edit', payload: { fieldId: 'q' } }
		});
	});

	it('has nothing new for a value on record, whichever of several it is', () => {
		const person = jonas({ fields: [phone('p', '079 1'), phone('q', '+41 44 555 12 34')] });
		expect(change(NEW, person)).toMatchObject({ blocked: 'onRecord', command: null });
	});

	it('asks for an emptied value', () => {
		expect(change(NEW, jonas(), { phone: ' ' })).toMatchObject({ blocked: 'empty', command: null });
	});

	it('follows the kind the member chooses, reading the text again', () => {
		const person = jonas({ jobTitle: 'Koch', fields: [phone('p', '079 1')] });
		const asJob = change(NEW, person, { contactKind: 'job' });
		expect(asJob).toMatchObject({ action: 'job.set', expect: 'Koch' });
		expect(asJob.command).toEqual({
			type: 'contact.setJob',
			payload: { contactId: 'jonas', jobTitle: NEW }
		});
	});

	it('replaces only the profile of the same service', () => {
		const insta = { id: 'i', kind: 'social' as const, label: 'instagram', value: '@jo' };
		const person = jonas({ fields: [insta] });
		expect(change('Instagram @jonas', person).command).toMatchObject({
			payload: { fieldId: 'i', value: '@jonas' }
		});
		expect(change('Mastodon @jonas', person).command).toMatchObject({
			type: 'field.add',
			payload: { kind: 'social', label: 'Mastodon' }
		});
	});

	it('never changes or removes a value whose field is not known, and still counts it', () => {
		const unnamed = { ...phone('found:1', '079 555 00 11'), unnamed: true };
		const person = jonas({ fields: [phone('p', '044 555 77 00'), unnamed] });
		const further = change(NEW, person);
		expect(further.command?.type).toBe('field.add');
		expect(further.fields[1]?.edit).toEqual([
			{ value: 'p', label: '044 555 77 00' },
			{ value: ADD_FURTHER, label: null }
		]);
		expect(change('079 555 00 11', person)).toMatchObject({ blocked: 'onRecord', command: null });
		const removal = contactRemovalOf('die alte Nummer', '');
		const only = contactRemovalChange(removal, jonas({ fields: [unnamed] }), picksOf());
		expect(only).toMatchObject({ blocked: 'gone', command: null });
	});

	it('changes only the part of a job that is said', () => {
		const person = jonas({ jobTitle: 'Koch', company: 'Krone' });
		const title = change('Pflegerin', person);
		expect(title.fields.map(({ name, before }) => [name, before])).toEqual([
			['jobTitle', 'Koch'],
			['contactKind', null]
		]);
		expect(title.command?.payload).toEqual({ contactId: 'jonas', jobTitle: 'Pflegerin' });
		expect(change('Koch', person).blocked).toBe('onRecord');
		const both = change('Pflegerin bei der Post', person);
		expect(both.expect).toBe('Koch\nKrone');
		expect(both.command?.payload).toMatchObject({ jobTitle: 'Pflegerin', company: 'Post' });
		expect(change('Koch bei der Post', person).blocked).toBeNull();
		expect(change('Pflegerin', person, { jobTitle: '' }).blocked).toBe('empty');
	});

	const ROSE = 'Rosenstrasse 4, 3000 Bern';

	it('changes an own address in place', () => {
		const own = { id: 'a', kind: 'address' as const, label: null, value: 'Seeweg 9' };
		expect(change(ROSE, jonas({ fields: [own] })).command).toMatchObject({
			type: 'field.edit',
			payload: { fieldId: 'a', value: ROSE }
		});
	});

	it('moves only this person out of a shared home, unless everyone is chosen', () => {
		const person = jonas({ homes: [home('h', 'Seeweg 9', ['Mia Muster'])] });
		const only = change(ROSE, person);
		expect(only).toMatchObject({ expect: 'Seeweg 9', livesWith: ['Mia Muster'] });
		expect(only.fields.find(({ name }) => name === 'scope')).toMatchObject({
			after: 'only',
			edit: [
				{ value: 'only', label: 'Jonas' },
				{ value: 'everyone', label: 'Jonas' }
			]
		});
		const payload = { contactId: 'jonas', homeId: 'h', value: ROSE };
		expect(only.command).toEqual({
			type: 'home.changeLine',
			payload: { ...payload, scope: 'only' }
		});
		expect(change(ROSE, person, { scope: 'everyone' }).command?.payload).toEqual({
			...payload,
			scope: 'everyone'
		});
	});

	it('says nothing of others when the member sees none of them, and moves only this person', () => {
		const alone = change(ROSE, jonas({ homes: [home('h', 'Seeweg 9')] }), { scope: 'everyone' });
		expect(namesOf(alone)).toEqual(['address', 'contactKind']);
		expect(alone.livesWith).toEqual([]);
		expect(alone.command?.payload).toMatchObject({ scope: 'only' });
	});
});

describe('contactRemovalChange', () => {
	const remove = (text: string, person: RecordedPerson, picked: Record<string, string> = {}) =>
		contactRemovalChange(contactRemovalOf(text, text), person, picksOf(picked));
	const two = jonas({ fields: [phone('p', '079 1'), phone('q', NEW)] });

	it('takes off the number named, or the only one', () => {
		expect(remove(NEW, two)).toMatchObject({
			action: 'phone.remove',
			expect: NEW,
			command: { type: 'field.remove', payload: { contactId: 'jonas', fieldId: 'q' } }
		});
		const one = remove('die Nummer', jonas({ fields: [phone('p', '079 1')] }));
		expect(one.fields).toEqual([{ name: 'phone', before: '079 1', after: '', edit: null }]);
	});

	it('asks which of several', () => {
		expect(namesOf(remove('die Nummer', two))).toEqual(['phone', 'which']);
		expect(remove('die Nummer', two, { which: 'q' }).command?.payload).toMatchObject({
			fieldId: 'q'
		});
	});

	it('takes nothing else off when the number named is not there', () => {
		expect(remove('044 999 99 99', two)).toMatchObject({ blocked: 'gone', command: null });
		expect(remove('die Mail', two).blocked).toBe('gone');
	});

	it('leaves a shared home to the person’s page, naming nobody who lives there', () => {
		const at = remove('die Adresse', jonas({ homes: [home('h', 'Seeweg 9', ['Mia Muster'])] }));
		expect(at).toMatchObject({ blocked: 'sharedHome', command: null, livesWith: [] });
		expect(at.fields).toMatchObject([{ name: 'address', before: 'Seeweg 9' }]);
	});

	it('takes off both parts of the job', () => {
		const job = remove('den Job', jonas({ jobTitle: 'Koch' }));
		expect(job.fields.map(({ name }) => name)).toEqual(['jobTitle']);
		expect(job).toMatchObject({
			expect: 'Koch\n',
			command: { payload: { contactId: 'jonas', jobTitle: null, company: null } }
		});
		expect(remove('den Job', jonas()).blocked).toBe('gone');
	});
});
