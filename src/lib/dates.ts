/** The factory works on India time; dates are stored as instants. */

/** Today's date in India, yyyy-mm-dd. */
export const istToday = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

export const dayStart = (day: string) => new Date(`${day}T00:00:00+05:30`);
export const dayEnd = (day: string) => new Date(`${day}T23:59:59.999+05:30`);
