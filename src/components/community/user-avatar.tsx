import { Image } from 'expo-image';

import { Avatar } from '@/components/ui/primitives';
import type { PublicProfile } from '@/domain/models';
import { colors } from '@/theme/tokens';

/** Foto de perfil quando existe; senão, as iniciais. */
export function UserAvatar({ profile, size = 40 }: { profile: Pick<PublicProfile, 'avatarInitials' | 'avatarUrl'>; size?: number }) {
  if (profile.avatarUrl) {
    return (
      <Image
        source={{ uri: profile.avatarUrl }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accentSoft }}
        contentFit="cover"
        accessibilityIgnoresInvertColors
        accessible={false}
      />
    );
  }
  return <Avatar initials={profile.avatarInitials} size={size} />;
}
