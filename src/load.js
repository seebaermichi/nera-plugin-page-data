import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'yaml'

// Loading data files. A loader is created once per build and owns that
// build's cache, so every file is read and parsed at most once however many
// pages name it, and the next build (`nera dev`) starts fresh. Failures are
// cached too: a missing file is looked up once, not once per page.

export const EXTENSIONS = ['.yaml', '.yml']

/** A path with forward slashes, as messages show it on every platform. */
export const toPosix = (p) => p.split(path.sep).join('/')

/**
 * The base path (without extension) a name points to inside the data folder,
 * or `null` when the name is not allowed: not a non-empty string, absolute,
 * with a `..` segment, or resolving outside the folder or to the folder itself.
 *
 * @param {string} dataFolder absolute data folder
 * @param {unknown} name the name from the frontmatter
 * @returns {string | null}
 */
export function resolveName(dataFolder, name) {
    if (typeof name !== 'string' || name.trim() === '') return null
    const trimmed = name.trim()
    if (path.isAbsolute(trimmed) || path.win32.isAbsolute(trimmed)) return null
    if (trimmed.split(/[\\/]/).includes('..')) return null
    const base = path.resolve(dataFolder, trimmed)
    const relative = path.relative(dataFolder, base)
    const outside = relative === '..' || relative.startsWith(`..${path.sep}`)
    if (relative === '' || outside || path.isAbsolute(relative)) return null
    return base
}

// The first line of a `yaml` error message, without the position suffix the
// result carries separately as `line`.
const yamlReason = (error) =>
    String(error.message).split('\n')[0].replace(/ at line \d+, column \d+:?$/, '')

function read(base, display) {
    for (const extension of EXTENSIONS) {
        const file = base + extension
        let text
        try {
            text = fs.readFileSync(file, 'utf8')
        } catch (error) {
            if (error.code === 'ENOENT') continue
            return { ok: false, reason: 'unreadable', file: display(file), message: error.message }
        }
        try {
            // An empty file (or one with only comments) parses to `null`; that
            // is a valid, empty data set, not an error.
            return { ok: true, value: parse(text), file: display(file) }
        } catch (error) {
            const line = error.linePos?.[0]?.line
            return {
                ok: false,
                reason: 'invalid-yaml',
                file: display(file),
                message: yamlReason(error),
                ...(line ? { line } : {}),
            }
        }
    }
    return { ok: false, reason: 'missing', file: display(base + EXTENSIONS[0]) }
}

/**
 * A loader bound to a fresh cache, for one build.
 *
 * `load(name)` returns
 * - `{ ok: true, value, file }` — the parsed YAML (`null` for an empty file);
 * - `{ ok: false, reason, file?, line?, message? }` with `reason`
 *   `'invalid-name'` (refused by `resolveName`, no `file`), `'missing'`
 *   (neither `.yaml` nor `.yml` exists; `file` names the `.yaml`),
 *   `'invalid-yaml'` (`line` 1-based when known) or `'unreadable'`.
 *
 * `file` is relative to `cwd`, with forward slashes, for messages. `.yaml` is
 * tried before `.yml`. Results are cached by resolved path, so `themes` and
 * `./themes` share one read.
 *
 * @param {{ dataFolder: string, cwd?: string }} options
 * @returns {(name: unknown) => object}
 */
export function createLoader({ dataFolder, cwd = process.cwd() }) {
    const cache = new Map()
    const display = (file) => toPosix(path.relative(cwd, file))

    return function load(name) {
        const base = resolveName(dataFolder, name)
        if (base === null) return { ok: false, reason: 'invalid-name' }
        if (!cache.has(base)) cache.set(base, read(base, display))
        return cache.get(base)
    }
}

/**
 * What a failed load means for the author, as the `what` and `todo` of a page
 * warning (`log.page` of @nera-static/plugin-utils/log).
 *
 * @param {unknown} name the name from the frontmatter
 * @param {{ reason: string, file?: string, line?: number, message?: string }} failure
 * @param {string} [folder] the data folder as the author wrote it, for messages
 * @returns {{ what: string, todo: string }}
 */
export function describeFailure(name, failure, folder = 'data') {
    const shown = JSON.stringify(name) ?? String(name)
    switch (failure.reason) {
        case 'invalid-name':
            return {
                what: `data file name ${shown} is not allowed`,
                todo: `use a name inside ${folder}/, without ".." or a leading "/"`,
            }
        case 'missing':
            return {
                what: `data file ${failure.file} not found (also tried .yml)`,
                todo: `create it or fix the name ${shown}`,
            }
        case 'invalid-yaml':
            return {
                what: `invalid YAML in ${failure.file}${failure.line ? ` at line ${failure.line}` : ''}: ${failure.message}`,
                todo: 'fix the file',
            }
        default:
            return {
                what: `cannot read ${failure.file}: ${failure.message}`,
                todo: 'check the file and its permissions',
            }
    }
}
