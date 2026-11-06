import { create } from 'zustand';
import { subjectRepository } from '../repositories/subjectRepository';
import type { Subject, CreateSubjectPayload } from '../types';

interface SubjectState {
  subjects: Subject[];
  isLoading: boolean;
  selectedSubject: Subject | null;
  clearSubjects: () => void;
  loadSubjects: ( userId: string ) => Promise<void>;
  createSubject: ( userId: string, payload: CreateSubjectPayload ) => Promise<Subject>;
  updateSubject: ( userId: string, id: string, updates: Partial<Subject> ) => Promise<void>;
  deleteSubject: ( userId: string, id: string ) => Promise<void>;
  selectSubject: ( subject: Subject | null ) => void;
}

export const useSubjectStore = create<SubjectState>( ( set, get ) => ( {
  subjects: [],
  isLoading: false,
  selectedSubject: null,
  clearSubjects: () => set( { subjects: [], selectedSubject: null } ),

  loadSubjects: async ( userId: string ) => {
    set( { isLoading: true } );
    try {
      const list = await subjectRepository.getAll( userId );
      set( { subjects: list, isLoading: false } );
    } catch {
      set( { isLoading: false } );
    }
  },

  createSubject: async ( userId: string, payload: CreateSubjectPayload ) => {
    const newSubject = await subjectRepository.create( userId, payload );
    set( { subjects: [ ...get().subjects, newSubject ] } );
    return newSubject;
  },

  updateSubject: async ( userId: string, id: string, updates: Partial<Subject> ) => {
    await subjectRepository.update( id, updates, userId );
    set( {
      subjects: get().subjects.map( ( s ) => ( s.id === id ? { ...s, ...updates } : s ) ),
    } );
  },

  deleteSubject: async ( userId: string, id: string ) => {
    await subjectRepository.delete( id, userId );
    set( {
      subjects: get().subjects.filter( ( s ) => s.id !== id ),
      selectedSubject: get().selectedSubject?.id === id ? null : get().selectedSubject,
    } );
  },

  selectSubject: ( subject ) => {
    set( { selectedSubject: subject } );
  },
} ) );
