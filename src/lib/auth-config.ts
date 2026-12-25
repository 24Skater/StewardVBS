/**
 * NextAuth configuration
 * Separated from route handler to comply with Next.js route export requirements
 */
import "server-only";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { logger } from "@/lib/logger";
import EmailProvider from "next-auth/providers/email";
import GoogleProvider from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import Auth0Provider from "next-auth/providers/auth0";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { roleInCurrentOrg } from "@/lib/membership";
import { redirectTarget, sendMagicLink } from "@/lib/magic-link";
import { joinFromInvitation, mayComeIn } from "@/lib/join-church";
import { isForeignLogin, wasLinkedWithAddress } from "@/lib/linked-login";
import { mailErrorFields } from "@/lib/mail";
import { UserRole, SESSION_MAX_AGE_SEC, SESSION_UPDATE_AGE_SEC } from "@/lib/constants";
import { isAccountLocked, getLockoutRemaining, recordLoginAttempt } from "@/lib/auth-lockout";
import {
  decideSsoSignIn,
  isLocalPasswordLoginAllowed,
  isOneMicrosoftTenant,
  ssoConfig,
  type SsoProfileClaims,
} from "@/lib/sso";

/**
 * Single sign-on, when this deployment has been given one.
 *
 * Read once here rather than at each use, so the provider list and the sign-in
 * callback can never disagree about whether SSO exists.
 */
const sso = ssoConfig();

/**
 * PKCE, and a nonce as well: PKCE protects only where the provider enforces it,
 * while the nonce is checked here, against the ID token.
 */
const CHECKS: ("pkce" | "nonce")[] = ["pkce", "nonce"];

const INVITATION_NEEDED_PATH = "/auth/invitation-needed";

/**
 * Email and password.
 *
 * Extracted from the provider list so it can be left out by configuration
 * without the list becoming unreadable. It is present unless somebody
 * deliberately turns it off, and `password` is never dropped either.
 */
const credentialsProvider = CredentialsProvider({
    name: "credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      if (!credentials?.email || !credentials?.password) {
        throw new Error("Email and password required");
      }

      const email = (credentials.email as string).toLowerCase();
      const password = credentials.password as string;

      // Enforce account lockout before attempting auth
      if (await isAccountLocked(email)) {
        const remaining = await getLockoutRemaining(email);
        await recordLoginAttempt(email, false);
        throw new Error(
          `Account locked due to too many failed attempts. Please try again in ${Math.ceil((remaining || 0) / 60)} minutes.`
        );
      }

      const user = await prisma.user.findUnique({
        where: { email },
      });

      if (!user || !user.password) {
        await recordLoginAttempt(email, false);
        throw new Error("Invalid email or password");
      }

      const isValid = await bcrypt.compare(password, user.password);
      if (!isValid) {
        await recordLoginAttempt(email, false);
        throw new Error("Invalid email or password");
      }

      // The role belongs to the church this sign-in is for, not to the
      // login. Someone with no membership here is not signing in here, even
      // with the right password — that is what stops a volunteer at one
      // church reaching another church's VBS on the strength of one account.
      const role = await roleInCurrentOrg(user.id);
      if (!role) {
        await recordLoginAttempt(email, false);
        throw new Error("Invalid email or password");
      }

      await recordLoginAttempt(email, true);
      return {
        id: user.id,
        email: user.email,
        name: user.name,
        role,
      };
    },
});

/**
 * Accepts a waiting invitation once a sign-in has succeeded. The signIn callback
 * is too early: it also runs while a link is merely being asked for.
 */
async function acceptAtSignIn(user: any, account: any, profile?: any): Promise<void> {
  if (!user.email || account.provider === "credentials") return;
  if (account.provider === "microsoft-entra-id" && !isOneMicrosoftTenant()) return;
  if (isForeignLogin(user, profile)) return;
  try {
    await joinFromInvitation(user.email);
  } catch (error) {
    logger.error(mailErrorFields(error), "Could not accept an invitation at sign-in");
  }
}

export const authOptions = {
  adapter: PrismaAdapter(prisma) as any,
  trustHost: true,
  providers: [
    // Google OAuth Provider (optional - only enabled if credentials are configured)
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            checks: CHECKS,
          }),
        ]
      : []),
    // Microsoft Entra ID Provider (optional - only enabled if credentials are configured)
    ...(process.env.AZURE_AD_CLIENT_ID && process.env.AZURE_AD_CLIENT_SECRET
      ? [
          MicrosoftEntraID({
            clientId: process.env.AZURE_AD_CLIENT_ID,
            clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
            checks: CHECKS,
            issuer: process.env.AZURE_AD_TENANT_ID
              ? `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}/v2.0`
              : "https://login.microsoftonline.com/common/v2.0",
          }),
        ]
      : []),
    // Single sign-on (optional - one identity provider across the Steward
    // applications). Absent configuration means an absent provider, not a
    // broken one: a church running VBS on its own server never needs this.
    ...(sso
      ? [
          Auth0Provider({
            issuer: sso.issuer,
            clientId: sso.clientId,
            clientSecret: sso.clientSecret,
            checks: CHECKS,
            // Linking by address is safe here *only* because signIn below
            // refuses any profile whose address the provider has not verified.
            // Removing that check without also removing this flag would let
            // anyone who can assert an address take over the account that
            // already owns it.
            allowDangerousEmailAccountLinking: true,
          }),
        ]
      : []),
    // Email and password, unless deliberately turned off.
    ...(isLocalPasswordLoginAllowed() ? [credentialsProvider] : []),
    // Email Provider (Magic Links)
    EmailProvider({
      // Required by the provider and never used: lib/magic-link.ts does the sending.
      server: { host: "localhost" },
      sendVerificationRequest: ({ identifier, url }) => sendMagicLink(identifier, url),
    }),
  ],
  pages: {
    signIn: "/auth/signin",
    verifyRequest: "/auth/verify",
    error: "/auth/error",
  },
  callbacks: {
    redirect: redirectTarget,
    async signIn(params: any) {
      const { user, email, account, profile } = params;

      // Single sign-on is the one path that can land on an account which
      // already exists, by matching an address. Everything after that match
      // trusts the identity provider's word that the address belongs to
      // whoever is holding it, so refuse when it has not said so — before the
      // joining in the jwt callback could hand out a membership on that basis.
      if (account?.provider === "auth0" || account?.provider === "google") {
        const decision = decideSsoSignIn(profile as SsoProfileClaims | undefined);
        if (!decision.ok) {
          logger.warn({ reason: decision.reason }, "Refused a single sign-on attempt");
          return false;
        }
      }

      if (isForeignLogin(user, profile) && !(await wasLinkedWithAddress(account, user.email))) {
        logger.warn("Refused a provider login linked to an account with another address");
        return false;
      }

      // Not while a link is only being asked for: that answer is the same for
      // every address. Passwords are checked for membership in authorize().
      if (!email?.verificationRequest && account && account.provider !== "credentials") {
        if (!(await mayComeIn(user.email, account))) return INVITATION_NEEDED_PATH;
      }

      // Magic link lockout check
      if (email?.verificationRequest && user.email) {
        if (await isAccountLocked(user.email)) {
          const remaining = await getLockoutRemaining(user.email);
          await recordLoginAttempt(user.email, false);
          throw new Error(
            `Account locked due to too many failed attempts. Please try again in ${Math.ceil((remaining || 0) / 60)} minutes.`
          );
        }
      }

      if (user.email) {
        const dbUser = await prisma.user.findUnique({
          where: { email: user.email },
          select: { id: true, emailVerified: true },
        });

        if (dbUser?.emailVerified) {
          await recordLoginAttempt(user.email, true);
        }

        // Require email verification for new users
        // Enforce email verification in production for credentials sign-in
        // OAuth providers (Google, Microsoft) verify email on their side
        if (dbUser && !dbUser.emailVerified && account?.provider === 'credentials') {
          if (process.env.NODE_ENV === 'production') {
            return false
          }
        }
      }

      return true;
    },
    async jwt({ token, user, account, profile }: any) {
      // First: joining can end the account's earlier sessions, and this one has
      // to be made with what the account is afterwards.
      if (user && account) await acceptAtSignIn(user, account, profile);

      if (user) {
        token.id = user.id;
        token.email = user.email;
        token.name = user.name;
        token.role = user.role;
        // Fetch sessionVersion to detect role/password changes
        const dbUser = await prisma.user.findUnique({
          where: { id: user.id },
          select: { sessionVersion: true },
        });
        token.sessionVersion = dbUser?.sessionVersion ?? 1;
      }

      // For OAuth/email providers, fetch role from database
      if (account && account.provider !== "credentials" && token.email) {
        const dbUser = await prisma.user.findUnique({
          where: { email: token.email },
          select: { id: true, sessionVersion: true },
        });
        if (dbUser) {
          token.id = dbUser.id;
          token.role = await roleInCurrentOrg(dbUser.id);
          token.sessionVersion = dbUser.sessionVersion;
        }
      }

      return token;
    },
    async session({ session, token }: any) {
      if (token && session.user) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id },
          select: { sessionVersion: true },
        });
        if (!dbUser || dbUser.sessionVersion !== token.sessionVersion) {
          // Token is stale — reject the session
          return { ...session, user: null, expires: new Date(0).toISOString() };
        }

        // Re-derived every request, against the church this request is for. A
        // session minted on one church's host and replayed against another
        // finds no membership and is rejected rather than quietly downgraded.
        const role = await roleInCurrentOrg(token.id);
        if (!role) {
          return { ...session, user: null, noMembership: true, expires: new Date(0).toISOString() };
        }

        session.user.id = token.id;
        session.user.role = role;
      }
      return session;
    },
  },
  session: {
    strategy: "jwt" as const,
    maxAge: SESSION_MAX_AGE_SEC,
    updateAge: SESSION_UPDATE_AGE_SEC,
  },
  secret: process.env.NEXTAUTH_SECRET,
};
