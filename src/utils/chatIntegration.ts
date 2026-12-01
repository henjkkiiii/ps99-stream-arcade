/**
 * Extracts a Roblox username from a YouTube livestream giveaway command,
 * e.g. "!giveaway RobloxPlayer123" -> "RobloxPlayer123".
 */
export function extractGiveawayRobloxUsername(
  text: string,
  giveawayCommand = '!giveaway'
): string | null {
  const trimmed = text.trim();
  const cmd = (giveawayCommand || '!giveaway').trim().toLowerCase();
  if (!cmd) return null;

  const lower = trimmed.toLowerCase();
  if (!lower.startsWith(cmd)) return null;

  // Must be followed by whitespace and a username
  const rest = trimmed.slice(cmd.length);
  if (!/^\s+/.test(rest)) return null;

  const token = rest.trim().split(/\s+/)[0]?.replace(/^@/, '') || '';
  // Roblox usernames: 3-20 characters, letters, numbers, underscores
  if (/^[a-zA-Z0-9_]{3,20}$/.test(token)) {
    return token;
  }
  return null;
}
