import path from 'path'
import { getConfig } from '@nera-static/plugin-utils'
import { warn } from './warn.js'

// `config/page-data.yaml` is optional and every key has a JS fallback
// (ROADMAP "Configuration"). `getConfig` returns `{}` for a missing file. A
// key with a bad value warns and falls back to its default rather than
// failing the build. The data folder is not a key of this file: it comes from
// `folders.data` in `config/app.yaml`, like `folders.plugins`.

export const CONFIG_FILE = 'page-data.yaml'
export const DEFAULT_DATA_FOLDER = 'data'

export function defaults() {
    return {
        frontmatter_key: 'page_data',
        meta_property_name: 'data',
    }
}

const isPlainObject = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)

const show = (value) => JSON.stringify(value)

const isName = (value) => typeof value === 'string' && value.trim() !== ''

/**
 * Merge a raw config object over the defaults, key by key. Both keys must be
 * non-empty strings; anything else warns and keeps the default. Unknown keys
 * warn and are ignored.
 *
 * @param {unknown} raw parsed `config/page-data.yaml`
 * @returns {{ frontmatter_key: string, meta_property_name: string }}
 */
export function normalizeConfig(raw) {
    const config = defaults()
    if (raw === null || raw === undefined) return config
    if (!isPlainObject(raw)) {
        warn(`config/${CONFIG_FILE}: expected a mapping at the top level, using defaults`)
        return config
    }

    for (const [key, value] of Object.entries(raw)) {
        if (!(key in config)) {
            warn(`config/${CONFIG_FILE}: ignoring unknown key ${show(key)}`)
            continue
        }
        // A key present but empty reads as null; treat it like an absent key.
        if (value === null) continue
        if (!isName(value)) {
            warn(`config/${CONFIG_FILE}: invalid ${key} ${show(value)}, using ${show(config[key])}`)
            continue
        }
        config[key] = value.trim()
    }
    return config
}

/**
 * The absolute data folder: `app.folders.data` (from `config/app.yaml`),
 * default `data`, resolved against `cwd`. A value that is not a non-empty
 * string warns and falls back to the default.
 *
 * @param {{ cwd?: string, app?: object }} [options]
 * @returns {string}
 */
export function resolveDataFolder({ cwd = process.cwd(), app } = {}) {
    const value = app?.folders?.data
    if (value === undefined || value === null) return path.resolve(cwd, DEFAULT_DATA_FOLDER)
    if (!isName(value)) {
        warn(`config/app.yaml: invalid folders.data ${show(value)}, using ${show(DEFAULT_DATA_FOLDER)}`)
        return path.resolve(cwd, DEFAULT_DATA_FOLDER)
    }
    return path.resolve(cwd, value.trim())
}

const configFile = (cwd, app) =>
    path.resolve(cwd, app?.folders?.config || 'config', CONFIG_FILE)

/**
 * Everything the hook needs from configuration: the frontmatter key that
 * names the data files, the meta property they land in, and the absolute data
 * folder. Called inside the hook, not at module scope, so each build (and
 * each test) sees the current files. `app.folders.config` is honoured when
 * set, like the rest of the pipeline.
 *
 * @param {{ cwd?: string, app?: object }} [options]
 * @returns {{ frontmatterKey: string, metaProperty: string, dataFolder: string }}
 */
export function loadConfig({ cwd = process.cwd(), app } = {}) {
    const config = normalizeConfig(getConfig(configFile(cwd, app)))
    return {
        frontmatterKey: config.frontmatter_key,
        metaProperty: config.meta_property_name,
        dataFolder: resolveDataFolder({ cwd, app }),
    }
}
