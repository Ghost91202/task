import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { getVocabulary } from '../utils/roleIntelligence';
import { socialProfileRepository } from '../repositories/socialProfileRepository';
import { isSupabaseConfigured } from '../services/supabase/client';
import { fetchWithCache } from '../utils/queryCache';
import type { EditableSocialProfile } from '../types/social';

export function useWorkspaceIdentity() {
  const user = useAuthStore(s => s.user);
  const guest = useAuthStore(s => s.isGuest);
  const persona = useSettingsStore(s => s.userPersona);
  const role = useSettingsStore(s => s.jobRole);
  const owner = guest ? undefined : user?.id;
  const [snapshot, setSnapshot] = useState<{owner:string; profile:EditableSocialProfile|null}>();
  useFocusEffect(useCallback(() => {
    if (!owner || !isSupabaseConfigured) return;
    let active = true;
    void fetchWithCache({
      userId: owner, namespace: 'own_profile', staleTimeMs: 300000,
      fetcher: () => socialProfileRepository.getOwnEditableProfile(owner),
    }).then(({data}) => {
      if (active) setSnapshot({owner, profile:data});
    }).catch(() => { if (active) setSnapshot(undefined); });
    return () => { active = false; };
  }, [owner]));
  const socialProfile = owner && snapshot?.owner === owner ? snapshot.profile : null;
  return {
    socialProfile,
    displayName: socialProfile?.display_name || user?.display_name || getVocabulary(persona,role).guestDisplayName,
    username: socialProfile?.username || user?.username || null,
  };
}
