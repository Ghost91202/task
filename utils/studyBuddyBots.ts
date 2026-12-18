import { getTimeOfDayPeriod, getTimeOfDayGreeting } from './avatarEngine';

export interface StudyBuddyBot {
  id: string;
  name: string;
  roleLabel: 'Bot';
  badgeGlyph: string;
  color: string;
  activity: string;
  statusLine: string;
  cheerEmoji: string;
  cheerLines: string[];
}

/**
 * Clearly labeled silent co-study bots for Focus -> Together empty states.
 * Bots NEVER impersonate real users, NEVER send DMs, and only emit safe
 * templated copy. Always rendered with an explicit "Bot" badge.
 */
export const STUDY_BUDDY_BOTS: StudyBuddyBot[] = [
  {
    id: 'bot_bloom',
    name: 'Bloom',
    roleLabel: 'Bot',
    badgeGlyph: '✿',
    color: '#65D6B0',
    activity: 'Reading quietly',
    statusLine: 'Silent co-study loop · 25m block',
    cheerEmoji: '🌿',
    cheerLines: ['Nice focus block!', 'Calm and steady work.'],
  },
  {
    id: 'bot_chai',
    name: 'Chai',
    roleLabel: 'Bot',
    badgeGlyph: '☕',
    color: '#E9B96E',
    activity: 'Sipping warm tea',
    statusLine: 'Steady notes loop · 50m block',
    cheerEmoji: '☕',
    cheerLines: ['Great session — stretch your shoulders!', 'Well earned pause.'],
  },
  {
    id: 'bot_koda',
    name: 'Koda',
    roleLabel: 'Bot',
    badgeGlyph: '✎',
    color: '#4C9BE8',
    activity: 'Writing practice notes',
    statusLine: 'Deep work desk · 45m block',
    cheerEmoji: '✨',
    cheerLines: ['Solid round finished!', 'One more step logged.'],
  },
  {
    id: 'bot_pip',
    name: 'Pip',
    roleLabel: 'Bot',
    badgeGlyph: '▪',
    color: '#C0ACF0',
    activity: 'Reviewing flashcards',
    statusLine: 'Quick sprint desk · 15m block',
    cheerEmoji: '🎯',
    cheerLines: ['Clean sprint!', 'Momentum built.'],
  },
];

export function getBotDeskSubtitle(bot: StudyBuddyBot, hour: number): string {
  const period = getTimeOfDayPeriod(hour);
  if (period === 'night') return `Quiet night desk · ${bot.activity}`;
  return `${getTimeOfDayGreeting(hour)} desk · ${bot.activity}`;
}
