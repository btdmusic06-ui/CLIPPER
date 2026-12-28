/** Public browser Studio is explicitly opt-in; local development is still enabled by default.
 * next.config.ts embeds this non-secret build-time flag into the site and client UI.
 */
export const WEB_STUDIO_ENABLED = process.env.CLIPPER_WEB_STUDIO_ENABLED === '1';
