// The work of the hook: every page whose frontmatter names data files gets
// them under `meta.<metaProperty>.<name>`, translated fields resolved to the
// page's language. Pages are handled in order, so the warnings follow page
// order. A page without the frontmatter key is returned as it is; any other
// page becomes a new page object with a new meta, so `pagesData` is never
// mutated.
import path from 'node:path'
import { siteLanguages } from '@nera-static/plugin-utils/lang'
import { isPlainObject, textOr } from '@nera-static/plugin-utils/values'
import { resolveLanguages } from './lang.js'
import { createLoader, describeFailure, toPosix } from './load.js'

const show = (value) => JSON.stringify(value) ?? String(value)

// The page as the author knows it in warnings: its URL, else its source file.
const pageLabel = (meta) => meta?.href || meta?.fullPath || '(unknown page)'

// The data folder as the author sees it in messages: relative to the site
// root, with forward slashes (`data`, `content/data`).
const folderLabel = (cwd, dataFolder) => toPosix(path.relative(cwd, dataFolder)) || '.'

/**
 * The names a page's frontmatter value asks for, or `null` (after a warning)
 * when the value is neither a name nor a list.
 */
function namesOf(value, { page, frontmatterKey, log }) {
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
 * files with `<frontmatterKey>` (a name or a list of names). Returns a fresh
 * array of the same length and order.
 *
 * @param {object} options
 * @param {object} options.app the site's app data
 * @param {Array<{ content: string, meta: object }>} options.pagesData
 * @param {{ frontmatterKey: string, metaProperty: string, dataFolder: string }} options.config from `loadConfig`
 * @param {{ page: (page: string, what: string, todo: string) => void }} options.log from `createLogger`
 * @param {string} [options.cwd] the site root
 * @returns {Array<{ content: string, meta: object }>}
 */
export function addPageData({ app, pagesData, config, log, cwd = process.cwd() }) {
    const { frontmatterKey, metaProperty, dataFolder } = config
    // A fresh loader per build: each file is read once, and a `nera dev`
    // rebuild never sees stale data.
    const load = createLoader({ dataFolder, cwd })
    const folder = folderLabel(cwd, dataFolder)
    const languages = siteLanguages(app)
    const fallback = textOr(app?.lang)
    // One fallback warning per file + field path + missing language, however
    // many pages and list entries hit it.
    const reported = new Set()

    return (pagesData || []).map((page) => {
        const meta = page?.meta
        if (!isPlainObject(meta) || meta[frontmatterKey] === undefined) return page

        const label = pageLabel(meta)
        const names = namesOf(meta[frontmatterKey], { page: label, frontmatterKey, log })
        if (names === null) return page

        // An object already set in the frontmatter is merged into; any other
        // value (a string, a list, a date) is kept as it is and nothing is
        // loaded into it.
        const existing = meta[metaProperty]
        if (existing !== undefined && !isPlainObject(existing)) {
            log.page(
                label,
                `meta.${metaProperty} is already set to ${show(existing)}, so ${frontmatterKey} is not loaded`,
                'rename that frontmatter key or set meta_property_name in config/page-data.yaml',
            )
            return page
        }

        const lang = textOr(meta.lang) ?? fallback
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
