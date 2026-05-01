import type { WebClient } from "@slack/web-api";
import { channels } from "@/lib/channels";

export const MS_PER_HOUR = 60 * 60 * 1000;

export interface DigestCounts {
  answered: number;
  flagged: number;
  routed: number;
  surfaced: number;
  welcomed: number;
}

export function formatWeeklyDigestBlocks(
  counts: DigestCounts,
  hours: number
): string {
  return [
    `*Weekly community bot digest* (${hours}h window)`,
    "",
    `• Answered: *${counts.answered}*`,
    `• Routed: *${counts.routed}*`,
    `• Welcomed: *${counts.welcomed}*`,
    `• Surfaced (unanswered): *${counts.surfaced}*`,
    `• Flagged: *${counts.flagged}*`,
  ].join("\n");
}

export async function resolveAnalyticsChannel(
  slack: WebClient
): Promise<{ id: string; name: string } | null> {
  const analyticsName = channels.analytics?.name ?? "analytics";
  const listResult = await slack.conversations.list({
    types: "public_channel",
    limit: 200,
  });
  const channel = listResult.channels?.find(
    (ch) => ch.name === analyticsName
  );
  if (!channel?.id) {
    return null;
  }
  return { id: channel.id, name: analyticsName };
}
