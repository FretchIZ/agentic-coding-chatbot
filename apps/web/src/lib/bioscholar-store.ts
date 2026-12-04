/**
 * BioScholar AI storage layer with strict server-side user ownership enforcement.
 * Uses Prisma/PostgreSQL when DATABASE_URL is configured; falls back to an
 * in-memory store with identical ownership and expiration semantics when no DB is configured.
 */

import { randomBytes } from 'crypto';

export interface StoredUser {
  id: string;
  email: string;
  name: string | null;
  passwordHash: string;
  role: 'USER' | 'ADMIN';
  createdAt: string;
}

export interface StoredSession {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface CitationMetadata {
  pmid?: string;
  doi?: string;
  title: string;
  authors: string;
  journal: string;
  year: number | null;
  publicationType: 'primary_research' | 'review' | 'other';
  url: string;
  retracted: boolean;
}

export interface StoredMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: CitationMetadata[];
  uncertaintyNote?: string;
  createdAt: string;
}

export interface StoredConversation {
  id: string;
  userId: string;
  title: string;
  messages: StoredMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface BioScholarStore {
  createUser(input: { email: string; name?: string | null; passwordHash: string; role?: 'USER' | 'ADMIN' }): Promise<StoredUser>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<StoredUser | null>;

  createSession(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<StoredSession>;
  findSessionByTokenHash(tokenHash: string): Promise<StoredSession | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;

  listConversationsForUser(userId: string): Promise<StoredConversation[]>;
  createConversation(userId: string, title: string): Promise<StoredConversation>;
  getConversationForUser(conversationId: string, userId: string): Promise<StoredConversation | null>;
  updateConversationTitleForUser(conversationId: string, userId: string, title: string): Promise<boolean>;
  deleteConversationForUser(conversationId: string, userId: string): Promise<boolean>;
  appendMessageForUser(
    conversationId: string,
    userId: string,
    msg: { role: 'user' | 'assistant'; content: string; citations?: CitationMetadata[]; uncertaintyNote?: string },
  ): Promise<StoredMessage | null>;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${randomBytes(6).toString('hex')}`;
}

export class MemoryBioScholarStore implements BioScholarStore {
  private usersById = new Map<string, StoredUser>();
  private usersByEmail = new Map<string, StoredUser>();
  private sessionsByHash = new Map<string, StoredSession>();
  private conversationsById = new Map<string, StoredConversation>();

  async createUser(input: { email: string; name?: string | null; passwordHash: string; role?: 'USER' | 'ADMIN' }): Promise<StoredUser> {
    const email = input.email.trim().toLowerCase();
    if (this.usersByEmail.has(email)) {
      throw new Error('EMAIL_EXISTS');
    }
    const user: StoredUser = {
      id: makeId('usr'),
      email,
      name: input.name ?? null,
      passwordHash: input.passwordHash,
      role: input.role ?? 'USER',
      createdAt: new Date().toISOString(),
    };
    this.usersById.set(user.id, user);
    this.usersByEmail.set(email, user);
    return user;
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    return this.usersByEmail.get(email.trim().toLowerCase()) ?? null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    return this.usersById.get(id) ?? null;
  }

  async createSession(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<StoredSession> {
    const session: StoredSession = {
      id: makeId('ses'),
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt.toISOString(),
      createdAt: new Date().toISOString(),
    };
    this.sessionsByHash.set(input.tokenHash, session);
    return session;
  }

  async findSessionByTokenHash(tokenHash: string): Promise<StoredSession | null> {
    return this.sessionsByHash.get(tokenHash) ?? null;
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<void> {
    this.sessionsByHash.delete(tokenHash);
  }

  async listConversationsForUser(userId: string): Promise<StoredConversation[]> {
    return Array.from(this.conversationsById.values())
      .filter((c) => c.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => ({ ...c, messages: [] }));
  }

  async createConversation(userId: string, title: string): Promise<StoredConversation> {
    const now = new Date().toISOString();
    const conv: StoredConversation = {
      id: makeId('conv'),
      userId,
      title: title.trim() || 'New Biology Session',
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    this.conversationsById.set(conv.id, conv);
    return { ...conv, messages: [] };
  }

  async getConversationForUser(conversationId: string, userId: string): Promise<StoredConversation | null> {
    const conv = this.conversationsById.get(conversationId);
    if (!conv || conv.userId !== userId) return null;
    return { ...conv, messages: [...conv.messages] };
  }

  /**
   * Hydrates an existing conversation ID on a fresh serverless container when
   * DATABASE_URL is not configured. Never overwrites a conversation owned by another user.
   */
  hydrateStatelessConversation(conversationId: string, userId: string, title?: string): void {
    if (!conversationId || this.conversationsById.has(conversationId)) return;
    const now = new Date().toISOString();
    this.conversationsById.set(conversationId, {
      id: conversationId,
      userId,
      title: title?.trim() || 'Biology Session',
      messages: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  async updateConversationTitleForUser(conversationId: string, userId: string, title: string): Promise<boolean> {
    const conv = this.conversationsById.get(conversationId);
    if (!conv || conv.userId !== userId) return false;
    conv.title = title.trim() || conv.title;
    conv.updatedAt = new Date().toISOString();
    return true;
  }

  async deleteConversationForUser(conversationId: string, userId: string): Promise<boolean> {
    const conv = this.conversationsById.get(conversationId);
    if (!conv || conv.userId !== userId) return false;
    this.conversationsById.delete(conversationId);
    return true;
  }

  async appendMessageForUser(
    conversationId: string,
    userId: string,
    msg: { role: 'user' | 'assistant'; content: string; citations?: CitationMetadata[]; uncertaintyNote?: string },
  ): Promise<StoredMessage | null> {
    const conv = this.conversationsById.get(conversationId);
    if (!conv || conv.userId !== userId) return null;
    const now = new Date().toISOString();
    const stored: StoredMessage = {
      id: makeId('msg'),
      conversationId,
      role: msg.role,
      content: msg.content,
      citations: msg.citations,
      uncertaintyNote: msg.uncertaintyNote,
      createdAt: now,
    };
    conv.messages.push(stored);
    conv.updatedAt = now;
    return stored;
  }
}

export class PrismaBioScholarStore implements BioScholarStore {
  private async prisma() {
    const mod = await import('@codeagent/database');
    return mod.getPrisma();
  }

  async createUser(input: { email: string; name?: string | null; passwordHash: string; role?: 'USER' | 'ADMIN' }): Promise<StoredUser> {
    const p = await this.prisma();
    const email = input.email.trim().toLowerCase();
    const existing = await p.user.findUnique({ where: { email } });
    if (existing) throw new Error('EMAIL_EXISTS');
    const u = await p.user.create({
      data: {
        email,
        name: input.name ?? null,
        passwordHash: input.passwordHash,
        role: input.role ?? 'USER',
      },
    });
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      passwordHash: u.passwordHash || '',
      role: u.role === 'ADMIN' ? 'ADMIN' : 'USER',
      createdAt: u.createdAt.toISOString(),
    };
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const p = await this.prisma();
    const u = await p.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!u || !u.passwordHash) return null;
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      passwordHash: u.passwordHash,
      role: u.role === 'ADMIN' ? 'ADMIN' : 'USER',
      createdAt: u.createdAt.toISOString(),
    };
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const p = await this.prisma();
    const u = await p.user.findUnique({ where: { id } });
    if (!u) return null;
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      passwordHash: u.passwordHash || '',
      role: u.role === 'ADMIN' ? 'ADMIN' : 'USER',
      createdAt: u.createdAt.toISOString(),
    };
  }

  async createSession(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<StoredSession> {
    const p = await this.prisma();
    const s = await p.session.create({
      data: { userId: input.userId, token: input.tokenHash, expiresAt: input.expiresAt },
    });
    return {
      id: s.id,
      userId: s.userId,
      tokenHash: s.token,
      expiresAt: s.expiresAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
    };
  }

  async findSessionByTokenHash(tokenHash: string): Promise<StoredSession | null> {
    const p = await this.prisma();
    const s = await p.session.findUnique({ where: { token: tokenHash } });
    if (!s) return null;
    return {
      id: s.id,
      userId: s.userId,
      tokenHash: s.token,
      expiresAt: s.expiresAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
    };
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<void> {
    const p = await this.prisma();
    await p.session.deleteMany({ where: { token: tokenHash } });
  }

  async listConversationsForUser(userId: string): Promise<StoredConversation[]> {
    const p = await this.prisma();
    const chats = await p.chat.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
    return chats.map((c: any) => ({
      id: c.id,
      userId: c.userId || userId,
      title: c.title,
      messages: [],
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  async createConversation(userId: string, title: string): Promise<StoredConversation> {
    const p = await this.prisma();
    const c = await p.chat.create({
      data: { userId, title: title.trim() || 'New Biology Session', visibility: 'PRIVATE' },
    });
    return {
      id: c.id,
      userId,
      title: c.title,
      messages: [],
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    };
  }

  async getConversationForUser(conversationId: string, userId: string): Promise<StoredConversation | null> {
    const p = await this.prisma();
    const c = await p.chat.findFirst({
      where: { id: conversationId, userId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!c) return null;
    return {
      id: c.id,
      userId,
      title: c.title,
      messages: c.messages.map((m: any) => ({
        id: m.id,
        conversationId: c.id,
        role: m.role === 'USER' ? 'user' : 'assistant',
        content: m.content,
        citations: m.metadata?.citations,
        uncertaintyNote: m.metadata?.uncertaintyNote,
        createdAt: m.createdAt.toISOString(),
      })),
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    };
  }

  async updateConversationTitleForUser(conversationId: string, userId: string, title: string): Promise<boolean> {
    const p = await this.prisma();
    const res = await p.chat.updateMany({
      where: { id: conversationId, userId },
      data: { title: title.trim() },
    });
    return res.count > 0;
  }

  async deleteConversationForUser(conversationId: string, userId: string): Promise<boolean> {
    const p = await this.prisma();
    const res = await p.chat.deleteMany({ where: { id: conversationId, userId } });
    return res.count > 0;
  }

  async appendMessageForUser(
    conversationId: string,
    userId: string,
    msg: { role: 'user' | 'assistant'; content: string; citations?: CitationMetadata[]; uncertaintyNote?: string },
  ): Promise<StoredMessage | null> {
    const p = await this.prisma();
    const ownerCheck = await p.chat.findFirst({ where: { id: conversationId, userId }, select: { id: true } });
    if (!ownerCheck) return null;
    const created = await p.message.create({
      data: {
        chatId: conversationId,
        role: msg.role === 'user' ? 'USER' : 'ASSISTANT',
        content: msg.content,
        metadata: msg.citations || msg.uncertaintyNote
          ? (JSON.parse(
              JSON.stringify({
                citations: msg.citations ?? [],
                uncertaintyNote: msg.uncertaintyNote ?? null,
              }),
            ) as Record<string, never>)
          : undefined,
      },
    });
    await p.chat.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
    return {
      id: created.id,
      conversationId,
      role: msg.role,
      content: created.content,
      citations: msg.citations,
      uncertaintyNote: msg.uncertaintyNote,
      createdAt: created.createdAt.toISOString(),
    };
  }
}

const globalForStore = globalThis as unknown as { __bioScholarMemoryStore?: MemoryBioScholarStore };

export function getBioScholarStore(): BioScholarStore {
  if (process.env.DATABASE_URL) {
    return new PrismaBioScholarStore();
  }
  if (!globalForStore.__bioScholarMemoryStore) {
    globalForStore.__bioScholarMemoryStore = new MemoryBioScholarStore();
  }
  return globalForStore.__bioScholarMemoryStore;
}
