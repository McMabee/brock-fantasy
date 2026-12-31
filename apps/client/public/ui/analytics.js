import {
  analyticsPagePath,
  isAnalyticsOrigin,
  sanitizeAnalyticsEvent,
} from './analytics-policy.js';

// - Standalone authentication and policy documents do not mount the React layout
if (isAnalyticsOrigin(window.location.origin)) {
  const path = analyticsPagePath(window.location.pathname);
  if (path && !document.querySelector('script[src="/_vercel/insights/script.js"]')) {
    window.va ||= function (event, properties) {
      (window.vaq ||= []).push([event, properties]);
    };
    window.va('beforeSend', sanitizeAnalyticsEvent);
    window.va('pageview', { route: path, path });
    const script = document.createElement('script');
    script.src = '/_vercel/insights/script.js';
    script.defer = true;
    script.dataset.disableAutoTrack = '1';
    document.head.appendChild(script);
  }
}
