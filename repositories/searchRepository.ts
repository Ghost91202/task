import AsyncStorage from '@react-native-async-storage/async-storage';
import { learningRepository } from './learningRepository';
import { subjectRepository } from './subjectRepository';
import { socialProfileRepository } from './socialProfileRepository';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { isUuid } from '../utils/idUtils';

export type SearchCategory =
  | 'all'
  | 'users'
  | 'posts'
  | 'rooms'
  | 'groups'
  | 'plans'
  | 'tasks'
  | 'subjects'
  | 'exams'
  | 'journals'
  | 'flashcards';

export interface SearchHit {
  id: string;
  scope: 'personal' | 'public';
  category: Exclude<SearchCategory, 'all'>;
  title: string;
  subtitle: string;
  route: string;
}

const recentKey = ( userId: string ) => `7ask_recent_searches:${ userId || 'guest_user' }`;

export async function getRecentSearches( userId: string ): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem( recentKey( userId ) );
    if ( !raw ) return [];
    const list = JSON.parse( raw );
    return Array.isArray( list ) ? list.slice( 0, 8 ) : [];
  } catch {
    return [];
  }
}

export async function saveRecentSearch( userId: string, query: string ): Promise<string[]> {
  const trimmed = query.trim();
  if ( trimmed.length < 2 ) return getRecentSearches( userId );
  const prev = await getRecentSearches( userId );
  const next = [ trimmed, ...prev.filter( ( q ) => q.toLowerCase() !== trimmed.toLowerCase() ) ].slice( 0, 8 );
  await AsyncStorage.setItem( recentKey( userId ), JSON.stringify( next ) ).catch( () => {} );
  return next;
}

export async function clearRecentSearches( userId: string ): Promise<void> {
  await AsyncStorage.removeItem( recentKey( userId ) ).catch( () => {} );
}

export async function searchAllContent( params: {
  userId: string;
  query: string;
  category?: SearchCategory;
  isGuest?: boolean;
} ): Promise<{ personal: SearchHit[]; publicItems: SearchHit[] }> {
  const q = params.query.trim().toLowerCase();
  const cat = params.category ?? 'all';
  if ( q.length < 2 ) return { personal: [], publicItems: [] };

  const wantsPersonal =
    cat === 'all' ||
    cat === 'tasks' ||
    cat === 'subjects' ||
    cat === 'exams' ||
    cat === 'journals' ||
    cat === 'flashcards' ||
    cat === 'plans';
  const wantsPublic =
    !params.isGuest &&
    isSupabaseConfigured &&
    isUuid( params.userId ) &&
    ( cat === 'all' || cat === 'users' || cat === 'posts' || cat === 'rooms' || cat === 'groups' || cat === 'plans' );

  const personal: SearchHit[] = [];
  const publicItems: SearchHit[] = [];

  if ( wantsPersonal ) {
    const [ tasks, subjects, exams, notes, decks, plans ] = await Promise.all( [
      cat === 'all' || cat === 'tasks' ? learningRepository.getTasks( params.userId ) : Promise.resolve( [] ),
      cat === 'all' || cat === 'subjects' ? subjectRepository.getAll( params.userId ) : Promise.resolve( [] ),
      cat === 'all' || cat === 'exams' ? learningRepository.getExams( params.userId ) : Promise.resolve( [] ),
      cat === 'all' || cat === 'journals' ? learningRepository.getNotes( params.userId ) : Promise.resolve( [] ),
      cat === 'all' || cat === 'flashcards' ? learningRepository.getDecks( params.userId ) : Promise.resolve( [] ),
      cat === 'all' || cat === 'plans' ? learningRepository.getPlans( params.userId ) : Promise.resolve( [] ),
    ] );

    for ( const t of tasks ) {
      if ( t.title.toLowerCase().includes( q ) || ( t.details ?? '' ).toLowerCase().includes( q ) ) {
        personal.push( {
          id: `task-${ t.id }`,
          scope: 'personal',
          category: 'tasks',
          title: t.title,
          subtitle: t.due_at ? `Task · Due ${ t.due_at.slice( 0, 10 ) }` : 'Personal task',
          route: `/(tabs)/subjects?section=planner&opened=${ Date.now() }`,
        } );
      }
    }
    for ( const s of subjects ) {
      if ( s.name.toLowerCase().includes( q ) || ( s.description ?? '' ).toLowerCase().includes( q ) ) {
        personal.push( {
          id: `sub-${ s.id }`,
          scope: 'personal',
          category: 'subjects',
          title: `${ s.icon ? `${ s.icon } ` : '' }${ s.name }`,
          subtitle: 'Subject',
          route: `/subjects/editor?id=${ s.id }`,
        } );
      }
    }
    for ( const ex of exams ) {
      if ( ex.title.toLowerCase().includes( q ) ) {
        personal.push( {
          id: `exam-${ ex.id }`,
          scope: 'personal',
          category: 'exams',
          title: ex.title,
          subtitle: `Exam · ${ ex.exam_date.slice( 0, 10 ) }`,
          route: `/exams/editor?id=${ ex.id }`,
        } );
      }
    }
    for ( const note of notes ) {
      if ( note.title.toLowerCase().includes( q ) || note.content.toLowerCase().includes( q ) ) {
        personal.push( {
          id: `note-${ note.id }`,
          scope: 'personal',
          category: 'journals',
          title: note.title,
          subtitle: 'Study journal',
          route: `/journal/editor?id=${ note.id }`,
        } );
      }
    }
    for ( const deck of decks ) {
      if ( deck.title.toLowerCase().includes( q ) ) {
        personal.push( {
          id: `deck-${ deck.id }`,
          scope: 'personal',
          category: 'flashcards',
          title: deck.title,
          subtitle: 'Flashcard deck',
          route: `/(tabs)/subjects?section=cards&opened=${ Date.now() }`,
        } );
      }
    }
    for ( const plan of plans ) {
      if ( plan.title.toLowerCase().includes( q ) ) {
        personal.push( {
          id: `plan-${ plan.id }`,
          scope: 'personal',
          category: 'plans',
          title: plan.title,
          subtitle: 'Study plan',
          route: `/(tabs)/subjects?section=planner&opened=${ Date.now() }`,
        } );
      }
    }
  }

  if ( wantsPublic ) {
    const cleanPattern = `%${ q.replace( /[%_]/g, '' ) }%`;
    const [ users, postsRes, roomsRes, groupsRes ] = await Promise.all( [
      cat === 'all' || cat === 'users'
        ? socialProfileRepository.searchUsers( q ).catch( () => [] )
        : Promise.resolve( [] ),
      cat === 'all' || cat === 'posts'
        ? supabase
            .from( 'posts' )
            .select( 'id, title, content, post_type' )
            .eq( 'visibility', 'public' )
            .eq( 'is_hidden', false )
            .or( `title.ilike.${ cleanPattern },content.ilike.${ cleanPattern }` )
            .limit( 8 )
        : Promise.resolve( { data: [] } ),
      cat === 'all' || cat === 'rooms'
        ? supabase.rpc( 'list_discoverable_focus_rooms', { p_visibility: 'all', p_subject: null } )
        : Promise.resolve( { data: [] } ),
      cat === 'all' || cat === 'groups'
        ? supabase
            .from( 'groups' )
            .select( 'id, name, description' )
            .ilike( 'name', cleanPattern )
            .limit( 8 )
        : Promise.resolve( { data: [] } ),
    ] );

    for ( const u of users ) {
      publicItems.push( {
        id: `user-${ u.id }`,
        scope: 'public',
        category: 'users',
        title: u.display_name || `@${ u.username }`,
        subtitle: `@${ u.username }${ u.bio ? ` · ${ u.bio.slice( 0, 48 ) }` : '' }`,
        route: `/u/${ u.username }`,
      } );
    }
    for ( const p of ( postsRes.data ?? [] ) as { id: string; title: string | null; content: string; post_type: string }[] ) {
      publicItems.push( {
        id: `post-${ p.id }`,
        scope: 'public',
        category: 'posts',
        title: p.title || p.content.slice( 0, 56 ),
        subtitle: `Community ${ p.post_type.replace( '_', ' ' ) }`,
        route: '/(tabs)/community',
      } );
    }
    for ( const r of ( roomsRes.data ?? [] ) as { id: string; name: string; subject_name: string | null; member_count: number }[] ) {
      if ( r.name.toLowerCase().includes( q ) || ( r.subject_name ?? '' ).toLowerCase().includes( q ) ) {
        publicItems.push( {
          id: `room-${ r.id }`,
          scope: 'public',
          category: 'rooms',
          title: r.name,
          subtitle: `${ r.member_count } studying${ r.subject_name ? ` · ${ r.subject_name }` : '' }`,
          route: '/(tabs)/timer?view=rooms',
        } );
      }
    }
    for ( const g of ( groupsRes.data ?? [] ) as { id: string; name: string; description: string | null }[] ) {
      publicItems.push( {
        id: `group-${ g.id }`,
        scope: 'public',
        category: 'groups',
        title: g.name,
        subtitle: g.description ? g.description.slice( 0, 52 ) : 'Study group',
        route: `/groups/${ g.id }`,
      } );
    }
  }

  return {
    personal: personal.slice( 0, 20 ),
    publicItems: publicItems.slice( 0, 20 ),
  };
}
