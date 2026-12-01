import { createLogger } from '@nera-static/plugin-utils/log'
import { loadConfig } from './src/config.js'
import { addPageData } from './src/pages.js'

// Every message starts with `⚠️ plugin-page-data:`; a page warning names the
// page, what went wrong and what to do.
const log = createLogger('plugin-page-data')

/**
 * The plugin's only hook. Synchronous, and it returns a fresh array of the
 * same length and order: core silently drops any other shape. The config is
 * read on every call, so each build sees the current files.
 *
 * @param {{ app?: object, pagesData?: Array<{ content: string, meta: object }> }} [data]
 * @returns {Array<{ content: string, meta: object }>}
 */
export function getMetaData({ app = {}, pagesData = [] } = {}) {
    const cwd = process.cwd()
    const config = loadConfig({ cwd, app, warn: log.warn })
    return addPageData({ app, pagesData, config, log, cwd })
}
