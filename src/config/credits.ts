export interface AppCreditLink {
  id: 'discordProfile' | 'discordServer';
  labelKey: 'creditsDiscordLabel' | 'creditsDiscordServerLabel';
  url: string;
}

export interface AppCreditsConfig {
  readonly developer: string;
  readonly discordProfileUrl: string;
  readonly discordServerUrl: string;
  readonly links: ReadonlyArray<AppCreditLink>;
}

const DISCORD_PROFILE_URL = 'https://discord.com/users/1159365031629176863';
const DISCORD_SERVER_URL = 'https://discord.gg/vsVQQUH4s';

export const APP_CREDITS: AppCreditsConfig = Object.freeze({
  developer: 'Minzy',
  discordProfileUrl: DISCORD_PROFILE_URL,
  discordServerUrl: DISCORD_SERVER_URL,
  links: Object.freeze([
    Object.freeze({
      id: 'discordProfile',
      labelKey: 'creditsDiscordLabel',
      url: DISCORD_PROFILE_URL,
    }),
    Object.freeze({
      id: 'discordServer',
      labelKey: 'creditsDiscordServerLabel',
      url: DISCORD_SERVER_URL,
    }),
  ]),
});

export function isSafeExternalHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
