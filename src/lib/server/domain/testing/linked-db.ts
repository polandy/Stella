import type { Relation } from '../../../assistant/reading';
import { choiceOf } from '../../../assistant/relations';
import type { CommandPayloads } from '../../../commands/commands';
import * as schema from '../../db/schema';
import { seedRelationshipTypes } from '../../db/seed';
import type { createServices } from '../../services/app-services';
import { changeSetDb, commandWith } from './change-set-db';

/** `changeSetDb` with the built-in types, more people, whom `u2` alone sees where named, a circle `Chor` and a tag `velo` that Tom carries. */
export function linkedDb(create: typeof createServices) {
	const world = changeSetDb(create);
	seedRelationshipTypes(world.db);
	const person = (id: string, displayName: string, gender: string | null = null) => ({
		...{ id, displayName, firstName: displayName, gender, householdId: 'h1', createdBy: 'u1' }
	});
	const secret = { ...person('eva', 'Eva'), createdBy: 'u2', visibility: 'private' as const };
	world.db
		.insert(schema.contact)
		.values([person('elias', 'Elias'), person('theo', 'Theo'), person('anna', 'Anna'), secret])
		.run();
	world.db.insert(schema.contact).values(person('tom', 'Tom')).run();
	const owned = { householdId: 'h1', createdBy: 'u1' };
	world.db
		.insert(schema.circle)
		.values({ id: 'chor', name: 'Chor', ...owned })
		.run();
	world.db
		.insert(schema.circle)
		.values({ id: 'secret', name: 'Geheim', ...owned, createdBy: 'u2', visibility: 'private' })
		.run();
	world.db.insert(schema.tag).values({ id: 'velo', name: 'velo', householdId: 'h1' }).run();
	world.db.insert(schema.contactTag).values({ contactId: 'tom', tagId: 'velo' }).run();
	return world;
}

const NO_DETAILS = { description: null, sinceDate: null, untilDate: null, parentKind: null };

/** The commands of links, circles and tags, as the preview would send them. */
export const linkCommands = {
	add: (contactId: string, relation: Relation, targetId: string) =>
		commandWith('relationship.add', {
			...{ contactId, targetId, typeChoice: choiceOf(relation), ...NO_DETAILS, status: null }
		}),
	edit: (
		contactId: string,
		relationshipId: string,
		over: Partial<CommandPayloads['relationship.edit']> = {}
	) =>
		commandWith('relationship.edit', {
			...{ contactId, relationshipId, typeChoice: null, ...NO_DETAILS, status: 'current' },
			...over
		}),
	remove: (contactId: string, relationshipId: string) =>
		commandWith('relationship.remove', { contactId, relationshipId }),
	join: (contactId: string, circleId?: string, circleName = 'Chor') =>
		commandWith('circle.join', {
			...{ contactId, circleName, role: null },
			...(circleId && { circleId })
		}),
	leave: (contactId: string, circleId: string) =>
		commandWith('circle.leave', { contactId, circleId }),
	tag: (contactId: string, tagId?: string, name = 'velo') =>
		commandWith('tag.assign', { ...{ contactId, name, color: null }, ...(tagId && { tagId }) }),
	untag: (contactId: string, tagId: string) => commandWith('tag.remove', { contactId, tagId })
};
