import path from 'node:path'
import { createLogger } from '@nera-static/plugin-utils/log'
import { loadConfig } from './src/config.js'
import { siteLanguages, resolveLanguages } from './src/lang.js'
import { createLoader, describeFailure } from './src/load.js'

// The plugin's only hook. Synchronous, and it returns a fresh array of the
// same length and order: core silently drops any other shape. Configuration
// and the loader's cache are created per call, so each build reads the
// current files once and a `nera dev` rebuild never sees stale data. Pages
// are handled in order, so the warnings follow page order.

// Every message starts with `⚠️ plugin-page-data:`; a page warning names the
// page, what went wrong and what to do (`log.page`, D5).
const log = createLogger('plugin-page-data')

const isPlainObject = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)

const show = (value) => JSON.stringify(value) ?? String(value)

const trimmed = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined)

// The page as the author knows it, for warnings (D4).
const pageLabel = (meta) => meta?.href || meta?.fullPath || '(unknown page)'

// The data folder as the author sees it in messages: relative to the site
// root, with forward slashes (`data`, `content/data`).
const folderLabel = (cwd, dataFolder) =>
    path.relative(cwd, dataFolder).split(path.sep).join('/') || '.'

/**
 * The names a page's frontmatter value asks for, or `null` (after a warning)
 * when the value is neither a name nor a list.
 */
function namesOf(value, { page, frontmatterKey }) {
    if (typeof value === 'string') return [value]
    if (Array.isArray(value)) return value
    const what = value === null
        ? `${frontmatterKey} is empty`
        : `${frontmatterKey} must be a name or a list of names, got ${show(value)}`
    log.page(page, what, `write e.g. "${frontmatterKey}: themes"`)
    return null
}

/**
 * Add `meta.<metaProperty>.<name>` to every page whose frontmatter names data
 * files with `<frontmatterKey>` (a name or a list of names). Pages without it
 * are returned as they are; the others are new page objects with a new meta,
 * so `pagesData` is never mutated.
 *
 * @param {{ app: object, pagesData: Array<{ content: string, meta: object }> }} data
 * @returns {Array<{ content: string, meta: object }>}
 */
export function getMetaData({ app = {}, pagesData = [] } = {}) {
    const cwd = process.cwd()
    const { frontmatterKey, metaProperty, dataFolder } = loadConfig({ cwd, app, warn: log.warn })
    const load = createLoader({ dataFolder, cwd })
    const folder = folderLabel(cwd, dataFolder)
    const languages = siteLanguages(app)
    const fallback = trimmed(app?.lang)
    // D3: one fallback warning per file + field path + missing language,
    // however many pages and list entries hit it.
    const reported = new Set()

    return (pagesData || []).map((page) => {
        const meta = page?.meta
        if (!isPlainObject(meta) || meta[frontmatterKey] === undefined) return page

        const label = pageLabel(meta)
        const names = namesOf(meta[frontmatterKey], { page: label, frontmatterKey })
        if (names === null) return page

        // D6: merge into an object already set in the frontmatter, keep any
        // other value as it is and load nothing into it.
        const existing = meta[metaProperty]
        if (existing !== undefined && !isPlainObject(existing)) {
            log.page(
                label,
                `meta.${metaProperty} is already set to ${show(existing)}, so ${frontmatterKey} is not loaded`,
                'rename that frontmatter key or set meta_property_name in config/page-data.yaml',
            )
            return page
        }

        const lang = trimmed(meta.lang) || fallback
        const data = { ...existing }
        const done = new Set()

        for (const entry of names) {
            if (typeof entry !== 'string') {
                log.page(label, `${frontmatterKey} entry ${show(entry)} is not a name`, 'use a data file name such as "themes"')
                continue
            }
            const name = entry.trim()
            // A name listed twice is loaded once (and warns once).
            if (done.has(name)) continue
            done.add(name)

            const result = load(entry)
            if (!result.ok) {
                const { what, todo } = describeFailure(entry, result, folder)
                log.page(label, what, todo)
                continue
            }

            const value = resolveLanguages(result.value, {
                lang,
                fallback,
                languages,
                path: name,
                onMissing: (field, { resolved }) => {
                    const key = `${result.file}\0${field}\0${lang}`
                    if (reported.has(key)) return
                    reported.add(key)
                    const outcome = resolved ? `using "${fallback}"` : `and no "${fallback}" either, left empty`
                    log.page(
                        label,
                        `${result.file}: ${field} has no "${lang}" value, ${outcome}`,
                        `add the "${lang}" translation`,
                    )
                },
            })

            if (Object.hasOwn(existing || {}, name)) {
                log.page(
                    label,
                    `meta.${metaProperty}.${name} from the frontmatter is replaced by ${result.file}`,
                    'rename one of them',
                )
            }
            // defineProperty, not assignment: a name `__proto__` stays an own
            // key instead of replacing the object's prototype.
            Object.defineProperty(data, name, { value, enumerable: true, writable: true, configurable: true })
        }

        return { ...page, meta: { ...meta, [metaProperty]: data } }
    })
}
