export class SourceRateLimited extends Error {
  constructor(public retryAfterSec: number) {
    super(`Literature sources are rate limiting us; retry in ${retryAfterSec}s`);
  }
}

/** The source is down, too slow or refuses us. Says nothing about whether papers exist. */
export class SourceUnavailable extends Error {}
