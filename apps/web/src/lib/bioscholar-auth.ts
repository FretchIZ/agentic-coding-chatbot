/**
 * Server-side authentication, cryptographic password hashing (scrypt),
 * SHA-256 hashed session tokens, expiration, and HttpOnly cookie helpers.
 */

import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import type { BioScholarStore, StoredSession, StoredUser } from './bioscholar-store.ts';

export const SESSION_COOKIE_NAME = 'bioscholar_session';
export const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getSigningSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.VERCEL_PROJECT_ID ||
    'nesteir-dev-session-signing-key'
  );
}

function signStatelessSession(payload: {
  userId: string;
  email: string;
  name: string | null;
  role: 'USER' | 'ADMIN';
  exp: number;
  nonce: string;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSigningSecret()).update(encoded).digest('hex');
  return `v1.${encoded}.${sig}`;
}

function verifyStatelessSession(
  rawToken: string,
  now: Date,
): { user: Omit<StoredUser, 'passwordHash'>; expiresAt: string } | null {
  const parts = rawToken.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const [, encoded, sig] = parts;
  const expectedSig = createHmac('sha256', getSigningSecret()).update(encoded).digest('hex');
  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expectedSig, 'hex');
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed?.userId || !parsed?.email || typeof parsed?.exp !== 'number') return null;
    if (parsed.exp <= now.getTime()) return null;
    return {
      user: {
        id: String(parsed.userId),
        email: String(parsed.email),
        name: parsed.name ?? null,
        role: parsed.role === 'ADMIN' ? 'ADMIN' : 'USER',
        createdAt: new Date(parsed.exp - DEFAULT_SESSION_TTL_MS).toISOString(),
      },
      expiresAt: new Date(parsed.exp).toISOString(),
    };
  } catch {
    return null;
  }
}

export function validateRegistrationInput(email: string, password: string): string | null {
  if (!email || !EMAIL_RE.test(email.trim())) {
    return 'Please provide a valid email address.';
  }
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be at most 128 characters long.';
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = scryptSync(password, salt, expectedBuf.length);
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function generateRawSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export function hashSessionToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function buildSessionCookie(rawToken: string, expiresAt: Date): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${rawToken}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secure}`;
}

export function buildClearSessionCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function extractRawTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieHeader = req.headers.get('cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SESSION_COOKIE_NAME) {
      return rest.join('=').trim() || null;
    }
  }
  return null;
}

export async function registerUser(
  store: BioScholarStore,
  input: { email: string; password: string; name?: string | null },
  ttlMs: number = DEFAULT_SESSION_TTL_MS,
): Promise<{ user: Omit<StoredUser, 'passwordHash'>; rawToken: string; expiresAt: Date }> {
  const validationError = validateRegistrationInput(input.email, input.password);
  if (validationError) throw new Error(`INVALID_INPUT:${validationError}`);

  const passwordHash = hashPassword(input.password);
  const user = await store.createUser({
    email: input.email.trim().toLowerCase(),
    name: input.name?.trim() || null,
    passwordHash,
  });

  const expiresAt = new Date(Date.now() + ttlMs);
  const rawToken = signStatelessSession({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    exp: expiresAt.getTime(),
    nonce: randomBytes(12).toString('hex'),
  });
  await store.createSession({
    userId: user.id,
    tokenHash: hashSessionToken(rawToken),
    expiresAt,
  });

  const { passwordHash: _ignored, ...safeUser } = user;
  return { user: safeUser, rawToken, expiresAt };
}

export async function loginUser(
  store: BioScholarStore,
  input: { email: string; password: string },
  ttlMs: number = DEFAULT_SESSION_TTL_MS,
): Promise<{ user: Omit<StoredUser, 'passwordHash'>; rawToken: string; expiresAt: Date } | null> {
  if (!input.email || !input.password) return null;
  const user = await store.findUserByEmail(input.email);
  if (!user || !verifyPassword(input.password, user.passwordHash)) return null;

  const expiresAt = new Date(Date.now() + ttlMs);
  const rawToken = signStatelessSession({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    exp: expiresAt.getTime(),
    nonce: randomBytes(12).toString('hex'),
  });
  await store.createSession({
    userId: user.id,
    tokenHash: hashSessionToken(rawToken),
    expiresAt,
  });

  const { passwordHash: _ignored, ...safeUser } = user;
  return { user: safeUser, rawToken, expiresAt };
}

const revokedTokenHashes = new Set<string>();

export async function authenticateToken(
  store: BioScholarStore,
  rawToken: string | null,
  now: Date = new Date(),
): Promise<{ user: Omit<StoredUser, 'passwordHash'>; session: StoredSession } | null> {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  if (revokedTokenHashes.has(tokenHash)) return null;

  const session = await store.findSessionByTokenHash(tokenHash);
  if (session) {
    if (new Date(session.expiresAt).getTime() <= now.getTime()) {
      await store.deleteSessionByTokenHash(tokenHash);
      return null;
    }
    const user = await store.findUserById(session.userId);
    if (!user) return null;
    const { passwordHash: _ignored, ...safeUser } = user;
    return { user: safeUser, session };
  }

  // Cross-container serverless fallback when DATABASE_URL is not configured
  if (!process.env.DATABASE_URL) {
    const verified = verifyStatelessSession(rawToken, now);
    if (verified) {
      return {
        user: verified.user,
        session: {
          id: `stateless_${tokenHash.slice(0, 10)}`,
          userId: verified.user.id,
          tokenHash,
          expiresAt: verified.expiresAt,
          createdAt: verified.user.createdAt,
        },
      };
    }
  }

  return null;
}

export async function authenticateRequest(
  store: BioScholarStore,
  req: Request,
): Promise<{ user: Omit<StoredUser, 'passwordHash'>; session: StoredSession } | null> {
  const rawToken = extractRawTokenFromRequest(req);
  return authenticateToken(store, rawToken);
}

export async function logoutToken(store: BioScholarStore, rawToken: string | null): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  revokedTokenHashes.add(tokenHash);
  await store.deleteSessionByTokenHash(tokenHash);
}
