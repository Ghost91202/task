/**
 * Local entity extractor supporting English and Hindi/Hinglish study phrases.
 */

export interface ExtractedEntities {
  durationMinutes?: number;
  subject?: string;
  timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'night';
  phrase?: string;
}

const SUBJECT_ALIASES: Record<string, string> = {
  math: 'Mathematics',
  maths: 'Mathematics',
  mathematics: 'Mathematics',
  ganit: 'Mathematics',
  'गणित': 'Mathematics',
  dsa: 'DSA',
  algorithm: 'DSA',
  algorithms: 'DSA',
  physics: 'Physics',
  'भौतिकी': 'Physics',
  chemistry: 'Chemistry',
  biology: 'Biology',
  science: 'Science',
  'विज्ञान': 'Science',
  js: 'JavaScript',
  javascript: 'JavaScript',
  python: 'Python',
  coding: 'Coding',
  programming: 'Coding',
  history: 'History',
  english: 'English',
};

export function extractEntities(text: string): ExtractedEntities {
  const lower = text.toLowerCase();
  const result: ExtractedEntities = {};

  const minMatch = lower.match(/(\d{1,3})\s*(?:min|mins|minute|minutes|m)\b|(\d{1,3})\s*मिनट/);
  const hrMatch = lower.match(/(\d{1,2})\s*(?:hr|hrs|hour|hours|h)\b|(\d{1,2})\s*(?:घंटे|घंटा)/);
  if (minMatch) {
    const m = Number(minMatch[1] ?? minMatch[2]);
    if (m >= 1 && m <= 240) result.durationMinutes = m;
  } else if (hrMatch) {
    const h = Number(hrMatch[1] ?? hrMatch[2]);
    if (h >= 1 && h <= 4) result.durationMinutes = h * 60;
  } else {
    // Support bare duration during multi-turn slot filling (e.g. "45" or "make it 30 instead")
    const bareMatch = lower.match(/\b(?:make it|instead|change to|use)?\s*(\d{1,3})\s*(?:instead|minutes?)?\b/);
    if (bareMatch && /\b(make it|instead|change to|^\d{1,3}$)\b/.test(lower.trim())) {
      const m = Number(bareMatch[1]);
      if (m >= 5 && m <= 180) result.durationMinutes = m;
    }
  }

  for (const [alias, canonical] of Object.entries(SUBJECT_ALIASES)) {
    const isAscii = /^[\x00-\x7F]+$/.test(alias);
    const matched = isAscii ? new RegExp(`\\b${alias}\\b`, 'i').test(lower) : lower.includes(alias);
    if (matched) {
      result.subject = canonical;
      break;
    }
  }

  if (/\b(morning|subah)\b/i.test(lower) || lower.includes('सुबह')) result.timeOfDay = 'morning';
  else if (/\b(afternoon|dopahar)\b/i.test(lower) || lower.includes('दोपहर')) result.timeOfDay = 'afternoon';
  else if (/\b(evening|shaam)\b/i.test(lower) || lower.includes('शाम')) result.timeOfDay = 'evening';
  else if (/\b(night|raat)\b/i.test(lower) || lower.includes('रात')) result.timeOfDay = 'night';

  return result;
}
