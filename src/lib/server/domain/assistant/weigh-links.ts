import { groupsNamed, type Group } from '../../../assistant/memberships';
import {
	isLinkKind,
	type LinkKind,
	type MembershipKind,
	type Proposal
} from '../../../assistant/proposals';
import type { RecordedLink, RecordedTie } from '../../../assistant/relations';
import type { Viewer } from '../../access/visibility';
import type { CircleDirectoryReads } from '../circles/directory';
import type { CircleMembershipReads } from '../circles/memberships';
import type { ExclusionSource } from '../relationships/exclusions';
import type { RelationshipTypeRepository } from '../relationships/relationship-types';
import type { RelationshipView } from '../relationships/relationships';
import type { TagListReads } from '../tags/tag-lists';

// What a change to a link, a circle or a tag is weighed with (docs/dev/02 §2.28.12), all read as the member and nothing written.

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

const idsOf = (choice: Proposal['person'] | undefined) =>
	choice?.status === 'known'
		? [choice.id, ...(choice.candidateIds ?? [])]
		: (choice?.candidateIds ?? []);

type LinkProposal = Proposal & { kind: LinkKind };

/** Everyone's links and the family they make, for the browser to weigh any pair the member picks. */
async function weighLinks(
	reads: RelatedReads,
	viewer: Viewer,
	proposals: readonly LinkProposal[],
	pickable: readonly string[]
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
	const links = { ties: [...ties.values()], graph };
	return proposals.map((proposal) => ({ ...proposal, links }));
}

type MembershipProposal = Proposal & { kind: MembershipKind };

async function weighMembership(
	reads: RelatedReads,
	viewer: Viewer,
	proposal: MembershipProposal
): Promise<Proposal> {
	const isCircle = !proposal.kind.startsWith('tag');
	const all = isCircle
		? await reads.circles.listVisibleTo(viewer)
		: await reads.tags.listByHousehold(viewer.householdId);
	const groups = await Promise.all(
		groupsNamed(all, proposal.text).map(async ({ id, name }): Promise<Group> => {
			if (!isCircle)
				return {
					id,
					name,
					members: (await reads.tags.listContactsByTagVisibleTo(viewer, id)).map((one) => one.id)
				};
			const held = await reads.memberships.listMembersVisibleTo(viewer, id);
			const roles = Object.fromEntries(
				held.flatMap((one) => (one.role ? [[one.contactId, one.role] as const] : []))
			);
			return { id, name, members: held.map((one) => one.contactId), roles };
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
	pickable: readonly string[]
): Promise<Proposal[]> {
	const links = proposals.filter(isLink);
	const weighed = [
		...(links.length > 0 ? await weighLinks(reads, viewer, links, pickable) : []),
		...(await Promise.all(
			proposals
				.filter((one): one is MembershipProposal => !isLink(one))
				.map((one) => weighMembership(reads, viewer, one))
		))
	];
	const byKey = new Map(weighed.map((one) => [one.key, one]));
	return proposals.map((one) => byKey.get(one.key) ?? one);
}
