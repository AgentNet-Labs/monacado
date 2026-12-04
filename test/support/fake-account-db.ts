/**
 * SEC-1 — a minimal in-memory stand-in for the slice of Prisma the auth routes
 * touch on their RESPONSE path (account create / lookup, session create).
 *
 * It exists so the route-level SEC-1 properties — admission order, containment,
 * uniform answers, and above all *what work happens before the response* — are
 * provable without MySQL. It records every call in order, which is what the
 * timing tests assert on. It is not a database: the DB-backed suites remain the
 * proof of persistence behaviour.
 */

export interface FakeAccountRow {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  normalizedEmail: string;
  passwordHash: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  emailVerifiedAt: Date | null;
  emailVerifiedVia: string | null;
}

export interface FakeAccountDb {
  calls: string[];
  accounts: Map<string, FakeAccountRow>;
  sessions: Array<Record<string, unknown>>;
  account: {
    create(args: { data: Omit<FakeAccountRow, "updatedAt"> }): Promise<FakeAccountRow>;
    findUnique(args: { where: { id?: string; normalizedEmail?: string } }): Promise<FakeAccountRow | null>;
  };
  accountSession: {
    create(args: { data: Record<string, unknown> }): Promise<Record<string, unknown>>;
  };
}

export function createFakeAccountDb(): FakeAccountDb {
  const accounts = new Map<string, FakeAccountRow>();
  const sessions: Array<Record<string, unknown>> = [];
  const calls: string[] = [];
  return {
    calls,
    accounts,
    sessions,
    account: {
      async create({ data }) {
        calls.push("account.create");
        for (const row of accounts.values()) {
          if (row.normalizedEmail === data.normalizedEmail) {
            throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
          }
        }
        const row = { ...data, updatedAt: data.createdAt } as FakeAccountRow;
        accounts.set(row.id, row);
        return row;
      },
      async findUnique({ where }) {
        calls.push("account.findUnique");
        for (const row of accounts.values()) {
          if (where.id !== undefined && row.id === where.id) return row;
          if (where.normalizedEmail !== undefined && row.normalizedEmail === where.normalizedEmail) return row;
        }
        return null;
      },
    },
    accountSession: {
      async create({ data }) {
        calls.push("accountSession.create");
        sessions.push(data);
        return { ...data, revokedAt: null, lastSeenAt: null };
      },
    },
  };
}
