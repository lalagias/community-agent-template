import { channels } from "./channels";
import { getSlackClient } from "./slack";
import { getRedisClient } from "./store";

interface DigestStats {
  activeChannels: string[];
  newMembers: number;
  topContributors: string[];
  totalMessages: number;
  unansweredThreads: number;
}

const DIGEST_CACHE_KEY = "bot:weekly-digest:v1";

/** Delay between `conversations.history` calls to stay under Slack Tier 3 limits (~50/min). */
const DEFAULT_HISTORY_DELAY_MS = 1500;

/** Cache full digest text when Redis is available (0 = disable via env). */
const DEFAULT_CACHE_TTL_SECONDS = 3600;

function parseNonNegativeInt(
  raw: string | undefined,
  fallback: number
): number {
  if (raw === undefined || raw === "") {
    return fallback;
  }
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function mapChannelNamesToIds(): Promise<Map<string, string>> {
  const slack = getSlackClient();
  const idByName = new Map<string, string>();
  let cursor: string | undefined;

  do {
    const listResult = await slack.conversations.list({
      types: "public_channel",
      limit: 1000,
      cursor,
    });

    for (const ch of listResult.channels ?? []) {
      if (ch.id && ch.name) {
        idByName.set(ch.name, ch.id);
      }
    }

    const next = listResult.response_metadata?.next_cursor;
    cursor = next && next.length > 0 ? next : undefined;
  } while (cursor);

  return idByName;
}

export async function generateWeeklyDigest(): Promise<string> {
  const cacheTtlSec = parseNonNegativeInt(
    process.env.WEEKLY_DIGEST_CACHE_TTL_SECONDS,
    DEFAULT_CACHE_TTL_SECONDS
  );
  const delayMs = parseNonNegativeInt(
    process.env.WEEKLY_DIGEST_API_DELAY_MS,
    DEFAULT_HISTORY_DELAY_MS
  );

  const redis = getRedisClient();
  if (redis && cacheTtlSec > 0) {
    const cached = await redis.get<string>(DIGEST_CACHE_KEY);
    if (cached) {
      return cached;
    }
  }

  const stats = await gatherStats(delayMs);
  const text = formatDigest(stats);

  if (redis && cacheTtlSec > 0) {
    await redis.set(DIGEST_CACHE_KEY, text, { ex: cacheTtlSec });
  }

  return text;
}

async function gatherStats(
  delayBetweenHistoryMs: number
): Promise<DigestStats> {
  const slack = getSlackClient();
  const oneWeekAgo = Math.floor(Date.now() / 1000) - 7 * 24 * 60 * 60;

  const idByName = await mapChannelNamesToIds();

  let totalMessages = 0;
  const activeChannels: string[] = [];

  const channelList = Object.values(channels);

  for (let i = 0; i < channelList.length; i++) {
    const channel = channelList[i];
    if (!channel) {
      continue;
    }

    if (i > 0 && delayBetweenHistoryMs > 0) {
      await sleep(delayBetweenHistoryMs);
    }

    const channelId = idByName.get(channel.name);
    if (!channelId) {
      continue;
    }

    try {
      const history = await slack.conversations.history({
        channel: channelId,
        oldest: String(oneWeekAgo),
        limit: 100,
      });
      const count = history.messages?.length ?? 0;
      totalMessages += count;
      if (count > 0) {
        activeChannels.push(`#${channel.name} (${count})`);
      }
    } catch {
      /* channel may not be accessible or bot not a member */
    }
  }

  return {
    totalMessages,
    activeChannels,
    topContributors: [],
    unansweredThreads: 0,
    newMembers: 0,
  };
}

function formatDigest(stats: DigestStats): string {
  const lines = [
    "*Weekly Community Digest*",
    "",
    `Messages this week: ${stats.totalMessages}`,
    `Active channels: ${stats.activeChannels.join(", ") || "none"}`,
  ];

  if (stats.newMembers > 0) {
    lines.push(`New members: ${stats.newMembers}`);
  }

  if (stats.unansweredThreads > 0) {
    lines.push(`Unanswered threads: ${stats.unansweredThreads}`);
  }

  return lines.join("\n");
}
