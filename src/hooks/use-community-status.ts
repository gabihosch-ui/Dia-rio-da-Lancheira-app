import type { CommunityStatus } from '@/domain/models';
import { services } from '@/services';
import { useAuth } from '@/state/auth';
import { useLibrary } from '@/state/library';

import { useAsync } from './use-async';

const NONE: CommunityStatus = { canParticipate: false, suspendedUntil: null, canModerate: false };

/**
 * O que a pessoa pode fazer na comunidade, segundo o servidor.
 * Serve só para a interface: o banco recusa de qualquer forma quem não pode.
 */
export function useCommunityStatus(): CommunityStatus & { loaded: boolean } {
  const { session } = useAuth();
  const { access } = useLibrary();
  const status = useAsync(() => services.community.getStatus(), [session?.user.id, access.hasAccess]);
  return status.status === 'success' ? { ...status.data, loaded: true } : { ...NONE, loaded: false };
}
