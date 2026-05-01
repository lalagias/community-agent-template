export const config = {
  communityName: process.env.COMMUNITY_NAME || "Your Community",
  model: process.env.AI_MODEL || "anthropic/claude-sonnet-4-20250514",
  slackWorkspaceUrl: process.env.SLACK_WORKSPACE_URL || "",
  /** Optional Slack channel ID (C...) for weekly digest posts — overrides name lookup from lib/channels.ts */
  slackAnalyticsChannelId:
    process.env.SLACK_ANALYTICS_CHANNEL_ID?.trim() || "",
  savoirApiUrl: process.env.SAVOIR_API_URL || "",
  savoirApiKey: process.env.SAVOIR_API_KEY || "",
  searchDomains: process.env.SEARCH_DOMAINS
    ? process.env.SEARCH_DOMAINS.split(",").map((d) => d.trim())
    : [],
  communityLeadSlackId: process.env.COMMUNITY_LEAD_SLACK_ID || "",
};
