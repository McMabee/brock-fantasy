import { ASSOCIATION_INSTAGRAM_URL } from '../lib/association';
import { emailDeliveryNotice } from './email-delivery-notice';
import { VARSITY_PROGRAMS } from '@brock-fantasy/domain';
import { helpMenuMarkup } from './help-menu';

const escape = (value: string) =>
  value.replace(
    /[&<>"']/gu,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export type TesterView = 'sign-in' | 'activate' | 'recover' | 'reset';
export function testerPage(
  view: TesterView,
  message = '',
  status = 200,
  cookies: string[] = [],
  csrf = '',
  returnTo = '',
  theme: 'light' | 'dark' = 'dark',
): Response {
  const heading = {
    'sign-in': 'Sign In',
    activate: 'Create Your Account',
    recover: 'Reset Your Password',
    reset: 'Choose a New Password',
  }[view];
  const action =
    { 'sign-in': 'sign-in', activate: 'sign-up', recover: 'recover', reset: 'update-password' }[
      view
    ] + (returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : '');
  const html = `<!doctype html>
<html lang="en" data-brock-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${heading} | Brock Fantasy</title><script type="module" src="/ui/analytics.js"></script>
<link rel="stylesheet" href="/beta-auth/entry.css"><script src="/ui/help-menu.js" defer></script>${view === 'activate' ? '<script src="/beta-auth/participation.js" defer></script>' : ''}<link rel="stylesheet" href="/ui/privacy.css"><script src="/ui/privacy.js" defer></script></head><body data-bf-cookie-auto>
<header><a class="auth-brand" href="https://www.brockfantasy.ca"><img src="/ui/logo-${theme}.png" width="38" height="44" alt="">BROCK FANTASY</a><span>2026–27 SEASON</span>${helpMenuMarkup()}</header>
<div class="auth-layout"><aside class="auth-intro"><p class="eyebrow">SIX PROGRAMS. ONE COMPETITION.</p><h2>Your season.<br>Your team.</h2><p>Draft Brock athletes. Build your lineup.<br>Follow every point with your league.</p><div class="auth-sports"><span>HOCKEY</span><span>BASKETBALL</span><span>VOLLEYBALL</span></div></aside>
<main>${view === 'activate' || view === 'sign-in' ? `<nav class="auth-tabs" aria-label="Account access"><a href="/auth?mode=sign-in${returnTo ? `&amp;next=${encodeURIComponent(returnTo)}` : ''}"${view === 'sign-in' ? ' aria-current="page"' : ''}>Sign in</a><a href="/auth?mode=sign-up${returnTo ? `&amp;next=${encodeURIComponent(returnTo)}` : ''}"${view === 'activate' ? ' aria-current="page"' : ''}>Create an account</a></nav>` : ''}<p class="eyebrow">Brock Multi-Sport Fantasy</p><h1>${heading}</h1>
<p>${view === 'activate' ? 'Register for Brock Sports Fantasy, verify your email, and join your league.' : view === 'recover' ? 'Enter your account email to request password reset instructions. Open the newest reset link in the same browser you use here.' : view === 'reset' ? 'Choose a new password for your Brock Fantasy account.' : 'Sign in to join your leagues and manage your teams.'}</p>
${message ? `<p role="status" class="notice">${escape(message)}</p>` : ''}
${view === 'activate' || view === 'recover' ? emailDeliveryNotice() : ''}
<form method="post" action="/api/auth/${action}"><input type="hidden" name="csrf" value="${escape(csrf)}">
${view !== 'reset' ? '<label>Email<input name="email" type="email" autocomplete="email" maxlength="320" required></label>' : ''}
${
  view === 'activate'
    ? `<label>Full name<input name="displayName" maxlength="60" autocomplete="name" required></label>
<fieldset class="participation"><legend>Varsity participation</legend>
<label class="check"><input type="checkbox" id="varsity-toggle">I am a Brock varsity athlete or coach</label>
<label>Your role<select name="varsityRole"><option value="none">Neither athlete nor coach</option><option value="athlete">Varsity athlete</option><option value="coach">Varsity coach</option><option value="athlete_coach">Athlete and coach</option></select></label>
<fieldset class="varsity-programs"><legend>Your Brock varsity program(s)</legend><p>Select every team you play for or coach. You cannot select athletes from these teams.</p>
<div class="program-checkboxes" role="group" aria-label="Your Brock varsity programs">
${Object.entries(VARSITY_PROGRAMS)
  .map(
    ([code, name]) =>
      `<label class="check"><input type="checkbox" name="varsityPrograms" value="${code}">${escape(name)}</label>`,
  )
  .join('')}
</div></fieldset></fieldset><label class="honeypot" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>`
    : ''
}
${view !== 'recover' ? `<label>Password<input name="password" type="password" minlength="8" maxlength="512" autocomplete="${view === 'sign-in' ? 'current-password' : 'new-password'}" required></label>` : ''}
${view === 'activate' || view === 'reset' ? `<label class="check"><input type="checkbox" name="eligibilityAttested" value="true" ${view === 'activate' ? 'required' : ''}>I am 18 or turn 18 this calendar year.</label>${view === 'reset' ? '<p>Existing accounts only need this confirmation if eligibility has not been recorded yet.</p>' : ''}` : ''}
${view === 'activate' ? '<p>Read the application <a href="/policies/terms-of-use.html">terms</a> and <a href="/policies/privacy-notice.html">privacy notice</a> before activation. These policy drafts remain pending operator approval.</p>' : ''}
<button type="submit">${view === 'sign-in' ? 'Sign In' : view === 'activate' ? 'Create Account' : view === 'recover' ? 'Send Reset Instructions' : 'Save Password'}</button></form>
<nav class="auth-links" aria-label="Account help">${view === 'sign-in' ? '<a href="/forgot-password">Forgot password?</a>' : ''}${view === 'recover' || view === 'reset' ? '<a href="/auth?mode=sign-in">Sign in</a>' : ''}<a href="https://www.brockfantasy.ca">Return to Landing Page</a><a href="${ASSOCIATION_INSTAGRAM_URL}" target="_blank" rel="noopener noreferrer" aria-label="Brock Fantasy Association on Instagram: @therealbrockfantasy">Association Instagram</a><button type="button" class="cookie-settings-link" data-bf-cookie-settings>Cookie settings</button></nav></main></div></body></html>`;
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store, private',
    vary: 'Cookie',
    'referrer-policy': 'strict-origin',
    'x-content-type-options': 'nosniff',
    'content-security-policy':
      "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  });
  cookies.forEach((value) => headers.append('set-cookie', value));
  return new Response(html, { status, headers });
}
