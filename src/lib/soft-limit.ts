import 'server-only'
import { logger } from './logger'
import { checkRateLimit, type RateLimitOptions } from './rate-limit'

/** False once a limit is used up. An install without Redis is let through, and the log says so. */
export async function withinLimit(key: string, options: RateLimitOptions): Promise<boolean> {
  try {
    return (await checkRateLimit(key, options)).success
  } catch {
    logger.warn('Rate limit not checked: Redis is unavailable')
    return true
  }
}
