import { istMonthRange } from '@/lib/permissions';
import { isDate } from '@/lib/rules';

/** The from / to of a request; this month until valid dates are given. */
export function rangeOf(query: URLSearchParams) {
  const month = istMonthRange();
  const from = query.get('from');
  const to = query.get('to');
  return { from: from && isDate(from) ? from : month.from, to: to && isDate(to) ? to : month.to };
}
