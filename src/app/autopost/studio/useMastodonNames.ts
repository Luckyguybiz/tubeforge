'use client';

import { useEffect, useRef, useState } from 'react';
import { studioRequest } from './studio-api';

/**
 * Names of the connected mastodon.social accounts by grant id (mastodon.social:<number>). The studio keeps the number
 * only, so the name is asked from Mastodon when the list opens. Until the answer comes, and when it does not, the
 * list shows the number.
 */
export function useMastodonNames(accountIds: readonly string[]): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());
  const list = accountIds.join('\n');
  useEffect(() => {
    for (const accountId of list ? list.split('\n') : []) {
      if (asked.current.has(accountId)) continue;
      asked.current.add(accountId);
      studioRequest<{ acct: string }>('/mastodon/profile', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId }),
      }).then(result => {
        if (typeof result.acct === 'string' && result.acct) setNames(current => ({ ...current, [accountId]: result.acct }));
      }).catch(() => {
        // The number stays.
      });
    }
  }, [list]);
  return names;
}
