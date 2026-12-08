import { create } from 'zustand';
import { subjectRepository } from '../repositories/subjectRepository';
import type { Subject, CreateSubjectPayload, SubjectDeleteStrategy } from '../types';

interface SubjectState {
  subjects: Subject[];
  allSubjects: Subject[];
  isLoading: boolean;
  selectedSubject: Subject | null;
  clearSubjects: () => void;
  loadSubjects: ( userId: string ) => Promise<void>;
  createSubject: ( userId: string, payload: CreateSubjectPayload ) => Promise<Subject>;
  updateSubject: ( userId: string, id: string, updates: Partial<Subject> ) => Promise<void>;
  archiveSubject: ( userId: string, id: string, archived: boolean ) => Promise<void>;
  deleteSubject: (
    userId: string,
    id: string,
    strategy?: SubjectDeleteStrategy,
    reassignSubjectId?: string | null
  ) => Promise<void>;
  selectSubject: ( subject: Subject | null ) => void;
}

export const useSubjectStore = create<SubjectState>( ( set, get ) => ( {
  subjects: [],
  allSubjects: [],
  isLoading: false,
  selectedSubject: null,
  clearSubjects: () => set( { subjects: [], allSubjects: [], selectedSubject: null } ),

  loadSubjects: async ( userId: string ) => {
    set( { isLoading: true } );
    try {
      const all = await subjectRepository.getAll( userId, false, true );
      set( {
        allSubjects: all,
        subjects: all.filter( ( s ) => !s.is_archived ),
        isLoading: false,
      } );
    } catch {
      set( { isLoading: false } );
    }
  },

  createSubject: async ( userId: string, payload: CreateSubjectPayload ) => {
    const newSubject = await subjectRepository.create( userId, payload );
    const nextAll = [ ...get().allSubjects, newSubject ];
    set( {
      allSubjects: nextAll,
      subjects: nextAll.filter( ( s ) => !s.is_archived ),
    } );
    return newSubject;
  },

  updateSubject: async ( userId: string, id: string, updates: Partial<Subject> ) => {
    await subjectRepository.update( id, updates, userId );
    const nextAll = get().allSubjects.map( ( s ) => ( s.id === id ? { ...s, ...updates } : s ) );
    set( {
      allSubjects: nextAll,
      subjects: nextAll.filter( ( s ) => !s.is_archived ),
      selectedSubject:
        get().selectedSubject?.id === id ? { ...get().selectedSubject!, ...updates } : get().selectedSubject,
    } );
  },

  archiveSubject: async ( userId: string, id: string, archived: boolean ) => {
    const updates: Partial<Subject> = {
      is_archived: archived,
      archived_at: archived ? new Date().toISOString() : null,
    };
    await subjectRepository.archive( id, archived, userId );
    const nextAll = get().allSubjects.map( ( s ) => ( s.id === id ? { ...s, ...updates } : s ) );
    set( {
      allSubjects: nextAll,
      subjects: nextAll.filter( ( s ) => !s.is_archived ),
      selectedSubject:
        archived && get().selectedSubject?.id === id ? null : get().selectedSubject,
    } );
  },

  deleteSubject: async (
    userId: string,
    id: string,
    strategy: SubjectDeleteStrategy = 'unlink',
    reassignSubjectId: string | null = null
  ) => {
    await subjectRepository.delete( id, userId, strategy, reassignSubjectId );
    const nextAll = await subjectRepository.getAll( userId, false, true );
    set( {
      allSubjects: nextAll,
      subjects: nextAll.filter( ( s ) => !s.is_archived ),
      selectedSubject: get().selectedSubject?.id === id ? null : get().selectedSubject,
    } );
  },

  selectSubject: ( subject ) => {
    set( { selectedSubject: subject } );
  },
} ) );
