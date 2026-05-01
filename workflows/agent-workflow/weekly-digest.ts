import { channels } from "@/lib/channels";
import { config } from "@/lib/config";
import { getSlackClient } from "@/lib/slack";
import {
  getRecentActions,
  getStats,
  logAction,
} from "@/lib/store";

function formatPeriod(days: number): string {
  if (days <= 7) {
    return "past 7 days";
  }
  if (days <= 14) {
    return "past 14 days";
  }
  return `past ${days} days`;
}

async function resolveAnalyticsChannelId(): Promise<{
  channelId: string;
  channelName: string;
} | null> {
  const slack = getSlackClient();

  const fromEnv = config.slackAnalyticsChannelId?.trim();
  if (fromEnv) {
    try {
      const info = await slack.conversations.info({ channel: fromEnv });
      const name =
        info.channel?.name ??
        channels.analytics?.name ??
        "analytics";
      return { channelId: fromEnv, channelName: name };
    } catch {
      return null;
    }
  }

  const analytics = channels.analytics;
  if (!analytics) {
    return null;
  }

  const listResult = await slack.conversations.list({
    types: "public_channel",
    limit: 200,
    exclude_archived: true,
  });

  const target = listResult.channels?.find((ch) => ch.name === analytics.name);
  if (!target?.id) {
    return null;
  }

  return { channelId: target.id, channelName: analytics.name };
}

export async function executeWeeklyDigest({
  days = 7,
}: {
  days?: number;
}): Promise<
  | { success: true; message: string }
  | { success: false; error: string }
> {
  "use step";

  const periodDays = Math.min(Math.max(days, 1), 14);
  const periodMs = periodDays * 24 * 60 * 60 * 1000;
  const cutoff = Date.now() - periodMs;

  const resolved = await resolveAnalyticsChannelId();
  if (!resolved) {
    return {
      success: false,
      error:
        "Analytics channel not found. Ensure `analytics` is in lib/channels.ts, the channel exists in Slack, and optionally set SLACK_ANALYTICS_CHANNEL_ID. Invite the bot to #analytics.",
    };
  }

  const slack = getSlackClient();
  let stats: Awaited<ReturnType<typeof getStats>>;
  let actions: Awaited<ReturnType<typeof getRecentActions>>;
  try {
    [stats, actions] = await Promise.all([
      getStats(),
      getRecentActions(500),
    ]);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: `Could not load activity data for the digest: ${msg}`,
    };
  }

  const inPeriod = actions.filter((a) => a.timestamp >= cutoff);
  const byChannel = new Map<string, number>();
  for (const action of inPeriod) {
    if (!(action.channel && action.channel !== "DM")) {
      continue;
    }
    const name = action.channel.replace(/^#/, "");
    byChannel.set(name, (byChannel.get(name) || 0) + 1);
  }

  const topChannels = [...byChannel.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const periodLabel = formatPeriod(periodDays);
  const lines = [
    `*Weekly community digest* (${periodLabel})`,
    "",
    `• Questions answered — ${stats.answered}`,
    `• Routed to channels — ${stats.routed}`,
    `• Questions surfaced — ${stats.surfaced}`,
    `• Members welcomed — ${stats.welcomed}`,
    `• Issues flagged — ${stats.flagged}`,
    "",
    `_Totals are lifetime counts from the admin panel store. Showing action counts by channel in the digest window (${periodDays} days)._`,
  ];

  if (topChannels.length > 0) {
    lines.push("", "*Activity by channel:*");
    for (const [name, count] of topChannels) {
      lines.push(`• #${name} — ${count} logged action${count === 1 ? "" : "s"}`);
    }
  }

  const text = lines.join("\n");

  try {
    await slack.chat.postMessage({
      channel: resolved.channelId,
      text,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("not_in_channel") || msg.includes("channel_not_found")) {
      return {
        success: false,
        error: `Cannot post to #${resolved.channelName}. Invite the bot: /invite @Community Agent`,
      };
    }
    return {
      success: false,
      error: `Failed to post digest: ${msg}`,
    };
  }

  await logAction({
    type: "answered",
    channel: `#${resolved.channelName}`,
    description: `Posted weekly community digest (${periodLabel})`,
    metadata: { period_days: String(periodDays) },
  });

  return {
    success: true,
    message: `Posted the digest to #${resolved.channelName}.`,
  };
}
