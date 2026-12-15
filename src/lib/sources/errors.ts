export class SourceRateLimited extends Error {
  constructor(public retryAfterSec: number) {
    super(`Literature sources are rate limiting us; retry in ${retryAfterSec}s`);
  }
}
