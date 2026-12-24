/** The kinds of place a restaurant picks when it registers (and can change in Counter → Shop settings). */
export const PLACE_TYPES = ["Restaurant", "Cafe", "Bakery & sweets", "Fast food / Quick service", "Bar & lounge", "Cloud kitchen", "Food court stall", "Other"] as const;

export type PlaceType = (typeof PLACE_TYPES)[number];
