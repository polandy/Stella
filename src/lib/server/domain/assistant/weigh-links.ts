import type { Locale } from '../../../i18n/locales';
import { createTranslator } from '../../../i18n/translate';
import { groupsNamed, type Group } from '../../../assistant/memberships';
import {
	isLinkKind,
	type LinkKind,
	type MembershipKind,
	type Proposal
} from '../../../assistant/proposals';
import { pairKey, type LinkRecords, type WeighedPair } from '../../../assistant/relation-change';
import {
	linksBetween,
	NEW_LINK,
	planLink,
	RELATION_TYPES,
	type RecordedLink,
	type RecordedTie
} from '../../../assistant/relations';
import { deriveKinship, variantFor, type KinshipGraph } from '../../../kinship/kinship';
import { exclusionFor } from '../../../relationships/exclusions';
import { GENERATION_TYPE_KEYS } from '../../../relationships/type-keys';
import type { Viewer } from '../../access/visibility';
import type { CircleDirectoryReads } from '../circles/directory';
import type { CircleMembershipReads } from '../circles/memberships';
import {
	exclusionFactsFrom,
	RelationshipExcludedError,
	type ExclusionSource
} from '../relationships/exclusions';
import type { RelationshipTypeRepository } from '../relationships/relationship-types';
import {
	ContradictoryRelationshipError,
	DuplicateRelationshipError,
	type RelationshipView
} from '../relationships/relationships';
import type { TagListReads } from '../tags/tag-lists';

// What a change to a link, a circle or a tag is weighed with (docs/dev/02 §2.28.12): the links on record and today's guards run without writing, all read as the member.

export interface RelatedReads extends ExclusionSource {
	types: Pick<RelationshipTypeRepository, 'listTypes'>;
	circles: Pick<CircleDirectoryReads, 'listVisibleTo'>;
	memberships: Pick<CircleMembershipReads, 'listMembersVisibleTo'>;
	tags: Pick<
		TagListReads,
		'listByHousehold' | 'listContactsByTagVisibleTo' | 'listForContactVisibleTo'
	>;
}

type TypeLabels = Pick<RelatedReads, 'types'>;

/** The other side's label of every type, which a tie alone does not carry. */
async function otherLabels({ types }: TypeLabels, viewer: Viewer) {
	const all = new Map((await types.listTypes(viewer)).map((type) => [type.id, type]));
	return ({ typeId, side, label }: RelationshipView) => {
		const type = all.get(typeId);
		return (side === 'forward' ? type?.reverseLabel : type?.forwardLabel) ?? label;
	};
}

const recorded = (view: RelationshipView, otherLabel: string): RecordedLink => {
	const { otherContactId: _with, otherDisplayName: _named, otherIsDeceased: _died, ...rest } = view;
	const { reading: _reading, endDay: _endDay, ...link } = rest;
	return { ...link, otherLabel };
};

/** The links of `contactId` as that person sees them, with whom each is. */
export async function recordedTiesOf(
	reads: Pick<RelatedReads, 'ties' | 'types'>,
	viewer: Viewer,
	contactId: string
): Promise<RecordedTie[]> {
	const [views, otherLabel] = await Promise.all([
		reads.ties.listForContactVisibleTo(viewer, contactId),
		otherLabels(reads, viewer)
	]);
	return views.map((view) => ({
		...recorded(view, otherLabel(view)),
		a: contactId,
		b: view.otherContactId
	}));
}

/** One pair with its link in place: what Stella works out, and why each write would be refused today. */
function weighPair(
	graph: KinshipGraph,
	{ relation, instead = null }: Proposal,
	views: readonly RelationshipView[],
	links: readonly RecordedLink[],
	[a, b]: readonly [string, string],
	locale: Locale
): WeighedPair {
	const kin = deriveKinship(graph, a).find((one) => one.personId === b);
	const workedOut = kin ? { term: kin.term, variant: kin.variant, via: kin.via } : null;
	if (!relation) return { workedOut, refused: {} };
	const type = RELATION_TYPES[relation];
	const t = createTranslator(locale);
	const names = new Map(graph.people.map((person) => [person.id, person.displayName]));
	const facts = exclusionFactsFrom(graph, views, a);
	const refusalOf = (exceptId: string | undefined): string | null => {
		const others = links.filter(({ id, typeKey }) => id !== exceptId && typeKey === type.typeKey);
		if (others.some(({ side }) => type.symmetric || side === type.side))
			return new DuplicateRelationshipError().phrase(t);
		if (others.length > 0 && GENERATION_TYPE_KEYS.includes(type.typeKey))
			return new ContradictoryRelationshipError().phrase(t);
		const exclusion = exclusionFor(facts, {
			...{ subjectId: a, targetId: b, side: type.side },
			type: { key: type.typeKey, category: type.category },
			...(exceptId && { exceptId })
		});
		return (
			exclusion && new RelationshipExcludedError(exclusion, (id) => names.get(id) ?? '').phrase(t)
		);
	};
	const plan = planLink(relation, instead, links);
	const writes = [...plan.changes.map(({ id }) => id), ...(plan.beside ? [NEW_LINK] : [])];
	const refused = writes.flatMap((id): [string, string][] => {
		const reason = refusalOf(id === NEW_LINK ? undefined : id);
		return reason ? [[id, reason]] : [];
	});
	return { workedOut, refused: Object.fromEntries(refused) };
}

const idsOf = (choice: Proposal['person'] | undefined) =>
	choice?.status === 'known'
		? [choice.id, ...(choice.candidateIds ?? [])]
		: (choice?.candidateIds ?? []);

type LinkProposal = Proposal & { kind: LinkKind };

async function weighLinks(
	reads: RelatedReads,
	viewer: Viewer,
	proposals: readonly LinkProposal[],
	pickable: readonly string[],
	locale: Locale
): Promise<Proposal[]> {
	const [graph, otherLabel] = await Promise.all([
		reads.kinship.loadKinshipGraphVisibleTo(viewer),
		otherLabels(reads, viewer)
	]);
	const everyone = new Set([
		...pickable,
		...proposals.flatMap(({ person, other }) => [...idsOf(person), ...idsOf(other)])
	]);
	const views = new Map(
		await Promise.all(
			[...everyone].map(
				async (id) => [id, await reads.ties.listForContactVisibleTo(viewer, id)] as const
			)
		)
	);
	// Each link is read from both of its ends.
	const ties = new Map<string, RecordedTie>();
	for (const [a, own] of views)
		for (const view of own)
			if (!ties.has(view.id))
				ties.set(view.id, { ...recorded(view, otherLabel(view)), a, b: view.otherContactId });
	const variants = graph.people.flatMap((person) => {
		const variant = variantFor(person);
		return variant === 'neutral' ? [] : [[person.id, variant] as const];
	});
	const lives = graph.people.flatMap(({ id, isDeceased, deathDate }) =>
		isDeceased ? [[id, { isDeceased, deathDate: deathDate ?? null }] as const] : []
	);
	const links: LinkRecords = {
		ties: [...ties.values()],
		variants: Object.fromEntries(variants),
		lives: Object.fromEntries(lives)
	};
	return proposals.map((proposal) => {
		const pairs = [...new Set(idsOf(proposal.person))].flatMap((a) =>
			[...new Set(idsOf(proposal.other))].filter((b) => b !== a).map((b) => [a, b] as const)
		);
		const weighed = pairs.map(([a, b]) => {
			const between = linksBetween(links.ties, a, b);
			const own = views.get(a) ?? [];
			return [pairKey(a, b), weighPair(graph, proposal, own, between, [a, b], locale)] as const;
		});
		return { ...proposal, links, pairs: Object.fromEntries(weighed) };
	});
}

type MembershipProposal = Proposal & { kind: MembershipKind };

async function weighMembership(
	reads: RelatedReads,
	viewer: Viewer,
	proposal: MembershipProposal
): Promise<Proposal> {
	const isCircle = proposal.kind === 'circleJoin' || proposal.kind === 'circleLeave';
	const all = isCircle
		? await reads.circles.listVisibleTo(viewer)
		: await reads.tags.listByHousehold(viewer.householdId);
	const groups = await Promise.all(
		groupsNamed(all, proposal.text).map(async ({ id, name }): Promise<Group> => {
			const members = isCircle
				? (await reads.memberships.listMembersVisibleTo(viewer, id)).map((one) => one.contactId)
				: (await reads.tags.listContactsByTagVisibleTo(viewer, id)).map((one) => one.id);
			return { id, name, members };
		})
	);
	return { ...proposal, groups };
}

const isLink = (proposal: Proposal): proposal is LinkProposal => isLinkKind(proposal.kind);
/** `proposals` of links, circles and tags with what is on record of them, in their order. */
export async function weighRelated(
	reads: RelatedReads,
	viewer: Viewer,
	proposals: readonly (LinkProposal | MembershipProposal)[],
	pickable: readonly string[],
	locale: Locale
): Promise<Proposal[]> {
	const links = proposals.filter(isLink);
	const weighed = [
		...(links.length > 0 ? await weighLinks(reads, viewer, links, pickable, locale) : []),
		...(await Promise.all(
			proposals
				.filter((one): one is MembershipProposal => !isLink(one))
				.map((one) => weighMembership(reads, viewer, one))
		))
	];
	const byKey = new Map(weighed.map((one) => [one.key, one]));
	return proposals.map((one) => byKey.get(one.key) ?? one);
}
