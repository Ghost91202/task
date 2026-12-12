import type { Flashcard } from '../types';

export interface ParsedFlashcardRow {
  question: string;
  answer: string;
  topic: string | null;
}

export interface FlashcardImportResult {
  validRows: ParsedFlashcardRow[];
  skippedDuplicates: number;
  invalidRows: number;
}

function parseDelimitedLine( line: string, delimiter: ',' | '\t' ): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for ( let i = 0; i < line.length; i++ ) {
    const ch = line[ i ];
    if ( ch === '"' ) {
      if ( inQuotes && line[ i + 1 ] === '"' ) {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ( ch === delimiter && !inQuotes ) {
      out.push( current.trim() );
      current = '';
    } else {
      current += ch;
    }
  }
  out.push( current.trim() );
  return out;
}

export function parseFlashcardImport(
  rawText: string,
  existingCards: Pick<Flashcard, 'question'>[] = []
): FlashcardImportResult {
  const trimmed = rawText.trim();
  if ( !trimmed ) return { validRows: [], skippedDuplicates: 0, invalidRows: 0 };

  const seenQuestions = new Set(
    existingCards.map( ( c ) => c.question.trim().toLowerCase() )
  );
  const validRows: ParsedFlashcardRow[] = [];
  let skippedDuplicates = 0;
  let invalidRows = 0;

  if ( trimmed.startsWith( '[' ) ) {
    try {
      const arr = JSON.parse( trimmed );
      if ( !Array.isArray( arr ) ) return { validRows: [], skippedDuplicates: 0, invalidRows: 1 };
      for ( const item of arr ) {
        const q = typeof item?.question === 'string' ? item.question.trim() : '';
        const a = typeof item?.answer === 'string' ? item.answer.trim() : '';
        const topic = typeof item?.topic === 'string' && item.topic.trim() ? item.topic.trim().slice( 0, 80 ) : null;
        if ( !q || !a || q.length > 5000 || a.length > 10000 ) {
          invalidRows++;
          continue;
        }
        const key = q.toLowerCase();
        if ( seenQuestions.has( key ) ) {
          skippedDuplicates++;
          continue;
        }
        seenQuestions.add( key );
        validRows.push( { question: q, answer: a, topic } );
      }
      return { validRows, skippedDuplicates, invalidRows };
    } catch {
      return { validRows: [], skippedDuplicates: 0, invalidRows: 1 };
    }
  }

  const lines = trimmed.split( /\r?\n/ ).filter( ( l ) => l.trim().length > 0 );
  for ( let i = 0; i < lines.length; i++ ) {
    const line = lines[ i ];
    const delimiter: ',' | '\t' = line.includes( '\t' ) ? '\t' : ',';
    const cols = parseDelimitedLine( line, delimiter );
    const q = ( cols[ 0 ] ?? '' ).trim();
    const a = ( cols[ 1 ] ?? '' ).trim();
    const topic = ( cols[ 2 ] ?? '' ).trim() || null;

    if ( i === 0 && q.toLowerCase() === 'question' && a.toLowerCase() === 'answer' ) {
      continue;
    }
    if ( !q || !a || q.length > 5000 || a.length > 10000 ) {
      invalidRows++;
      continue;
    }
    const key = q.toLowerCase();
    if ( seenQuestions.has( key ) ) {
      skippedDuplicates++;
      continue;
    }
    seenQuestions.add( key );
    validRows.push( { question: q, answer: a, topic } );
  }

  return { validRows, skippedDuplicates, invalidRows };
}

export function exportFlashcardsToJson( cards: Flashcard[] ): string {
  return JSON.stringify(
    cards.map( ( c ) => ( {
      question: c.question,
      answer: c.answer,
      topic: c.topic ?? null,
    } ) ),
    null,
    2
  );
}

export function exportFlashcardsToCsv( cards: Flashcard[] ): string {
  const esc = ( v: string ) => `"${ v.replace( /"/g, '""' ) }"`;
  const rows = cards.map( ( c ) => [ esc( c.question ), esc( c.answer ), esc( c.topic ?? '' ) ].join( ',' ) );
  return [ 'question,answer,topic', ...rows ].join( '\n' );
}
