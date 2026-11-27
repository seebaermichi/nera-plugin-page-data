// One prefix for every message the plugin prints, matching the fleet's
// `⚠️ plugin-<name>: …` style, so a site owner can tell where a warning came
// from in a build log full of other plugins.
export function warn(message) {
    console.warn(`⚠️ plugin-page-data: ${message}`)
}

/**
 * The text of a warning about one page: which page, what went wrong, and
 * what the author can do about it.
 *
 * @param {string} page the page as the author knows it (its href or source path)
 * @param {string} what what went wrong
 * @param {string} todo what to do about it
 * @returns {string}
 */
export function formatPageWarning(page, what, todo) {
    return `${page}: ${what} — ${todo}`
}

/**
 * Print a warning about one page (see `formatPageWarning`).
 *
 * @param {string} page
 * @param {string} what
 * @param {string} todo
 */
export function warnPage(page, what, todo) {
    warn(formatPageWarning(page, what, todo))
}
