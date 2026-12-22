// The build output's JSON files (out/manifest.json, site.config.json, web-render.json), imported by
// index.ts and bundled when the Worker is built. Declared here so the type check passes on a clean
// checkout, before `npm run build` writes them; their content is checked where it is used
// (parseConfig, parseRenderData, contentSecurityPolicy).
declare module '*.json' {
  const value: unknown
  export = value
}
