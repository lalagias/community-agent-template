import { channels } from "./channels";
import { getSlackClient } from "./slack";

interface DigestStats {
  totalMessages: number;
  activeChannels: string[];
  topContributors: string[];
  unansweredThreads: number;
  newMembers: number;
}

const ONE_WEEK_SECONDS = 7 * 24 * 60 * 60;

async function resolveChannelIdByName(
  channelName: string
): Promise<string | null> {
  const slack = getSlackClient();
  const listResult = await slack.conversations.list({
    types: "public_channel",
    limit: 200,
  });
  const match = listResult.channels?.find((ch) => ch.name === channelName);
  return match?.id ?? null;
}

async function gatherStats(): Promise<DigestStats> {
  const slack = getSlackClient();
  const oldest = String(Math.floor(Date.now() / 1000) - ONE_WEEK_SECONDS);

  let totalMessages = 0;
  const activeChannels: string[] = [];

  for (const channel of Object.values(channels)) {
    const channelId = await resolveChannelIdByName(channel.name);
    if (!channelId) {
      continue;
    }

    try {
      const history = await slack.conversations.history({
        channel: channelId,
        oldest,
        limit: 100,
      });
      const count = history.messages?.length ?? 0;
      totalMessages += count;
      if (count > 0) {
        activeChannels.push(`#${channel.name} (${count})`);
      }
    } catch {
      /* Bot may not be in channel or channel unreadable */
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

/** Builds a plain-text summary of approximate weekly activity across configured channels. */
export async function generateWeeklyDigest(): Promise<string> {
  const stats = await gatherStats();
  return formatDigest(stats);
}
