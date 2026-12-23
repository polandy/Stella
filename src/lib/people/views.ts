/** The three views of People, in the order of their strip (docs/dev/05 §5.4). */
export const PEOPLE_VIEWS = ['list', 'circles', 'map'] as const;

export type PeopleView = (typeof PEOPLE_VIEWS)[number];

const PATHS = { list: '/contacts', circles: '/circles', map: '/graph' } as const;

export const peopleViewPath = (view: PeopleView) => PATHS[view];
