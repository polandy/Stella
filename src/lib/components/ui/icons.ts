import {
	Trash2,
	Upload,
	ArrowDown,
	ArrowRight,
	ArrowRightLeft,
	AtSign,
	Ban,
	Copy,
	Archive,
	Blend,
	BookmarkPlus,
	BookOpen,
	Briefcase,
	Cake,
	CalendarDays,
	Check,
	History,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ChevronUp,
	CircleDot,
	ClipboardList,
	CloudOff,
	CornerDownRight,
	DownloadCloud,
	Download,
	Ellipsis,
	Expand,
	ExternalLink,
	GraduationCap,
	EyeOff,
	ShoppingBag,
	Package,
	Fingerprint,
	Gift,
	Handshake,
	Hash,
	House,
	Image,
	Camera,
	CameraOff,
	KeyRound,
	Lightbulb,
	Link,
	ListTodo,
	ListFilter,
	Lock,
	LockOpen,
	LogOut,
	Megaphone,
	Maximize,
	Mail,
	MessageCircle,
	Minimize,
	MonitorSmartphone,
	Network,
	Pencil,
	Phone,
	Minus,
	Plus,
	Printer,
	Route,
	Search,
	RefreshCw,
	RotateCcw,
	ScanBarcode,
	RotateCcwSquare,
	RotateCwSquare,
	Settings,
	Shrink,
	SkipForward,
	Sparkles,
	SquarePen,
	StickyNote,
	Star,
	UserPlus,
	Users,
	UserRound,
	UserRoundPen,
	UsersRound,
	Video,
	TriangleAlert,
	Unlink,
	Waypoints,
	X
} from '@lucide/svelte';

// Lucide icons named for the job, not the glyph (docs/dev/05 §5.10); no dynamic lookup, so an unused icon is dropped by the bundler.

/** Every icon the interface may render, keyed by what it means here. */
export const ICONS = {
	// Navigation
	home: House,
	people: Users,
	circles: Blend,
	graph: Waypoints,
	search: Search,
	settings: Settings,
	import: Download,
	export: Upload,
	forward: ChevronRight,
	back: ChevronLeft,
	// Unfold a folded list and fold it again, e.g. a person's People card (docs/dev/05 §5.5).
	expand: ChevronDown,
	collapse: ChevronUp,
	signOut: LogOut,
	// Actions
	add: Plus,
	// A stepper's step down, beside `add` (docs/dev/02 §2.25.8).
	subtract: Minus,
	// A person added to the household — the top bar's quiet *Add person* (docs/dev/05 §5.4).
	addPerson: UserPlus,
	// The one Filter button over Home's stream (docs/dev/05 §5.5).
	filter: ListFilter,
	write: SquarePen,
	// Change a name where it is read, e.g. a circle's role heading (docs/dev/02 §2.4.2).
	rename: Pencil,
	journal: BookOpen,
	explore: Waypoints,
	// Its own glyph, as it sits next to "Open in the map" (docs/dev/02 §2.7).
	connectionPath: Route,
	photo: Image,
	camera: Camera,
	// The barcode scanner and a camera it may not use (docs/dev/02 §2.25.17).
	scan: ScanBarcode,
	cameraOff: CameraOff,
	// Type an @ or # for its list, in a moment's full-window view (docs/dev/02 §2.20).
	mention: AtSign,
	hashtag: Hash,
	remove: X,
	// Deleting a whole entry for good, where × reads as *close* (docs/dev/05 §5.10).
	trash: Trash2,
	// Graph canvas to the whole screen and back; a moment's form to the full window and back.
	enterFullscreen: Maximize,
	exitFullscreen: Minimize,
	// A phone's map preview grown inside its card and back (docs/dev/05 §5.5) — not full screen.
	enlargeMap: Expand,
	shrinkMap: Shrink,
	// Keep the graph's Filter-menu state under a name (docs/dev/02 §2.7).
	saveView: BookmarkPlus,
	more: Ellipsis,
	pinned: Star,
	archive: Archive,
	// People known by a first name only, to be tidied up (docs/dev/02 §2.2.3)
	tidy: UserRoundPen,
	// A credential a script signs in with (docs/dev/02 §2.16.1) — not `private`, which is about who sees a record.
	apiToken: KeyRound,
	// States
	private: Lock,
	// The private-entry veil (docs/dev/02 §2.10.1): everything shown for a while, the device's own
	// check before it, and blurring one entry again.
	unveiled: LockOpen,
	deviceUnlock: Fingerprint,
	veilAgain: EyeOff,
	// Forgetting device unlock: the passkey stays in the password manager, other devices keep theirs.
	passkey: KeyRound,
	otherDevices: MonitorSmartphone,
	// The network is gone, not the data (docs/dev/02 §2.18).
	offline: CloudOff,
	// Adding Stella to a home screen (docs/dev/02 §2.18) — not `import`, which is about data.
	install: DownloadCloud,
	// The member's own person (docs/dev/02 §2.1.3).
	self: UserRound,
	// A step already taken, on the first-run card (docs/dev/02 §2.22.3).
	done: Check,
	// Arranging people between a circle and its sub-circles (docs/dev/02 §2.4.2).
	arrange: ArrowRightLeft,
	// How the map lays its people out, the graph toolbar's Arrange menu on a phone (docs/dev/05 §5.8).
	mapLayout: Network,
	move: ArrowRight,
	copy: Copy,
	dropHere: ArrowDown,
	blocked: Ban,
	// What someone does and where (docs/dev/02 §2.2).
	work: Briefcase,
	// Leaving Stella for another app — *Open in Immich* (docs/dev/02 §2.24.3).
	openElsewhere: ExternalLink,
	// Undoing a link to another app's record, not deleting anything.
	unlink: Unlink,
	calendar: CalendarDays,
	shared: UsersRound,
	// A gift — given, received, or not given yet — and the shop page it may link to (docs/dev/02 §2.25).
	gift: Gift,
	idea: Lightbulb,
	// Bought and waiting to be handed over; kept from the person it is for (§2.25.9, §2.25.10).
	bought: ShoppingBag,
	// Where a bought gift waits to be handed over (§2.25.9).
	stored: Package,
	surprise: EyeOff,
	// A to-do on a person (docs/dev/02 §2.26).
	todo: ListTodo,
	// *On this day* — what the household wrote on today's date in earlier years (docs/dev/02 §2.12.1).
	memories: History,
	link: Link,
	// Interaction kinds (docs/dev/02 §2.6)
	met: Handshake,
	call: Phone,
	video: Video,
	message: MessageCircle,
	letter: Mail,
	other: CircleDot,
	// A sub-circle's row inside its parent's card (docs/dev/02 §2.4.2).
	subCircle: CornerDownRight,
	// The import review (docs/dev/02 §2.16): a card left out, and where card and person disagree.
	skip: SkipForward,
	conflict: TriangleAlert,
	sync: RefreshCw,
	// A person's brief, read before a visit, and printing it (docs/dev/02 §2.2.5).
	brief: ClipboardList,
	print: Printer,
	turnLeft: RotateCcwSquare,
	turnRight: RotateCwSquare,
	// Take a left-out suggestion again (docs/dev/02 §2.25.17).
	restore: RotateCcw,
	// What an update brought (docs/dev/09).
	whatsNew: Megaphone,
	// *Sort it out* (docs/dev/02 §2.28), and the fact it files as a note on a person.
	sparkle: Sparkles,
	note: StickyNote,
	// The person facts it proposes: a birthday, a school stage.
	birthday: Cake,
	school: GraduationCap
};

/** One of `ICONS`. */
export type IconName = keyof typeof ICONS;
