import path from 'node:path'
import { describe, it, expect, beforeEach } from 'vitest'
import { getConfig } from '@nera-static/plugin-utils'
import { captureConsole, tempDir, useSiteCwd, writeFiles } from '@nera-static/test-utils'
import { defaults, loadConfig, normalizeConfig, resolveDataFolder } from '../src/config.js'

let warnings

beforeEach(() => {
    warnings = captureConsole('warn')
})

describe('normalizeConfig', () => {
    it('returns the defaults for an empty or missing config', () => {
        expect(normalizeConfig({})).toEqual(defaults())
        expect(normalizeConfig(null)).toEqual(defaults())
        expect(normalizeConfig(undefined)).toEqual(defaults())
        expect(warnings()).toEqual([])
    })

    it('defaults match the ROADMAP configuration', () => {
        expect(defaults()).toEqual({
            frontmatter_key: 'page_data',
            meta_property_name: 'data',
        })
    })

    it('the shipped config/page-data.yaml documents exactly the defaults', () => {
        const shipped = getConfig(path.resolve(import.meta.dirname, '../config/page-data.yaml'))
        expect(shipped).toEqual(defaults())
        expect(normalizeConfig(shipped)).toEqual(defaults())
        expect(warnings()).toEqual([])
    })

    it('config keys override the defaults, trimmed', () => {
        expect(
            normalizeConfig({ frontmatter_key: ' sources ', meta_property_name: 'lists' }),
        ).toEqual({ frontmatter_key: 'sources', meta_property_name: 'lists' })
        expect(warnings()).toEqual([])
    })

    it('an empty key (null) keeps its default without a warning', () => {
        expect(normalizeConfig({ frontmatter_key: null })).toEqual(defaults())
        expect(warnings()).toEqual([])
    })

    it.each([[''], ['   '], [42], [true], [['a']], [{ a: 1 }]])(
        'an invalid value %j warns and keeps the default',
        (value) => {
            expect(normalizeConfig({ meta_property_name: value })).toEqual(defaults())
            expect(warnings()).toEqual([
                '⚠️ plugin-page-data: config/page-data.yaml: invalid meta_property_name '
                    + `${JSON.stringify(value)}, using "data"`,
            ])
        },
    )

    it('an unknown key warns and is ignored', () => {
        expect(normalizeConfig({ folder: 'data' })).toEqual(defaults())
        expect(warnings()).toEqual([
            '⚠️ plugin-page-data: config/page-data.yaml: ignoring unknown key "folder"',
        ])
    })

    it.each([['a string'], [['a', 'list']], [3]])(
        'a top level that is not a mapping (%j) warns and uses the defaults',
        (raw) => {
            expect(normalizeConfig(raw)).toEqual(defaults())
            expect(warnings()).toEqual([
                '⚠️ plugin-page-data: config/page-data.yaml: expected a mapping at the top level, using defaults',
            ])
        },
    )
})

describe('resolveDataFolder', () => {
    const cwd = path.resolve('/site')

    it('defaults to <cwd>/data without app.folders.data', () => {
        expect(resolveDataFolder({ cwd })).toBe(path.join(cwd, 'data'))
        expect(resolveDataFolder({ cwd, app: {} })).toBe(path.join(cwd, 'data'))
        expect(resolveDataFolder({ cwd, app: { folders: { plugins: './plugins' } } })).toBe(
            path.join(cwd, 'data'),
        )
        expect(warnings()).toEqual([])
    })

    it('honours folders.data, relative to cwd or absolute', () => {
        expect(resolveDataFolder({ cwd, app: { folders: { data: './content/data' } } })).toBe(
            path.join(cwd, 'content', 'data'),
        )
        const absolute = path.resolve('/elsewhere/data')
        expect(resolveDataFolder({ cwd, app: { folders: { data: absolute } } })).toBe(absolute)
        expect(warnings()).toEqual([])
    })

    it('defaults to process.cwd() when no cwd is passed', () => {
        const root = useSiteCwd()
        expect(resolveDataFolder()).toBe(path.join(root, 'data'))
    })

    it.each([[''], [42], [['data']]])('an invalid folders.data %j warns and uses data', (value) => {
        expect(resolveDataFolder({ cwd, app: { folders: { data: value } } })).toBe(
            path.join(cwd, 'data'),
        )
        expect(warnings()).toEqual([
            `⚠️ plugin-page-data: config/app.yaml: invalid folders.data ${JSON.stringify(value)}, using "data"`,
        ])
    })
})

describe('loadConfig', () => {
    it('falls back to every default when the site has no config file', () => {
        const root = tempDir()
        expect(loadConfig({ cwd: root, app: {} })).toEqual({
            frontmatterKey: 'page_data',
            metaProperty: 'data',
            dataFolder: path.join(root, 'data'),
        })
        expect(warnings()).toEqual([])
    })

    it('reads the site config file, and folders.data from app', () => {
        const root = tempDir()
        writeFiles(root, { 'config/page-data.yaml': 'frontmatter_key: sources\nmeta_property_name: lists\n' })
        expect(loadConfig({ cwd: root, app: { folders: { data: 'site-data' } } })).toEqual({
            frontmatterKey: 'sources',
            metaProperty: 'lists',
            dataFolder: path.join(root, 'site-data'),
        })
    })

    it('honours app.folders.config for the config file', () => {
        const root = tempDir()
        const configFolder = path.join(root, 'settings')
        writeFiles(configFolder, { 'page-data.yaml': 'meta_property_name: lists\n' })
        expect(loadConfig({ cwd: root, app: { folders: { config: configFolder } } })).toEqual({
            frontmatterKey: 'page_data',
            metaProperty: 'lists',
            dataFolder: path.join(root, 'data'),
        })
    })

    it('an empty config file yields the defaults', () => {
        const root = tempDir()
        writeFiles(root, { 'config/page-data.yaml': '# nothing set\n' })
        expect(loadConfig({ cwd: root })).toMatchObject({
            frontmatterKey: 'page_data',
            metaProperty: 'data',
        })
        expect(warnings()).toEqual([])
    })
})
