import { ARCHIVED } from '../../../assistant/person-facts';
import { RELATIONS } from '../../../assistant/reading';
import {
	choiceOf,
	endingLinks,
	isRelation,
	linksBetween,
	planLink,
	removableLinks,
	type RecordedLink
} from '../../../assistant/relations';
import { type ProposedChange } from '../../../assistant/writes';
import {
	FORMER_RELATIONSHIP_STATUS,
	CURRENT_RELATIONSHIP_STATUS
} from '../../../relationships/status';
import { recordedTiesOf } from '../assistant/weigh-links';
import type { ProposalDeps, ShownEffect } from './proposals';
import { field, isNew, Refused, type Built, type Context } from './proposal-records';

// Propose, then confirm (docs/dev/02 §2.28.10): a client's changes are worked out against the record and kept for 10 minutes; only their confirmation writes, as one change set.

// The person actions of a proposal (docs/dev/02 §2.28.10): names, contact details, links, circles, tags and a new person.

export const relationOf = (link: RecordedLink): string =>
	RELATIONS.find((relation) => isRelation(link, relation)) ?? link.label;

async function linksWith(deps: ProposalDeps, at: Context, personId: string, otherId: string) {
	if (isNew(personId) || isNew(otherId)) return [];
	const ties = await recordedTiesOf(deps.changeSets.reads.related, at.viewer, personId);
	return linksBetween(ties, personId, otherId);
}

/** The one link a change ends or removes; refused while there is none or several. */
function oneLink(change: ProposedChange, fits: readonly RecordedLink[]): RecordedLink {
	const [only, ...more] = fits;
	if (!only) throw new Refused(change.key, 'no link between them to change');
	if (more.length > 0) throw new Refused(change.key, 'several links between them fit');
	return only;
}

/** What a change on the person itself does: everything `buildRecord` leaves. */
export async function buildPerson(
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange,
	personId: string
): Promise<Built> {
	const { reads } = deps.changeSets;
	const person = at.people.get(personId)?.record ?? null;
	const visibility = change.visibility;
	const unseen = (id: string) => {
		if (!at.people.has(id))
			throw new Refused(change.key, `no person the member sees has the id ${id}`);
	};
	switch (change.action) {
		default:
			throw new Error(`no build for ${change.action}`);
		case 'person_archive':
			return {
				shown: { fields: [{ name: 'archived', before: null, after: ARCHIVED }], effects: [] },
				command: { type: 'contact.archive', payload: { contactId: personId } }
			};
		case 'person_restore':
			return {
				shown: { fields: [{ name: 'archived', before: ARCHIVED, after: null }], effects: [] },
				command: { type: 'contact.restore', payload: { contactId: personId } }
			};
		case 'rename': {
			const parts = (['firstName', 'lastName', 'nickname', 'formerName'] as const).filter(
				(part) => change[part] !== undefined
			);
			return {
				shown: {
					fields: parts.map((part) => ({
						name: part,
						before: person?.[part] ?? null,
						after: change[part] ?? null
					})),
					effects: []
				},
				command: {
					type: 'contact.editName',
					payload: {
						contactId: personId,
						...Object.fromEntries(parts.map((part) => [part, change[part]])),
						keepFormerName: false
					}
				}
			};
		}
		case 'contact_set': {
			const { kind, text, label, recordId } = change;
			if (kind === 'job') {
				const parts = { jobTitle: change.title, company: change.company };
				return {
					shown: {
						fields: [
							...field('jobTitle', change.title, person?.jobTitle ?? null),
							...field('company', change.company, person?.company ?? null)
						],
						effects: []
					},
					command: {
						type: 'contact.setJob',
						payload: {
							contactId: personId,
							...(parts.jobTitle !== undefined && { jobTitle: parts.jobTitle }),
							...(parts.company !== undefined && { company: parts.company })
						}
					}
				};
			}
			const value = text ?? '';
			if (recordId === undefined)
				return {
					shown: { fields: [...field(kind, value), ...field('label', label)], effects: [] },
					command: {
						type: 'field.add',
						payload: { contactId: personId, kind, label: label ?? null, value }
					}
				};
			const own = person?.fields.find(({ id }) => id === recordId);
			if (own) {
				if (own.kind !== kind)
					throw new Refused(change.key, `the record is a ${own.kind}, not a ${kind}`);
				return {
					shown: {
						fields: [...field(kind, value), ...field('label', label, own.label)],
						effects: []
					},
					command: {
						type: 'field.edit',
						payload: {
							contactId: personId,
							fieldId: recordId,
							...(label !== undefined && { label }),
							value
						}
					}
				};
			}
			const home = person?.homes.find(({ id }) => id === recordId);
			if (!home || kind !== 'address')
				throw new Refused(change.key, `no contact field the member sees has the id ${recordId}`);
			const scope = change.scope ?? 'only';
			return {
				shown: {
					fields: [...field(kind, value), ...field('label', label, home.label)],
					effects:
						home.livesWith.length > 0 ? [{ type: 'livesWith', names: home.livesWith, scope }] : []
				},
				command: {
					type: 'home.changeLine',
					payload: {
						contactId: personId,
						homeId: recordId,
						...(label !== undefined && { label }),
						value,
						scope
					}
				}
			};
		}
		case 'contact_remove': {
			if (change.kind === 'job')
				return {
					shown: { fields: [], effects: [] },
					command: {
						type: 'contact.setJob',
						payload: { contactId: personId, jobTitle: null, company: null }
					}
				};
			const recordId = change.recordId ?? '';
			if (!person?.fields.some(({ id }) => id === recordId))
				throw new Refused(change.key, `no contact field the member sees has the id ${recordId}`);
			return {
				shown: { fields: [], effects: [] },
				command: { type: 'field.remove', payload: { contactId: personId, fieldId: recordId } }
			};
		}
		case 'relation_set': {
			unseen(change.otherId);
			if (change.otherId === personId)
				throw new Refused(change.key, 'a person is no relation of themselves');
			const links = await linksWith(deps, at, personId, change.otherId);
			const plan = planLink(change.relation, null, links);
			const effects: ShownEffect[] = [{ type: 'bothPages', otherId: change.otherId }];
			if (plan.onRecord) {
				const same = links.find((link) => isRelation(link, change.relation));
				return {
					shown: { fields: field('relation', change.relation, change.relation), effects },
					...(same && {
						command: {
							type: 'relationship.remove',
							payload: { contactId: personId, relationshipId: same.id }
						}
					}),
					before: change.relation
				};
			}
			if (plan.choice === null) throw new Refused(change.key, 'several links between them fit');
			const target = links.find(({ id }) => id === plan.choice);
			return {
				shown: { fields: field('relation', change.relation), effects },
				before: target ? relationOf(target) : null,
				command: target
					? {
							type: 'relationship.edit',
							payload: {
								contactId: personId,
								relationshipId: target.id,
								typeChoice: choiceOf(change.relation),
								description: target.description,
								sinceDate: target.sinceDate,
								untilDate: target.status === CURRENT_RELATIONSHIP_STATUS ? target.untilDate : null,
								status: CURRENT_RELATIONSHIP_STATUS,
								parentKind: null
							}
						}
					: {
							type: 'relationship.add',
							payload: {
								contactId: personId,
								targetId: change.otherId,
								typeChoice: choiceOf(change.relation),
								...{
									description: null,
									sinceDate: null,
									untilDate: null,
									status: null,
									parentKind: null
								}
							}
						}
			};
		}
		case 'relation_ended': {
			unseen(change.otherId);
			const link = oneLink(
				change,
				endingLinks(null, await linksWith(deps, at, personId, change.otherId))
			);
			const untilDate = change.day ?? null;
			if (untilDate !== null && (untilDate > at.today || (link.sinceDate ?? '') > untilDate))
				throw new Refused(change.key, 'the day does not fit the link');
			return {
				shown: {
					fields: [
						...field('relation', relationOf(link), relationOf(link)),
						...field('ended', untilDate ?? '')
					],
					effects: [{ type: 'bothPages', otherId: change.otherId }]
				},
				before: relationOf(link),
				command: {
					type: 'relationship.edit',
					payload: {
						contactId: personId,
						relationshipId: link.id,
						typeChoice: null,
						description: link.description,
						sinceDate: link.sinceDate,
						untilDate,
						status: FORMER_RELATIONSHIP_STATUS,
						parentKind: link.parentKind
					}
				}
			};
		}
		case 'relation_remove': {
			unseen(change.otherId);
			const link = oneLink(
				change,
				removableLinks(null, await linksWith(deps, at, personId, change.otherId))
			);
			return {
				shown: { fields: [], effects: [{ type: 'bothPages', otherId: change.otherId }] },
				before: relationOf(link),
				command: {
					type: 'relationship.remove',
					payload: { contactId: personId, relationshipId: link.id }
				}
			};
		}
		case 'circle_join':
		case 'circle_leave': {
			const circles = await reads.related.circles.listVisibleTo(at.viewer);
			const circle = circles.find(({ id }) => id === change.circleId);
			if (!circle)
				throw new Refused(change.key, `no circle the member sees has the id ${change.circleId}`);
			return {
				shown: { fields: field('circle', circle.name), effects: [] },
				command:
					change.action === 'circle_join'
						? {
								type: 'circle.join',
								payload: {
									contactId: personId,
									circleName: circle.name,
									role: null,
									circleId: circle.id
								}
							}
						: { type: 'circle.leave', payload: { contactId: personId, circleId: circle.id } }
			};
		}
		case 'tag_add':
		case 'tag_remove': {
			const tags = await reads.related.tags.listByHousehold(at.viewer.householdId);
			const named = change.tag.replace(/^#/, '').trim().toLowerCase();
			const tag = tags.find(({ name }) => name.trim().toLowerCase() === named);
			if (!tag) throw new Refused(change.key, `the household has no tag ${change.tag}`);
			return {
				shown: { fields: field('tag', tag.name), effects: [] },
				command:
					change.action === 'tag_add'
						? {
								type: 'tag.assign',
								payload: { contactId: personId, name: tag.name, color: null, tagId: tag.id }
							}
						: { type: 'tag.remove', payload: { contactId: personId, tagId: tag.id } }
			};
		}
		case 'person_add': {
			const parts = {
				firstName: change.firstName,
				lastName: change.lastName,
				nickname: change.nickname
			};
			return {
				shown: {
					fields: Object.entries(parts).flatMap(([name, after]) => field(name, after)),
					effects: []
				},
				command: {
					type: 'contact.add',
					payload: {
						firstName: parts.firstName ?? null,
						lastName: parts.lastName ?? null,
						nickname: parts.nickname ?? null,
						...{ description: null, howWeMet: null, metPlace: null, birthDate: null },
						...{ birthYearEstimate: null, gender: null, visibility, isSelf: false }
					}
				}
			};
		}
	}
}
