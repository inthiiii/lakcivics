// Real-world evidence for the landing page, filled in by the team from the Google Forms poll.
// Leave a value as null until it's counted: the page then says the poll is still running.
// No estimates here — the master plan allows only poll or benchmark numbers.

export type PollQuote = {
  /** First name only, with the person's written consent. */
  name: string;
  quote: string;
};

export const POLL: {
  responses: number | null;
  /** Average number of trips per passport or NIC application. */
  avgTrips: number | null;
  /** Share (0–1) of people who made at least one wasted trip. */
  wastedShare: number | null;
  quotes: PollQuote[];
} = {
  responses: null,
  avgTrips: null,
  wastedShare: null,
  quotes: [],
};

export const REPO_URL = "https://github.com/inthiiii/lakcivics";
