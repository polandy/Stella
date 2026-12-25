import type { KinTerm, KinVariant } from '../../kinship/kinship';
import type { ParentKind } from '../../relationships/parent-kinds';
// The renderer-agnostic graph model; the DB adapter feeds it through `GraphDataSource` with access scoping (docs/dev/04 §4.11).

/** A node is either a person (contact) or a circle / shared context (docs/dev/02 §2.4.2). */
export type NodeKind = 'person' | 'circle';

/** `relationship` is typed and coloured by `category`, `membership` ties a person to a circle, `kinship` is derived (docs/dev/02 §2.4.1). */
import type { RelationshipCategory } from '../../relationships/categories';

export type EdgeKind = 'relationship' | 'membership' | 'kinship';

export interface GraphNode {
	id: string;
	kind: NodeKind;
	label: string;
	/** Person only: deceased contacts are rendered subtly desaturated (docs/dev/05 §5.8). */
	deceased?: boolean;
	/** Person only: the avatar photo the node wears, when there is one (docs/dev/05 §5.8). */
	avatarPhotoId?: string | null;
	/** Person only: gendered role wording, so the tree says Father rather than Parent. */
	wording?: KinVariant;
	/** Person only: the first name a caption uses, else the full name. */
	shortName?: string;
	/** Private (docs/dev/03 §3.7): a family tree leaving the household carries it only when asked. */
	private?: true;
	/** Person only: the year they were born, where the whole year is on record. */
	born?: number;
	/** Person only: the year they died, where it is on record. */
	died?: number;
}

export interface GraphEdge {
	/** Stable identity used to deduplicate when neighbourhoods overlap during a merge. */
	id: string;
	source: string;
	target: string;
	kind: EdgeKind;
	/** Present for `relationship` edges; drives the category colour (docs/dev/05 §5.6). */
	category?: RelationshipCategory;
	/** Perspective-neutral label, e.g. "Mother", "via Ski Course", or a derived-kinship term. */
	label?: string;
	/** The relationship type's machine key, so a built-in label can be translated. */
	typeKey?: string;
	/** A derived edge's term and wording, translated at the edge, and whom it runs through, nearest the asking end first. */
	kin?: { term: KinTerm; variant: KinVariant; via?: string[] };
	/** `true` when the link is derived/inferred rather than stored (docs/dev/02 §2.4.1). */
	derived?: boolean;
	/** `true` when direction is meaningful (asymmetric relationship, source → target). */
	directed?: boolean;
	/** An entered link marked former (docs/dev/03 §3.3), drawn muted and dashed. */
	former?: true;
	/** A partnership a death ended (docs/dev/02 §2.4), drawn like a current one. */
	widowed?: true;
	/** A non-biological parent link's kind (docs/dev/02 §2.4), drawn as the line's stroke. */
	parentKind?: Exclude<ParentKind, 'biological'>;
}

export interface GraphModel {
	nodes: GraphNode[];
	edges: GraphEdge[];
}

/** One node, its adjacent nodes and the edges incident to it. */
export interface Neighborhood {
	center: GraphNode;
	nodes: GraphNode[];
	edges: GraphEdge[];
}

/** The builders' data port; `null` means missing or not visible, indistinguishable so existence is never revealed (docs/dev/03 §3.7). */
export interface GraphDataSource {
	neighborhood(nodeId: string): Promise<Neighborhood | null>;
}

/** Filter criteria for {@link applyFilters}. Omitted fields impose no constraint. */
export interface GraphFilters {
	/** Keep only edges of these kinds. */
	edgeKinds?: EdgeKind[];
	/** For `relationship` edges, keep only these categories (other kinds are unaffected). */
	categories?: RelationshipCategory[];
	/** Drop the links marked former (the Filter menu's *Former links* switch off). */
	hideFormer?: boolean;
	/** A node never dropped as an orphan — typically the ego centre. */
	keepNodeId?: string;
	/** Remove nodes left unreachable from `keepNodeId` (or edgeless when it's absent). Default true. */
	dropOrphans?: boolean;
}

/** Ordered shortest path between two nodes plus the sub-graph of exactly that chain. */
export interface ConnectionPath {
	/** Node ids from source to target, in order. */
	nodeIds: string[];
	model: GraphModel;
}
