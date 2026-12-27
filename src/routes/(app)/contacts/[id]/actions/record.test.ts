import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { DeleteRevealsSurpriseError } from '#lib/server/domain/contacts/remove-contact.js';
import { answerOf, formOf, routeEvent, type FakeServices } from '#lib/server/testing/index.js';
import { recordActions as actions } from './record';

// *Delete for good* on a person (docs/dev/02 §2.2).

const t = createTranslator('en');

describe('delete', () => {
	it('answers the reason when a surprise would be given away', async () => {
		const services: FakeServices = {
			people: {
				deleteContactDeps: {
					contacts: {
						async findByIdVisibleTo() {
							return { householdId: 'h1', createdBy: 'u1', visibility: 'shared' } as never;
						},
						async deleteDeletableBy(): Promise<never> {
							throw new DeleteRevealsSurpriseError();
						}
					},
					photoFiles: { async delete() {} },
					ids: { next: () => 'log-1' },
					clock: { now: () => 0 }
				}
			}
		};
		const event = () =>
			routeEvent<Parameters<typeof actions.delete>[0]>({
				services,
				user: { id: 'u1', householdId: 'h1', role: 'admin' } as never,
				params: { id: 'mia' },
				form: formOf({})
			});
		expect(await answerOf(actions.delete(event()))).toEqual({
			kind: 'fail',
			status: 400,
			data: { deleteError: t('errors.contact.surpriseStays') }
		});
	});
});
