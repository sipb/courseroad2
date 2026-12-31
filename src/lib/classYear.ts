/**
 * Class year from MIT's directory, for accounts with no year in FireRoad.
 * cgi-bin/people.py holds the People API credentials and answers
 * `{ year }`, 0-based, for undergraduates only.
 */

import { YEAR_NAMES } from "./offering";

/** From the origin root, so /dev shares the one deployed script. */
const PEOPLE_URL = "/cgi-bin/people.py";
const LOOKUP_TIMEOUT_MS = 10_000;

/** The 0-based class year; undefined if unknown or the lookup fails. */
export async function fetchClassYear(
  academicID: string | undefined,
): Promise<number | undefined> {
  // FireRoad makes up a @fireroad.mit.edu address for accounts without one.
  const kerb = /^([^@]+)@mit\.edu$/i.exec(academicID ?? "")?.[1];
  if (kerb === undefined) {
    return undefined;
  }
  try {
    const res = await fetch(`${PEOPLE_URL}?kerb=${encodeURIComponent(kerb)}`, {
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    if (!res.ok) {
      return undefined;
    }
    const year = ((await res.json()) as { year?: unknown } | null)?.year;
    return typeof year === "number" &&
      Number.isInteger(year) &&
      year >= 0 &&
      year < YEAR_NAMES.length
      ? year
      : undefined;
  } catch {
    // Offline, timed out, or not JSON (the dev server answers with the page).
    return undefined;
  }
}
