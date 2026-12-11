/**
 * Navigation guards for the main window.
 *
 * The renderer must never navigate away from the app page, and must never
 * open new windows. A navigated window would keep the preload bridge attached
 * to untrusted content.
 */

/** Mirrored from preload/constants/ipcChannels.ts (main cannot import preload) */
const LINKS_OPEN_REQUEST = 'links:open-request';

/**
 * True only when targetUrl is the app's own page. Compares protocol, host and
 * pathname, and ignores hash and query. Invalid URLs return false.
 */
export function isAppNavigation(targetUrl: string, appUrl: string): boolean {
  try {
    const target = new URL(targetUrl);
    const app = new URL(appUrl);
    return (
      target.protocol === app.protocol &&
      target.host === app.host &&
      target.pathname === app.pathname
    );
  } catch {
    return false;
  }
}

/**
 * Blocks will-navigate and will-redirect to anything but the app page, and
 * denies every new window. http(s) targets go to the renderer's link opener,
 * which picks the system browser or the repo's Chrome profile.
 *
 * Before the first load getAppUrl() is empty, and nothing is blocked. Programmatic
 * loadURL and loadFile calls do not fire will-navigate, so the initial load is
 * unaffected either way.
 */
export function attachNavigationGuards(
  contents: Electron.WebContents,
  getAppUrl: () => string
): void {
  const guard = (event: { preventDefault: () => void }, url: string): void => {
    const appUrl = getAppUrl();
    if (appUrl && !isAppNavigation(url, appUrl)) {
      event.preventDefault();
    }
  };
  contents.on('will-navigate', guard);
  contents.on('will-redirect', guard);

  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      // The renderer's opener knows the repo and its Chrome profile choice
      contents.send(LINKS_OPEN_REQUEST, url);
    }
    return { action: 'deny' };
  });
}
