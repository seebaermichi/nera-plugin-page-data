import path from 'node:path'
import { describe, it, expect, beforeEach } from 'vitest'
import { captureConsole, tempDir, useSiteCwd, writeFiles } from '@nera-static/test-utils'
import { defaults, loadConfig, normalizeConfig, resolveDataFolder } from '../src/config.js'

// Every function takes a `warn` (the hook passes its logger's, which adds the
// `⚠️ plugin-page-data: ` prefix, see index.test.js); the tests collect the
// messages it receives.
let messages
const warn = (message) => messages.push(message)
const warnings = () => messages

beforeEach(() => {
    messages = []
})

const normalize = (raw) => normalizeConfig(raw, { warn })

describe('normalizeConfig', () => {
    it('returns the defaults for an empty or missing config', () => {
        expect(normalize({})).toEqual(defaults())
        expect(normalize(null)).toEqual(defaults())
        expect(normalize(undefined)).toEqual(defaults())
        expect(warnings()).toEqual([])
    })

    it('defaults match the ROADMAP configuration', () => {
        expect(defaults()).toEqual({
            frontmatter_key: 'page_data',
            meta_property_name: 'data',
        })
    })

    it('config keys override the defaults, trimmed', () => {
        expect(
            normalize({ frontmatter_key: ' sources ', meta_property_name: 'lists' }),
        ).toEqual({ frontmatter_key: 'sources', meta_property_name: 'lists' })
        expect(warnings()).toEqual([])
    })

    it('an empty key (null) keeps its default without a warning', () => {
        expect(normalize({ frontmatter_key: null })).toEqual(defaults())
        expect(warnings()).toEqual([])
    })

    it.each([[''], ['   '], [42], [true], [['a']], [{ a: 1 }]])(
        'an invalid value %j warns and keeps the default',
        (value) => {
            expect(normalize({ meta_property_name: value })).toEqual(defaults())
            expect(warnings()).toEqual([
                'config/page-data.yaml: invalid meta_property_name '
                    + `${JSON.stringify(value)}, using "data"`,
            ])
        },
    )

    it('an unknown key warns and is ignored', () => {
        expect(normalize({ folder: 'data' })).toEqual(defaults())
        expect(warnings()).toEqual([
            'config/page-data.yaml: ignoring unknown key "folder"',
        ])
    })

    it.each([['constructor'], ['toString'], ['__proto__']])(
        'an inherited key %j warns as unknown and stays out of the config',
        (key) => {
            const raw = JSON.parse(`{${JSON.stringify(key)}: "x"}`)
            const config = normalize(raw)
            expect(config).toEqual(defaults())
            expect(Object.keys(config)).toEqual(Object.keys(defaults()))
            expect(config[key]).not.toBe('x')
            expect(warnings()).toEqual([
                `config/page-data.yaml: ignoring unknown key ${JSON.stringify(key)}`,
            ])
        },
    )

    it('defaults() is a fresh copy every time', () => {
        const first = defaults()
        first.frontmatter_key = 'changed'
        expect(defaults().frontmatter_key).toBe('page_data')
        expect(normalize({}).frontmatter_key).toBe('page_data')
    })

    it('without a warn option the messages go to console.warn', () => {
        const printed = captureConsole('warn')
        normalizeConfig({ folder: 'data' })
        expect(printed()).toEqual(['config/page-data.yaml: ignoring unknown key "folder"'])
    })

    it.each([['a string'], [['a', 'list']], [3]])(
        'a top level that is not a mapping (%j) warns and uses the defaults',
        (raw) => {
            expect(normalize(raw)).toEqual(defaults())
            expect(warnings()).toEqual([
                'config/page-data.yaml: expected a mapping at the top level, using defaults',
            ])
        },
    )
})

describe('resolveDataFolder', () => {
    const cwd = path.resolve('/site')

    it('defaults to <cwd>/data without app.folders.data', () => {
        expect(resolveDataFolder({ warn, cwd })).toBe(path.join(cwd, 'data'))
        expect(resolveDataFolder({ warn, cwd, app: {} })).toBe(path.join(cwd, 'data'))
        expect(resolveDataFolder({ warn, cwd, app: { folders: { plugins: './plugins' } } })).toBe(
            path.join(cwd, 'data'),
        )
        expect(warnings()).toEqual([])
    })

    it('honours folders.data, relative to cwd or absolute', () => {
        expect(resolveDataFolder({ warn, cwd, app: { folders: { data: './content/data' } } })).toBe(
            path.join(cwd, 'content', 'data'),
        )
        const absolute = path.resolve('/elsewhere/data')
        expect(resolveDataFolder({ warn, cwd, app: { folders: { data: absolute } } })).toBe(absolute)
        expect(warnings()).toEqual([])
    })

    it('defaults to process.cwd() when no cwd is passed', () => {
        const root = useSiteCwd()
        expect(resolveDataFolder()).toBe(path.join(root, 'data'))
    })

    it.each([[''], [42], [['data']]])('an invalid folders.data %j warns and uses data', (value) => {
        expect(resolveDataFolder({ warn, cwd, app: { folders: { data: value } } })).toBe(
            path.join(cwd, 'data'),
        )
        expect(warnings()).toEqual([
            `config/app.yaml: invalid folders.data ${JSON.stringify(value)}, using "data"`,
        ])
    })
})

describe('loadConfig', () => {
    it('throws on malformed YAML, as 1.0.1 did', () => {
        const root = tempDir()
        writeFiles(root, { 'config/page-data.yaml': 'frontmatter_key: [unclosed\n' })
        expect(() => loadConfig({ warn, cwd: root })).toThrow()
    })

    it('falls back to every default when the site has no config file', () => {
        const root = tempDir()
        expect(loadConfig({ warn, cwd: root, app: {} })).toEqual({
            frontmatterKey: 'page_data',
            metaProperty: 'data',
            dataFolder: path.join(root, 'data'),
        })
        expect(warnings()).toEqual([])
    })

    it('reads the site config file, and folders.data from app', () => {
        const root = tempDir()
        writeFiles(root, { 'config/page-data.yaml': 'frontmatter_key: sources\nmeta_property_name: lists\n' })
        expect(loadConfig({ warn, cwd: root, app: { folders: { data: 'site-data' } } })).toEqual({
            frontmatterKey: 'sources',
            metaProperty: 'lists',
            dataFolder: path.join(root, 'site-data'),
        })
    })

    it('honours app.folders.config for the config file', () => {
        const root = tempDir()
        const configFolder = path.join(root, 'settings')
        writeFiles(configFolder, { 'page-data.yaml': 'meta_property_name: lists\n' })
        expect(loadConfig({ warn, cwd: root, app: { folders: { config: configFolder } } })).toEqual({
            frontmatterKey: 'page_data',
            metaProperty: 'lists',
            dataFolder: path.join(root, 'data'),
        })
    })

    it('an empty config file yields the defaults', () => {
        const root = tempDir()
        writeFiles(root, { 'config/page-data.yaml': '# nothing set\n' })
        expect(loadConfig({ warn, cwd: root })).toMatchObject({
            frontmatterKey: 'page_data',
            metaProperty: 'data',
        })
        expect(warnings()).toEqual([])
    })
})
