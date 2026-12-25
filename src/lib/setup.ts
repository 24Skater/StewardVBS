/**
 * First-launch setup utilities
 */
import "server-only";
import { prisma } from "./prisma";
import { unscopedPrisma } from "./prisma-unscoped";
import { logger } from "./logger";
import { rootDomain } from "./platform-domain";

/**
 * Check if this is a fresh install (no users in database)
 */
export async function isFirstLaunch(): Promise<boolean> {
  try {
    const userCount = await prisma.user.count();
    return userCount === 0;
  } catch (error) {
    // If database isn't ready, treat as first launch
    logger.error({ error }, "Error checking first launch status");
    return true;
  }
}

/**
 * Check if setup is required (no admin users)
 */
export async function needsSetup(): Promise<boolean> {
  // Hosted, churches and their owners come from the console, and the wizard
  // would hand one of them to whoever got there first.
  if (rootDomain() || process.env.PLATFORM_SERVICE_TOKEN) return false;

  try {
    // Counted across every church, not within one. Setup is a question about
    // the installation — "has anyone ever finished setting this up" — and on a
    // fresh install there is no church for a scoped count to belong to.
    const adminCount = await unscopedPrisma.membership.count({
      where: { role: "ADMIN" },
    });
    logger.info({ adminCount, needsSetup: adminCount === 0 }, '[Setup] Admin count checked');
    return adminCount === 0;
  } catch (error) {
    logger.error({ error }, "[Setup] Error checking setup status");
    // Don't assume setup is needed on error - this causes redirect loops
    // Instead, return false so users can at least access the site
    return false;
  }
}

