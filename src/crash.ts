/**
 * Crash reporting.
 *
 * Off unless EXPO_PUBLIC_SENTRY_DSN is set, which means it is off right now
 * and the app behaves exactly as if this file did not exist. That is
 * deliberate: nobody should have to sign up for anything to run this.
 *
 * The DSN is a public value by design — it only permits writing events — so
 * unlike the Places key it is fine in the bundle.
 *
 * Note on what gets sent: plan codes, venue names and the names people type
 * are all ordinary app data that can end up in a breadcrumb or an error
 * message. sendDefaultPii stays off, and beforeSend drops the one field most
 * likely to carry something personal.
 */
import * as Sentry from '@sentry/react-native';

const DSN = (process.env.EXPO_PUBLIC_SENTRY_DSN ?? '').trim();

export const crashReportingEnabled = DSN.length > 0;

let started = false;

/** Call once, as early as possible. Safe to call again; does nothing after the first. */
export function startCrashReporting(): void {
  if (started || !crashReportingEnabled) return;
  started = true;
  try {
    Sentry.init({
      dsn: DSN,
      // Traces cost money and this app has no performance problem worth
      // paying to watch. Turn it up if that changes.
      tracesSampleRate: 0,
      sendDefaultPii: false,
      beforeSend(event) {
        // The username field is the name someone typed to join a night. It is
        // not needed to debug a crash.
        if (event.user) delete event.user.username;
        return event;
      },
    });
  } catch {
    // A broken reporter must never be the thing that breaks the app.
    started = false;
  }
}

/** Reports a handled problem worth knowing about. No-op when disabled. */
export function reportProblem(error: unknown, context?: Record<string, unknown>): void {
  if (!crashReportingEnabled || !started) return;
  try {
    Sentry.captureException(error instanceof Error ? error : new Error(String(error)), {
      extra: context,
    });
  } catch {
    // Swallow: reporting an error must not raise one.
  }
}
