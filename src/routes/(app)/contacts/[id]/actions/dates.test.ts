import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import { commandDepsWith } from '#lib/server/domain/testing/index.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import { InvalidBirthEstimateError } from '#lib/server/domain/contacts/birth-year.js';
import { InvalidDeathDayError } from '#lib/server/domain/contacts/profile.js';
import { BirthdayChangedError } from '#lib/server/domain/contacts/birthday.js';
import { TakeBackRefusedError } from '#lib/server/domain/relationships/take-back-death.js';
import { dateActions as actions } from './dates';

const t = createTranslator('en');
const de = createTranslator('de');
const BACK = { kind: 'redirect', status: 303, location: '/contacts/anna' } as const;
const NOT_FOUND = { kind: 'error', status: 404, message: t('errors.contact.notFound') } as const;

/** Posts to Anna's page with only the given commands known. */
const post = (
	action: keyof typeof actions,
	handlers: Partial<CommandHandlers>,
	fields: Record<string, string>,
	locale: 'en' | 'de' = 'en'
) => {
	const services = { offline: { commandDeps: commandDepsWith(handlers) } };
	const event = { services, params: { id: 'anna' }, form: formOf(fields), locale };
	return answerOf(actions[action](routeEvent(event)));
};

describe('setDeath', () => {
	/** Keeps what the command was sent with. */
	function recording() {
		const sent: unknown[] = [];
		const handlers: Partial<CommandHandlers> = {
			'contact.setDeath': async (_actor, payload) => {
				sent.push(payload);
				return { contactId: payload.contactId };
			}
		};
		return { sent, handlers };
	}

	it('records the death of the person the URL names, with the day or without one', async () => {
		const { sent, handlers } = recording();
		const form = { contactId: 'someone-else', deceased: 'yes' };
		expect(await post('setDeath', handlers, { ...form, deathDay: '2026-12-18' })).toEqual(BACK);
		expect(await post('setDeath', handlers, { ...form, deathDay: '' })).toEqual(BACK);
		expect(sent).toEqual([
			{ contactId: 'anna', deceased: true, day: '2026-12-18' },
			{ contactId: 'anna', deceased: true, day: null }
		]);
	});

	it('takes it back', async () => {
		const { sent, handlers } = recording();
		expect(await post('setDeath', handlers, { deceased: 'no' })).toEqual(BACK);
		expect(sent).toEqual([{ contactId: 'anna', deceased: false, day: null }]);
	});

	it('says a day that cannot be is wrong, in the reader’s words', async () => {
		const { sent, handlers } = recording();
		const yearless = { deceased: 'yes', deathDay: '--12-18' };
		const wrong = {
			kind: 'fail',
			status: 400,
			data: { deathError: 'Bitte prüfe den Tag' }
		} as const;
		expect(await post('setDeath', handlers, yearless, 'de')).toEqual(wrong);
		expect(sent).toEqual([]);
		const refusing: Partial<CommandHandlers> = {
			'contact.setDeath': async () => {
				throw new InvalidDeathDayError();
			}
		};
		const ahead = { deceased: 'yes', deathDay: '2099-01-01' };
		expect(await post('setDeath', refusing, ahead, 'de')).toEqual(wrong);
		expect(de('errors.date.checkDay')).toBe('Bitte prüfe den Tag');
	});

	it('words a refused take-back apart from a wrong day, under the recorded line', async () => {
		const refusing: Partial<CommandHandlers> = {
			'contact.setDeath': async () => {
				throw new TakeBackRefusedError('Anna', 'Jonas');
			}
		};
		expect(await post('setDeath', refusing, { deceased: 'no' })).toEqual({
			kind: 'fail',
			status: 400,
			data: {
				takeBackError: t('errors.relationship.takeBackSurvivorTaken', {
					name: 'Anna',
					partner: 'Jonas'
				})
			}
		});
	});

	it('answers 404 for a person the viewer cannot see', async () => {
		const gone: Partial<CommandHandlers> = {
			'contact.setDeath': async () => {
				throw new ContactGoneError();
			}
		};
		expect(await post('setDeath', gone, { deceased: 'yes' })).toEqual(NOT_FOUND);
	});
});

describe('addDate', () => {
	it('refuses a birthday given as an age alone instead of saving it as an estimate', async () => {
		const handlers: Partial<CommandHandlers> = {
			'contact.birthEstimate': async () => {
				throw new Error('the estimate goes through setBirthday');
			}
		};
		const fields = { kind: 'birthday', date: '', birthYearEstimate: '1992' };
		expect(await post('addDate', handlers, fields)).toEqual({
			kind: 'fail',
			status: 400,
			data: { dateError: t('errors.date.needKindAndDay') }
		});
	});
});

describe('removeDate', () => {
	it('takes the date off the person the URL names', async () => {
		const sent: unknown[] = [];
		const handlers: Partial<CommandHandlers> = {
			'date.remove': async (_actor, payload) => {
				sent.push(payload);
				return { dateId: payload.dateId };
			}
		};
		expect(await post('removeDate', handlers, { contactId: 'someone-else', dateId: 'd1' })).toEqual(
			BACK
		);
		expect(sent).toEqual([{ contactId: 'anna', dateId: 'd1' }]);
	});

	it('refuses a form that names no date, and a person the viewer cannot see', async () => {
		expect(await post('removeDate', {}, {})).toEqual({ kind: 'fail', status: 400, data: {} });
		const gone: Partial<CommandHandlers> = {
			'date.remove': async () => {
				throw new ContactGoneError();
			}
		};
		expect(await post('removeDate', gone, { dateId: 'd1' })).toEqual(NOT_FOUND);
	});
});

describe('removeBirthday', () => {
	it('removes the birthday of the person the URL names, as one command', async () => {
		const sent: unknown[] = [];
		const handlers: Partial<CommandHandlers> = {
			'contact.setBirthday': async (_actor, payload) => {
				sent.push(payload);
				return { contactId: payload.contactId };
			}
		};
		expect(await post('removeBirthday', handlers, { contactId: 'someone-else' })).toEqual(BACK);
		expect(sent).toEqual([{ contactId: 'anna', date: null }]);
	});

	it('removes it against the birthday the page shows', async () => {
		const sent: unknown[] = [];
		const handlers: Partial<CommandHandlers> = {
			'contact.setBirthday': async (_actor, payload) => {
				sent.push(payload);
				return { contactId: payload.contactId };
			}
		};
		await post('removeBirthday', handlers, { wasDate: '1990-03-14', wasEstimate: '' });
		expect(sent).toEqual([
			{ contactId: 'anna', date: null, was: { date: '1990-03-14', estimate: null } }
		]);
	});

	it('answers 404 for a person the viewer cannot see', async () => {
		const gone: Partial<CommandHandlers> = {
			'contact.setBirthday': async () => {
				throw new ContactGoneError();
			}
		};
		expect(await post('removeBirthday', gone, {})).toEqual(NOT_FOUND);
	});

	it('fails the form on any other refusal, leaving the page as it is', async () => {
		const refused: Partial<CommandHandlers> = {
			'contact.setBirthday': async () => {
				throw new InvalidDeathDayError();
			}
		};
		expect(await post('removeBirthday', refused, {})).toEqual({
			kind: 'fail',
			status: 400,
			data: {}
		});
	});
});

describe('setBirthday', () => {
	function recording() {
		const sent: unknown[] = [];
		const handlers: Partial<CommandHandlers> = {
			'contact.setBirthday': async (_actor, payload) => {
				sent.push(payload);
				return { contactId: payload.contactId };
			}
		};
		return { sent, handlers };
	}

	it('sets a day with its estimate for the person the URL names', async () => {
		const { sent, handlers } = recording();
		const fields = { contactId: 'someone-else', date: '--03-14', estimate: '1992' };
		expect(await post('setBirthday', handlers, fields)).toEqual(BACK);
		expect(sent).toEqual([{ contactId: 'anna', date: '--03-14', estimate: '1992' }]);
	});

	it('sends a whole day with the estimate taken off, and an estimate alone with no day', async () => {
		const { sent, handlers } = recording();
		await post('setBirthday', handlers, { date: '1990-03-14', estimate: '' });
		await post('setBirthday', handlers, { date: '', estimate: '1992' });
		expect(sent).toEqual([
			{ contactId: 'anna', date: '1990-03-14', estimate: null },
			{ contactId: 'anna', date: null, estimate: '1992' }
		]);
	});

	it('sends the birthday the form opened with, so Stella can refuse a stale one', async () => {
		const { sent, handlers } = recording();
		const opened = { wasDate: '--03-14', wasEstimate: '' };
		await post('setBirthday', handlers, { date: '', estimate: '1992', ...opened });
		expect(sent).toEqual([
			{ contactId: 'anna', date: null, estimate: '1992', was: { date: '--03-14', estimate: null } }
		]);
	});

	it('shows a refusal for a birthday changed meanwhile under the form', async () => {
		const refused: Partial<CommandHandlers> = {
			'contact.setBirthday': async () => {
				throw new BirthdayChangedError();
			}
		};
		const fields = { date: '', estimate: '1992', wasDate: '', wasEstimate: '' };
		expect(await post('setBirthday', refused, fields)).toEqual({
			kind: 'fail',
			status: 400,
			data: { birthdayError: t('errors.date.birthdayChanged') }
		});
	});

	it('refuses a form with neither a day nor an estimate instead of removing the birthday', async () => {
		const { sent, handlers } = recording();
		expect(await post('setBirthday', handlers, { date: '', estimate: '' })).toEqual({
			kind: 'fail',
			status: 400,
			data: { birthdayError: t('errors.date.needKindAndDay') }
		});
		expect(sent).toEqual([]);
	});

	it('shows the refusal under the form and answers 404 for a person out of sight', async () => {
		const refused: Partial<CommandHandlers> = {
			'contact.setBirthday': async () => {
				throw new InvalidBirthEstimateError();
			}
		};
		expect(await post('setBirthday', refused, { date: '--03-14', estimate: '1500' })).toEqual({
			kind: 'fail',
			status: 400,
			data: { birthdayError: t('errors.date.estimateOutOfRange', { max: 150 }) }
		});
		const gone: Partial<CommandHandlers> = {
			'contact.setBirthday': async () => {
				throw new ContactGoneError();
			}
		};
		expect(await post('setBirthday', gone, { date: '--03-14' })).toEqual(NOT_FOUND);
	});
});
