import { useState } from 'react';
import { api } from '../api';
import { loadProfile, saveProfile } from '../session';

export function useLeaderboardProfile() {
  const [profile, setProfile] = useState(loadProfile);
  const [enabled, setEnabled] = useState(profile !== null);

  return {
    enabled,
    setEnabled,
    publicName: profile?.profile.name,
    async tokenFor(name: string) {
      if (!enabled) return undefined;
      if (profile) return profile.token;
      const saved = await api.createProfile(name);
      saveProfile(saved);
      setProfile(saved);
      return saved.token;
    },
  };
}

export function LeaderboardOptIn({ profile }: { profile: ReturnType<typeof useLeaderboardProfile> }) {
  return (
    <label className="field">
      <span className="inline">
        <input type="checkbox" checked={profile.enabled} onChange={e => profile.setEnabled(e.target.checked)} />
        Include this game in the leaderboard
      </span>
      {profile.enabled && (
        <span className="field__hint">
          {profile.publicName ? `Your public leaderboard name is ${profile.publicName}.` : 'Your name and best score will be public.'}
        </span>
      )}
    </label>
  );
}
