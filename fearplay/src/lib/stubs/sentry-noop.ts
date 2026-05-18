// Stub for @sentry/react — used only when VITE_SENTRY_DSN is not set.
// This prevents Vite dev server from crashing when @sentry/react is not installed.
export const init = () => {};
export const captureException = () => {};
export const captureMessage = () => {};
export const setUser = () => {};
export const setTag = () => {};
export const setExtra = () => {};
export const addBreadcrumb = () => {};
export const configureScope = () => {};
export const withScope = (cb: (scope: unknown) => void) => cb({});
export const BrowserTracing = class {};
export const Replay = class {};
export default {
  init, captureException, captureMessage, setUser, setTag, setExtra,
  addBreadcrumb, configureScope, withScope, BrowserTracing, Replay,
};
