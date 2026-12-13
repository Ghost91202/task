import React from 'react';
import { useRouter } from 'expo-router';
import { Button } from '../ui/Button';

export function LiveStudySession( { roomId }: { roomId: string; host?: boolean; userId?: string } ) {
  const router = useRouter();
  return (
    <Button
      title="Open dedicated study room"
      variant="outline"
      size="sm"
      onPress={() => router.push( `/rooms/${ roomId }` as never )}
    />
  );
}
