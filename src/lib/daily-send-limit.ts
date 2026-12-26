import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { getRedis } from "@/lib/redis";
import { isMissingSendLedgerTableError, warnMissingSendLedgerTable } from "@/lib/send-ledger-table";

export const ROLLING_WINDOW_MS = 24 * 60 * 60 * 1000;
const RESERVATION_PREFIX = "gmail-daily-send-window";

export type DailySendLimitScope = {
  userId?: string | null;
  senderProfileId?: string | null;
};

export type DailySendWindow = {
  limit: number;
  /** Legacy API alias for quotaUsedLast24h. */
  sentLast24h: number;
  quotaUsedLast24h: number;
  remaining: number;
  isBlocked: boolean;
  ledgerAvailable: boolean;
  resetAt: string | null;
  oldestCountedSendAt: string | null;
  oldestCountedSubmissionAt: string | null;
  windowStart: string;
  windowEnd: string;
};

export type ReservationResult =
  | {
      allowed: true;
      reservationId: string;
      remaining: number;
    }
  | {
      allowed: false;
      window: DailySendWindow;
    };

export function getDailySendLimit() {
  return env.GMAIL_DAILY_SEND_SAFETY_LIMIT;
}

/** Informational total across independent sender budgets; never used to authorize a send. */
export function aggregateSenderWindows(windows: DailySendWindow[]): DailySendWindow {
  const now = new Date();
  const used = windows.reduce((total, window) => total + window.quotaUsedLast24h, 0);
  const available = windows.every((window) => window.ledgerAvailable);
  const oldest = minDate(windows.flatMap((window) => {
    const at = parseDate(window.oldestCountedSubmissionAt);
    return at ? [at] : [];
  }));
  const reset = minDate(windows.flatMap((window) => {
    const at = parseDate(window.resetAt);
    return at ? [at] : [];
  }));
  return {
    limit: windows.length * getDailySendLimit(),
    sentLast24h: used,
    quotaUsedLast24h: used,
    remaining: available ? windows.reduce((total, window) => total + window.remaining, 0) : 0,
    isBlocked: windows.length > 0 && windows.every((window) => window.isBlocked),
    ledgerAvailable: available,
    resetAt: reset?.toISOString() ?? null,
    oldestCountedSendAt: oldest?.toISOString() ?? null,
    oldestCountedSubmissionAt: oldest?.toISOString() ?? null,
    windowStart: new Date(now.getTime() - ROLLING_WINDOW_MS).toISOString(),
    windowEnd: now.toISOString()
  };
}

function getScopeKey(scope: DailySendLimitScope) {
  if (scope.senderProfileId) {
    return `sender:${scope.senderProfileId}`;
  }
  if (scope.userId) {
    return `user:${scope.userId}`;
  }
  return "global";
}

function getReservationRedisKey(scope: DailySendLimitScope) {
  return `${RESERVATION_PREFIX}:${getScopeKey(scope)}`;
}

function isScopeAddressable(scope: DailySendLimitScope) {
  return Boolean(scope.senderProfileId || scope.userId);
}

function buildWhere(scope: DailySendLimitScope, since: Date) {
  if (scope.senderProfileId) {
    return {
      senderProfileId: scope.senderProfileId,
      sentAt: { gte: since }
    };
  }
  return {
    userId: scope.userId ?? undefined,
    sentAt: { gte: since }
  };
}

function buildLegacyRecipientWhere(scope: DailySendLimitScope, excludedRecipientJobIds: string[]) {
  const campaignFilter = scope.senderProfileId
    ? { senderProfileId: scope.senderProfileId }
    : { userId: scope.userId ?? undefined };

  return {
    providerMessageId: { not: null },
    ...(excludedRecipientJobIds.length > 0 ? { id: { notIn: excludedRecipientJobIds } } : {}),
    campaignRun: {
      campaign: campaignFilter
    }
  };
}

function minDate(dates: Date[]) {
  const presentDates = dates.filter((date) => !Number.isNaN(date.getTime()));
  if (presentDates.length === 0) {
    return null;
  }

  return new Date(Math.min(...presentDates.map((date) => date.getTime())));
}

function parseDate(value: unknown) {
  if (typeof value !== "string" && !(value instanceof Date)) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getRecipientConfirmedSendAt(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }

  const record = metadata as Record<string, unknown>;
  return parseDate(record.resolvedAt) ?? parseDate(record.sentAt);
}

type ConfirmedSend = {
  id: string;
  sentAt: Date;
  campaignId: string | null;
};

// Confirmed-send analytics and the historical accepted-send quota fallback.
// Current recipient status is mutable and must never determine either count.
async function collectConfirmedSends(
  scope: DailySendLimitScope,
  since: Date
): Promise<{ sends: ConfirmedSend[]; ledgerAvailable: boolean }> {
  if (!isScopeAddressable(scope)) {
    return { sends: [], ledgerAvailable: true };
  }

  const where = buildWhere(scope, since);
  try {
    const ledgerEntries = await prisma.sendLedger.findMany({
      where,
      orderBy: { sentAt: "asc" },
      select: {
        id: true,
        sentAt: true,
        kind: true,
        messageId: true,
        recipientJobId: true,
        campaignId: true
      }
    });
    const ledgerRecipientJobIds = [
      ...new Set(
        ledgerEntries
          // A reply has its own send event. It must not hide an older initial
          // send that is only represented by the original recipient row.
          .filter((entry) => entry.kind !== "FOLLOW_UP")
          .map((entry) => entry.recipientJobId)
          .filter((recipientJobId): recipientJobId is string => Boolean(recipientJobId))
      )
    ];
    const legacyLedgerIds = ledgerEntries
      .filter((entry) => entry.id.startsWith("legacy_") && entry.recipientJobId)
      .map((entry) => entry.recipientJobId as string);
    const legacyLedgerRecipientSendAts =
      legacyLedgerIds.length > 0
        ? new Map(
            (
              await prisma.recipientJob.findMany({
                where: {
                  id: { in: legacyLedgerIds }
                },
                select: { id: true, metadata: true }
              })
            ).map((job) => [job.id, getRecipientConfirmedSendAt(job.metadata)])
          )
        : new Map<string, Date | null>();
    const ledgerSends = ledgerEntries.flatMap<ConfirmedSend>((entry) => {
      const at = (sentAt: Date): ConfirmedSend[] => [{ id: entry.id, sentAt, campaignId: entry.campaignId }];

      if (!entry.messageId) {
        return [];
      }

      if (!entry.id.startsWith("legacy_")) {
        return at(entry.sentAt);
      }
      const recipientSendAt = entry.recipientJobId ? legacyLedgerRecipientSendAts.get(entry.recipientJobId) : null;
      return recipientSendAt ? at(recipientSendAt) : [];
    });
    const legacyRecipients = await prisma.recipientJob.findMany({
      where: buildLegacyRecipientWhere(scope, ledgerRecipientJobIds),
      select: { id: true, metadata: true, campaignRun: { select: { campaignId: true } } }
    });
    const legacySends = legacyRecipients.flatMap<ConfirmedSend>((recipient) => {
      const sentAt = getRecipientConfirmedSendAt(recipient.metadata);
      return sentAt ? [{ id: `recipient:${recipient.id}`, sentAt, campaignId: recipient.campaignRun?.campaignId ?? null }] : [];
    });

    return {
      sends: [...ledgerSends, ...legacySends].filter((send) => send.sentAt >= since),
      ledgerAvailable: true
    };
  } catch (error) {
    if (isMissingSendLedgerTableError(error)) {
      warnMissingSendLedgerTable();
      return { sends: [], ledgerAvailable: false };
    }

    throw error;
  }
}

async function readDbCount(scope: DailySendLimitScope, since: Date) {
  const { sends, ledgerAvailable } = await collectConfirmedSends(scope, since);
  if (!ledgerAvailable || !isScopeAddressable(scope)) {
    return { count: 0, oldest: null, ledgerAvailable };
  }

  try {
    const submissions = await prisma.gmailSubmission.findMany({
      where: {
        ...(scope.senderProfileId
          ? { senderProfileId: scope.senderProfileId }
          : { userId: scope.userId ?? undefined }),
        OR: [
          { submittedAt: { gte: since } },
          // A Gmail response can arrive just after the original attempt has
          // aged out. Keep its linked SendLedger row from re-aging that slot.
          { sendLedgerId: { in: sends.map((send) => send.id) } }
        ]
      },
      select: { attemptId: true, submittedAt: true, chargeable: true, sendLedgerId: true }
    });
    const representedLedgerIds = new Set(submissions.flatMap((entry) => entry.sendLedgerId ? [entry.sendLedgerId] : []));
    const chargeableTimes = submissions.filter((entry) => entry.chargeable && entry.submittedAt >= since)
      .map((entry) => entry.submittedAt);
    // Backward compatibility while old accepted sends are reconciled. The
    // original ledger timestamp is immutable; current recipient status is not.
    const unmatchedConfirmedTimes = sends
      .filter((send) => !representedLedgerIds.has(send.id))
      .map((send) => send.sentAt);
    const times = [...chargeableTimes, ...unmatchedConfirmedTimes];
    return { count: times.length, oldest: minDate(times), ledgerAvailable: true,
      knownAttemptIds: submissions.map((entry) => entry.attemptId) };
  } catch (error) {
    // Deployment must migrate before enabling this code. Fail closed instead
    // of silently using an incomplete quota source.
    if (isMissingSendLedgerTableError(error) ||
      (typeof error === "object" && error !== null && "code" in error && error.code === "P2021")) {
      return { count: 0, oldest: null, ledgerAvailable: false };
    }
    throw error;
  }
}

/** Accepted Gmail sends for delivery analytics, independent of quota use. */
export async function getConfirmedSendsLast24h(scope: DailySendLimitScope) {
  const { sends, ledgerAvailable } = await collectConfirmedSends(scope, new Date(Date.now() - ROLLING_WINDOW_MS));
  return { count: sends.length, ledgerAvailable };
}

/**
 * Campaign ids that have at least one confirmed send since `since`, read from
 * the confirmed-send ledger. Sends that predate
 * campaign attribution (no campaignId on the ledger row) are simply absent.
 */
export async function listCampaignIdsWithConfirmedSendsSince(
  scope: DailySendLimitScope,
  since: Date
): Promise<Set<string>> {
  const { sends } = await collectConfirmedSends(scope, since);

  return new Set(sends.flatMap((send) => (send.campaignId ? [send.campaignId] : [])));
}

/**
 * Returns the current rolling 24-hour Gmail send window for the given scope.
 * GmailSubmission is the source of truth for new attempts; unmatched historical
 * accepted rows remain a fallback. Redis guards the cross-worker handoff.
 */
export async function getGmailDailySendWindow(scope: DailySendLimitScope): Promise<DailySendWindow> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - ROLLING_WINDOW_MS);
  return buildDailySendWindow(await readDbCount(scope, windowStart), now);
}

function buildDailySendWindow(
  { count, oldest, ledgerAvailable }: Awaited<ReturnType<typeof readDbCount>>,
  now: Date
): DailySendWindow {
  const limit = getDailySendLimit();
  const windowStart = new Date(now.getTime() - ROLLING_WINDOW_MS);

  const sentLast24h = count;
  const isBlocked = ledgerAvailable && sentLast24h >= limit;
  const remaining = ledgerAvailable ? Math.max(0, limit - sentLast24h) : 0;
  const resetAt = isBlocked && oldest ? new Date(oldest.getTime() + ROLLING_WINDOW_MS).toISOString() : null;

  return {
    limit,
    sentLast24h,
    quotaUsedLast24h: sentLast24h,
    remaining,
    isBlocked,
    ledgerAvailable,
    resetAt,
    oldestCountedSendAt: oldest?.toISOString() ?? null,
    oldestCountedSubmissionAt: oldest?.toISOString() ?? null,
    windowStart: windowStart.toISOString(),
    windowEnd: now.toISOString()
  };
}

/**
 * Atomically reserve one send slot in Redis. Concurrency-safe across worker
 * processes. A committed Redis marker bridges the moment when a durable
 * submission exists but another worker's database snapshot predates it.
 *
 * Fails closed if Redis is unavailable; a DB-only check cannot serialize
 * concurrent workers.
 */
export async function reserveSendCapacity(scope: DailySendLimitScope): Promise<ReservationResult> {
  const limit = getDailySendLimit();
  if (limit <= 0 || !isScopeAddressable(scope)) {
    return { allowed: true, reservationId: "noop", remaining: Number.POSITIVE_INFINITY };
  }

  const nowForRead = new Date();
  const read = await readDbCount(scope, new Date(nowForRead.getTime() - ROLLING_WINDOW_MS));
  const window = buildDailySendWindow(read, nowForRead);
  if (!window.ledgerAvailable) {
    return { allowed: false, window };
  }

  if (window.isBlocked) {
    return { allowed: false, window };
  }

  const dbCount = window.sentLast24h;
  const headroom = Math.max(0, limit - dbCount);
  if (headroom === 0) {
    return { allowed: false, window };
  }

  try {
    const redis = getRedis();
    const key = getReservationRedisKey(scope);
    const now = Date.now();
    const cutoff = now - ROLLING_WINDOW_MS;
    // ZADD member must be unique so concurrent reservations don't collide.
    const reservationId = `r:${now}:${Math.random().toString(36).slice(2)}`;

    // Any committed Redis marker already visible in the DB snapshot can be
    // removed atomically with the capacity check. A marker committed *after*
    // the DB read remains and protects the handoff from a stale snapshot.
    const script = `
      local key = KEYS[1]
      local cutoff = tonumber(ARGV[1])
      local member = ARGV[2]
      local score = tonumber(ARGV[3])
      local cap = tonumber(ARGV[4])
      local dbCount = tonumber(ARGV[5])
      local ttl = tonumber(ARGV[6])
      redis.call('ZREMRANGEBYSCORE', key, 0, cutoff)
      for i = 7, #ARGV do redis.call('ZREM', key, 'c:' .. ARGV[i]) end
      local reserved = redis.call('ZCARD', key)
      local total = reserved + dbCount
      if total >= cap then
        return {0, total}
      end
      redis.call('ZADD', key, score, member)
      redis.call('EXPIRE', key, ttl)
      return {1, total + 1}
    `;

    const ttlSeconds = Math.ceil(ROLLING_WINDOW_MS / 1000) + 60;
    const result = (await redis.eval(
      script,
      1,
      key,
      String(cutoff),
      reservationId,
      String(now),
      String(limit),
      String(dbCount),
      String(ttlSeconds),
      ...(read.knownAttemptIds ?? [])
    )) as [number, number];

    const allowed = result[0] === 1;
    const total = result[1];

    if (!allowed) {
      const refreshed = await getGmailDailySendWindow(scope);
      return { allowed: false, window: refreshed };
    }

    return {
      allowed: true,
      reservationId,
      remaining: Math.max(0, limit - total)
    };
  } catch (error) {
    if (process.env.NODE_ENV !== "test") {
      console.warn("[daily-send-limit] Redis reservation failed; pausing Gmail sends.", error);
    }

    // A DB-only check cannot serialize multiple workers, so fail closed.
    return { allowed: false, window: { ...window, ledgerAvailable: false, remaining: 0 } };
  }
}

/** Atomically hand a Redis reservation to a committed marker until DB readers see it. */
export async function commitSendReservation(scope: DailySendLimitScope, reservationId: string, attemptId: string, submittedAt: Date) {
  if (!isScopeAddressable(scope) || reservationId === "noop") return;
  const redis = getRedis();
  const key = getReservationRedisKey(scope);
  const script = `
    if not redis.call('ZSCORE', KEYS[1], ARGV[1]) then return 0 end
    redis.call('ZREM', KEYS[1], ARGV[1])
    redis.call('ZADD', KEYS[1], ARGV[2], 'c:' .. ARGV[3])
    redis.call('EXPIRE', KEYS[1], ARGV[4])
    return 1
  `;
  const committed = await redis.eval(script, 1, key, reservationId, String(submittedAt.getTime()), attemptId,
    String(Math.ceil(ROLLING_WINDOW_MS / 1000) + 60));
  if (committed !== 1) throw new Error("Gmail safety reservation expired before submission.");
}

export async function releaseSendReservation(scope: DailySendLimitScope, reservationId: string) {
  if (!reservationId || reservationId === "noop") {
    return;
  }

  if (!isScopeAddressable(scope)) {
    return;
  }

  try {
    const redis = getRedis();
    await redis.zrem(getReservationRedisKey(scope), reservationId);
  } catch (error) {
    if (process.env.NODE_ENV !== "test") {
      console.warn("[daily-send-limit] Failed to release reservation.", error);
    }
  }
}

/**
 * Convenience for callers that only need a hard assertion (no reservation).
 * Throws a `DailySendLimitReachedError` with the resolved window attached.
 */
export class DailySendLimitReachedError extends Error {
  window: DailySendWindow;
  scope: DailySendLimitScope;

  constructor(scope: DailySendLimitScope, window: DailySendWindow) {
    super(
      window.ledgerAvailable
        ? "Gmail daily send safety limit reached for this sender."
        : "Gmail daily send ledger is unavailable."
    );
    this.name = "DailySendLimitReachedError";
    this.window = window;
    this.scope = scope;
  }
}

export async function assertCanSendWithinDailyLimit(scope: DailySendLimitScope) {
  const window = await getGmailDailySendWindow(scope);
  if (!window.ledgerAvailable || window.isBlocked) {
    throw new DailySendLimitReachedError(scope, window);
  }
  return window;
}
