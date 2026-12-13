export interface EmojiEntry {
  emoji: string;
  label: string;
  keywords: string[];
  category: 'reactions' | 'smileys' | 'study' | 'celebrate' | 'hands';
}

export const DEFAULT_QUICK_REACTIONS: { emoji: string; label: string }[] = [
  { emoji: '❤️', label: 'Love' },
  { emoji: '👍', label: 'Like' },
  { emoji: '🔥', label: 'Impressive' },
  { emoji: '👏', label: 'Congratulations' },
  { emoji: '🎉', label: 'Celebrate' },
  { emoji: '💪', label: 'Keep going' },
  { emoji: '🧠', label: 'Insightful' },
  { emoji: '🤝', label: 'Support' },
];

export const EMOJI_CATALOG: EmojiEntry[] = [
  // Reactions
  { emoji: '❤️', label: 'Love', keywords: [ 'heart', 'love', 'care' ], category: 'reactions' },
  { emoji: '👍', label: 'Like', keywords: [ 'thumbs', 'up', 'good', 'yes' ], category: 'reactions' },
  { emoji: '🔥', label: 'Impressive', keywords: [ 'fire', 'streak', 'hot', 'focus' ], category: 'reactions' },
  { emoji: '👏', label: 'Congratulations', keywords: [ 'clap', 'applause', 'bravo' ], category: 'reactions' },
  { emoji: '🎉', label: 'Celebrate', keywords: [ 'party', 'tada', 'milestone' ], category: 'reactions' },
  { emoji: '💪', label: 'Keep going', keywords: [ 'strong', 'flex', 'discipline' ], category: 'reactions' },
  { emoji: '🧠', label: 'Insightful', keywords: [ 'brain', 'smart', 'learn' ], category: 'reactions' },
  { emoji: '🤝', label: 'Support', keywords: [ 'handshake', 'partner', 'team' ], category: 'reactions' },
  { emoji: '⭐', label: 'Star', keywords: [ 'star', 'favorite', 'great' ], category: 'reactions' },
  { emoji: '💯', label: '100', keywords: [ 'hundred', 'perfect', 'score' ], category: 'reactions' },
  // Smileys
  { emoji: '😊', label: 'Warm smile', keywords: [ 'smile', 'happy', 'kind' ], category: 'smileys' },
  { emoji: '😄', label: 'Grin', keywords: [ 'grin', 'joy', 'glad' ], category: 'smileys' },
  { emoji: '🥹', label: 'Proud', keywords: [ 'proud', 'touched', 'happy' ], category: 'smileys' },
  { emoji: '😅', label: 'Relieved', keywords: [ 'sweat', 'relief', 'phew' ], category: 'smileys' },
  { emoji: '🤔', label: 'Thinking', keywords: [ 'think', 'question', 'hmm' ], category: 'smileys' },
  { emoji: '🧐', label: 'Studying closely', keywords: [ 'inspect', 'review', 'read' ], category: 'smileys' },
  { emoji: '😌', label: 'Calm', keywords: [ 'calm', 'zen', 'peace' ], category: 'smileys' },
  { emoji: '🥳', label: 'Celebrating', keywords: [ 'party', 'celebrate', 'win' ], category: 'smileys' },
  { emoji: '🤩', label: 'Inspired', keywords: [ 'star', 'amazed', 'wow' ], category: 'smileys' },
  { emoji: '😴', label: 'Tired', keywords: [ 'sleep', 'rest', 'break' ], category: 'smileys' },
  { emoji: '🫡', label: 'On it', keywords: [ 'salute', 'ready', 'focus' ], category: 'smileys' },
  { emoji: '😇', label: 'Peaceful', keywords: [ 'angel', 'good', 'calm' ], category: 'smileys' },
  // Study
  { emoji: '📚', label: 'Books', keywords: [ 'books', 'study', 'read', 'library' ], category: 'study' },
  { emoji: '📝', label: 'Notes', keywords: [ 'note', 'write', 'journal', 'exam' ], category: 'study' },
  { emoji: '⏱️', label: 'Timer', keywords: [ 'timer', 'pomodoro', 'clock', 'focus' ], category: 'study' },
  { emoji: '🎯', label: 'Goal', keywords: [ 'target', 'goal', 'aim' ], category: 'study' },
  { emoji: '💻', label: 'Coding', keywords: [ 'laptop', 'code', 'computer', 'work' ], category: 'study' },
  { emoji: '🔬', label: 'Science', keywords: [ 'lab', 'science', 'research' ], category: 'study' },
  { emoji: '📐', label: 'Math', keywords: [ 'math', 'geometry', 'ruler' ], category: 'study' },
  { emoji: '☕', label: 'Coffee break', keywords: [ 'coffee', 'tea', 'break' ], category: 'study' },
  { emoji: '🌿', label: 'Sage calm', keywords: [ 'leaf', 'calm', 'sage', 'growth' ], category: 'study' },
  { emoji: '💡', label: 'Idea', keywords: [ 'lightbulb', 'idea', 'tip', 'aha' ], category: 'study' },
  { emoji: '📌', label: 'Pinned', keywords: [ 'pin', 'important', 'save' ], category: 'study' },
  { emoji: '✅', label: 'Done', keywords: [ 'check', 'done', 'complete', 'task' ], category: 'study' },
  // Celebrate
  { emoji: '🏆', label: 'Trophy', keywords: [ 'trophy', 'win', 'rank', 'leaderboard' ], category: 'celebrate' },
  { emoji: '🥇', label: 'First place', keywords: [ 'gold', 'medal', 'first' ], category: 'celebrate' },
  { emoji: '🚀', label: 'Momentum', keywords: [ 'rocket', 'launch', 'fast' ], category: 'celebrate' },
  { emoji: '✨', label: 'Sparkles', keywords: [ 'sparkle', 'shine', 'milestone' ], category: 'celebrate' },
  { emoji: '🌟', label: 'Glowing star', keywords: [ 'star', 'bright', 'win' ], category: 'celebrate' },
  { emoji: '🎓', label: 'Graduation', keywords: [ 'grad', 'exam', 'degree' ], category: 'celebrate' },
  // Hands
  { emoji: '🙌', label: 'Raising hands', keywords: [ 'hooray', 'praise', 'celebrate' ], category: 'hands' },
  { emoji: '🙏', label: 'Thanks', keywords: [ 'please', 'thank', 'grateful' ], category: 'hands' },
  { emoji: '✌️', label: 'Peace', keywords: [ 'peace', 'victory', 'chill' ], category: 'hands' },
  { emoji: '🫶', label: 'Heart hands', keywords: [ 'love', 'support', 'care' ], category: 'hands' },
  { emoji: '👋', label: 'Wave', keywords: [ 'hello', 'hi', 'wave' ], category: 'hands' },
  { emoji: '👌', label: 'OK', keywords: [ 'ok', 'got it', 'nice' ], category: 'hands' },
];
