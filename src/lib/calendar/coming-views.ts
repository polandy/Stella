/** The four views of Coming up, in the order of their strip (docs/dev/05 §5.4). */
export const COMING_VIEWS = ['all', 'gifts', 'todos', 'outings'] as const;

export type ComingView = (typeof COMING_VIEWS)[number];

const PATHS = { all: '/coming', gifts: '/gifts', todos: '/todos', outings: '/plans' } as const;

/** The page a view is. */
export const comingViewPath = (view: ComingView) => PATHS[view];
