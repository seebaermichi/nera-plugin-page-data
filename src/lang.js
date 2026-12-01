// Language maps. A translated field in a data file is a map whose keys are
// languages of the site, e.g. `audience: { en, de, es }`. Per page, every such
// map is replaced by the value for the page's language, or the fallback
// language's value when the page's is missing. Any other value is copied as
// it is, so the cached data a loader holds is never changed and every page
// gets its own objects. Only a plain object can be a language map, so a YAML
// timestamp (a `Date`) stays a value even where it sits next to translations.
import { isLanguageMap } from '@nera-static/plugin-utils/lang'
import { isPlainObject } from '@nera-static/plugin-utils/values'

// `null` and `undefined` count as missing: `de:` with no value in YAML is an
// untranslated field, not an empty translation.
const has = (map, language) =>
    Object.hasOwn(map, language) && map[language] !== null && map[language] !== undefined

const join = (path, key) => (path === '' ? key : `${path}.${key}`)

/**
 * Resolve every language map in `value` for one page, at any depth (objects
 * and lists, lists of objects included). The page language's value wins;
 * when it is missing, the fallback's value is used; when both are missing the
 * field becomes `undefined`. Each missing language is reported once per
 * field path through `onMissing(path)`, with list indices collapsed to `[]`
 * (`themes[].audience`), so a long list warns once rather than per entry.
 * The input is never mutated.
 *
 * @param {unknown} value parsed data
 * @param {object} options
 * @param {string} options.lang the page language (`meta.lang || app.lang`)
 * @param {string} options.fallback the site language (`app.lang`)
 * @param {Set<string>} options.languages from `siteLanguages(app)` of @nera-static/plugin-utils/lang
 * @param {(path: string, details: { lang: string, fallback: string, resolved: boolean }) => void} [options.onMissing]
 *        `resolved` is false when the fallback is missing too
 * @param {string} [options.path] the path of `value` itself, e.g. the data name
 * @returns {unknown}
 */
export function resolveLanguages(value, { lang, fallback, languages, onMissing = () => {}, path = '' }) {
    const reported = new Set()

    const walk = (node, at) => {
        if (Array.isArray(node)) return node.map((item) => walk(item, `${at}[]`))
        if (!isPlainObject(node)) return node

        if (isLanguageMap(node, languages)) {
            if (has(node, lang)) return walk(node[lang], at)
            const resolved = has(node, fallback)
            if (!reported.has(at)) {
                reported.add(at)
                onMissing(at, { lang, fallback, resolved })
            }
            return resolved ? walk(node[fallback], at) : undefined
        }

        const copy = Object.getPrototypeOf(node) === null ? Object.create(null) : {}
        // defineProperty, not assignment: a YAML key `__proto__` stays an own
        // field instead of replacing the copy's prototype.
        for (const [key, child] of Object.entries(node)) {
            Object.defineProperty(copy, key, {
                value: walk(child, join(at, key)),
                enumerable: true,
                writable: true,
                configurable: true,
            })
        }
        return copy
    }

    return walk(value, path)
}
