// The plugin's config: config/page-data.yaml in the site, every key optional.
// The readers of @nera-static/plugin-utils/config merge the file over
// defaults() key by key and warn about an unknown key or a bad value, which
// then keeps its default rather than failing the build. The data folder is not
// a key of this file: it comes from `folders.data` in config/app.yaml, like
// `folders.plugins`.
import path from 'node:path'
import { createConfigReader, loadPluginConfig } from '@nera-static/plugin-utils/config'
import { isText, textOr } from '@nera-static/plugin-utils/values'

/** The config file's name in the site's config folder, without `.yaml`. */
export const CONFIG_NAME = 'page-data'

/** The config file as the site owner knows it, the prefix of every config warning. */
export const CONFIG_FILE = `config/${CONFIG_NAME}.yaml`

/** The file `folders.data` lives in, the prefix of its warning. */
const APP_FILE = 'config/app.yaml'

/** The data folder when config/app.yaml sets no `folders.data`, relative to the site root. */
export const DEFAULT_DATA_FOLDER = 'data'

const DEFAULTS = Object.freeze({
    frontmatter_key: 'page_data',
    meta_property_name: 'data',
})

// Both keys must be non-empty strings; anything else warns and keeps the default.
const readName = (key) => (value, current, reader) =>
    isText(value) ? value.trim() : reader.bad(key, value, current)

const READERS = {
    frontmatter_key: readName('frontmatter_key'),
    meta_property_name: readName('meta_property_name'),
}

/** The full default config, a fresh copy on every call. */
export function defaults() {
    return structuredClone(DEFAULTS)
}

/**
 * The config from a parsed config/page-data.yaml: defaults() with every valid
 * key of `raw` over it. Pure apart from warnings; `normalizeConfig({})` is the
 * full default config.
 *
 * @param {unknown} raw the parsed file (`{}` when it is missing)
 * @param {{ warn?: (message: string) => void }} [options] where warnings go
 * @returns {{ frontmatter_key: string, meta_property_name: string }}
 */
export function normalizeConfig(raw, { warn } = {}) {
    return createConfigReader({ file: CONFIG_FILE, defaults: DEFAULTS, readers: READERS, warn }).normalize(raw)
}

/**
 * The absolute data folder: `app.folders.data` (from config/app.yaml),
 * default `data`, resolved against `cwd`. A value that is not a non-empty
 * string warns and falls back to the default (D4). The key belongs to
 * config/app.yaml, so its warning carries that file's prefix.
 *
 * @param {{ cwd?: string, app?: object, warn?: (message: string) => void }} [options]
 * @returns {string}
 */
export function resolveDataFolder({ cwd = process.cwd(), app, warn } = {}) {
    const value = app?.folders?.data
    if (value === undefined || value === null) return path.resolve(cwd, DEFAULT_DATA_FOLDER)
    const folder = textOr(value)
        ?? createConfigReader({ file: APP_FILE, defaults: {}, readers: {}, warn })
            .bad('folders.data', value, DEFAULT_DATA_FOLDER)
    return path.resolve(cwd, folder)
}

/**
 * Everything the hook needs from configuration: the frontmatter key that
 * names the data files, the meta property they land in, and the absolute data
 * folder. Called inside the hook, not at module scope, so each build (and
 * each test) sees the current files. `app.folders.config` is honoured when
 * set, like the rest of the pipeline.
 *
 * @param {{ cwd?: string, app?: object, warn?: (message: string) => void }} [options]
 * @returns {{ frontmatterKey: string, metaProperty: string, dataFolder: string }}
 */
export function loadConfig({ cwd = process.cwd(), app, warn } = {}) {
    const config = normalizeConfig(loadPluginConfig(CONFIG_NAME, { cwd, app }), { warn })
    return {
        frontmatterKey: config.frontmatter_key,
        metaProperty: config.meta_property_name,
        dataFolder: resolveDataFolder({ cwd, app, warn }),
    }
}
