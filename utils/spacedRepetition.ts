// SuperMemo-2 (SM-2) Spaced Repetition Algorithm Implementation

export type SM2Rating = 'again' | 'hard' | 'good' | 'easy';

export interface SM2Input {
  rating: SM2Rating;
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
}

export interface SM2Output {
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewAt: string;
}

/**
 * Calculates next review interval and ease factor according to SM-2 spaced repetition algorithm.
 * Rating map:
 *  - again (0): Total blackout / fail. Reset repetitions, interval = 1 day.
 *  - hard  (1): Incorrect or severe hesitation. Repetitions reset, interval = 1 day, slight ease penalty.
 *  - good  (2): Correct with serious effort. Interval progresses normally.
 *  - easy  (3): Perfect recall without hesitation. Interval progresses with bonus ease factor.
 */
export function calculateSM2( input: SM2Input ): SM2Output {
  const { rating, repetitions, intervalDays, easeFactor } = input;

  // Grade score on standard 0-5 scale
  let grade = 4;
  switch ( rating ) {
    case 'again':
      grade = 0;
      break;
    case 'hard':
      grade = 3;
      break;
    case 'good':
      grade = 4;
      break;
    case 'easy':
      grade = 5;
      break;
  }

  let nextRepetitions = repetitions;
  let nextInterval = intervalDays;
  let nextEase = easeFactor;

  if ( grade < 3 ) {
    // Failure / blackout
    nextRepetitions = 0;
    nextInterval = 1;
  } else if ( rating === 'hard' ) {
    // Hesitant recall: keep repetitions progressing gently without resetting to 0
    nextInterval = repetitions === 0 ? 1 : Math.max( 1, Math.round( intervalDays * 1.2 ) );
    nextRepetitions = repetitions + 1;
  } else {
    // Successful recall
    if ( repetitions === 0 ) {
      nextInterval = 1;
    } else if ( repetitions === 1 ) {
      nextInterval = rating === 'easy' ? 4 : 3;
    } else {
      const multiplier = rating === 'easy' ? nextEase * 1.3 : nextEase;
      nextInterval = Math.max( 2, Math.round( intervalDays * multiplier ) );
    }
    nextRepetitions = repetitions + 1;
  }

  // Update ease factor: EF' = EF + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02))
  nextEase = nextEase + ( 0.1 - ( 5 - grade ) * ( 0.08 + ( 5 - grade ) * 0.02 ) );
  nextEase = Math.max( 1.3, Number( nextEase.toFixed( 2 ) ) );

  nextInterval = Math.min(nextInterval, 36500);
  const nextReviewDate = new Date();
  nextReviewDate.setDate( nextReviewDate.getDate() + nextInterval );

  return {
    repetitions: nextRepetitions,
    intervalDays: nextInterval,
    easeFactor: nextEase,
    nextReviewAt: nextReviewDate.toISOString(),
  };
}

/**
 * Checks whether a card is currently due for review.
 */
export function isCardDue( dueAt: string | null | undefined ): boolean {
  if ( !dueAt ) return true;
  return new Date( dueAt ).getTime() <= Date.now();
}

/**
 * Evaluates mastery level (0-100%) of a card based on repetitions and ease factor.
 */
export function calculateMastery( repetitions: number, correctCount: number, incorrectCount: number ): number {
  const total = correctCount + incorrectCount;
  if ( total === 0 ) return 0;
  const accuracy = correctCount / total;
  const repetitionFactor = Math.min( 1, repetitions / 5 );
  return Math.round( ( accuracy * 0.6 + repetitionFactor * 0.4 ) * 100 );
}
