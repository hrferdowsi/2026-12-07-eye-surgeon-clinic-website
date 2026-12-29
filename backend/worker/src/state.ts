// The built public pages in the state of their language's online services (cr-11-T110;
// openapi.yaml Q20; BA-148, BA-159, BA-160; D58). The build writes each page once per state under
// /_state/<code>/; only the Worker reads those files, at the page's normal address.

/** `/_state/` is not an address of the site, however it is spelled: every segment is looked at, an
 *  encoded slash or backslash included, so no spelling reaches the files from outside. */
export function isStatePath(path: string): boolean {
  return path.split(/\/|\\|%2f|%5c/i).some((segment) => segment.toLowerCase() === '_state')
}
