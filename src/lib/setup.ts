/**
 * First-launch setup utilities
 */
import "server-only";
import { prisma } from "./prisma";
import { unscopedPrisma } from "./prisma-unscoped";
import { logger } from "./logger";
import { hostedBy } from "./platform-domain";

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

/** Counted across every church: it is a question about the installation. */
const administrators = () => unscopedPrisma.membership.count({ where: { role: "ADMIN" } });

let saidWhyClosed = false;

/** Once: an operator with no administrator needs to know why there is no wizard. */
async function sayWhyClosed(variable: string) {
  if (saidWhyClosed) return;
  const admins = await administrators().catch(() => null);
  if (admins === null) return;
  saidWhyClosed = true;
  if (admins === 0) {
    logger.warn(`[Setup] /setup is closed because ${variable} is set: administrators come from the console`);
  }
}

/**
 * Check if setup is required (no admin users)
 */
export async function needsSetup(): Promise<boolean> {
  // Hosted, the wizard would hand a church to whoever got there first.
  const variable = hostedBy();
  if (variable) {
    await sayWhyClosed(variable);
    return false;
  }

  try {
    const adminCount = await administrators();
    logger.info({ adminCount, needsSetup: adminCount === 0 }, '[Setup] Admin count checked');
    return adminCount === 0;
  } catch (error) {
    logger.error({ error }, "[Setup] Error checking setup status");
    // Don't assume setup is needed on error - this causes redirect loops
    // Instead, return false so users can at least access the site
    return false;
  }
}

