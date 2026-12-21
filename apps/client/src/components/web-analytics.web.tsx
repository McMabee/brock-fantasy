import { Analytics } from '@vercel/analytics/react';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import {
  analyticsPagePath,
  isAnalyticsOrigin,
  sanitizeAnalyticsEvent,
} from '../../public/ui/analytics-policy.js';

export function WebAnalytics() {
  const pathname = usePathname();
  const { tab } = useGlobalSearchParams();
  if (typeof window === 'undefined' || !isAnalyticsOrigin(window.location.origin)) return null;
  const path = analyticsPagePath(pathname, typeof tab === 'string' ? tab : undefined);
  return (
    <Analytics
      mode="production"
      debug={false}
      route={path}
      path={path}
      beforeSend={sanitizeAnalyticsEvent}
    />
  );
}
