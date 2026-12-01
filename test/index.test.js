import fs from 'node:fs'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { captureConsole, useSiteCwd, writeFiles } from '@nera-static/test-utils'
import { getMetaData } from '../index.js'

const PREFIX = '⚠️ plugin-page-data: '

let root
let captured

const app = { lang: 'en', translations: { en: {}, de: {}, es: {} } }

const THEMES = `- name: Plain
  package: '@nera-static/theme-blog'
  audience:
    en: A plain blog.
    de: Ein schlichter Blog.
- name: Stack
  package: '@nera-static/theme-stack'
  audience:
    en: A code blog.
    de: Ein Code-Blog.
`

// The hook reads config/page-data.yaml and the data folder relative to
// process.cwd(): `useSiteCwd` points it at a fresh site for every test.
beforeEach(() => {
    root = useSiteCwd({ 'data/themes.yaml': THEMES, 'data/starters.yml': '- blank\n- blog\n' })
    captured = captureConsole('warn')
})

const warnings = () => captured().map((line) => line.replace(PREFIX, ''))

const pageObject = (meta, content = '<p>x</p>') => ({ content, meta: { href: '/index.html', ...meta } })

describe('getMetaData', () => {
    it('returns an array of the same length and order, untouched pages as they are', () => {
        const pages = [pageObject({ href: '/a.html' }), pageObject({ href: '/b.html', page_data: 'themes' }), pageObject({ href: '/c.html' })]
        const result = getMetaData({ app, pagesData: pages })
        expect(Array.isArray(result)).toBe(true)
        expect(result).not.toBe(pages)
        expect(result.map((p) => p.meta.href)).toEqual(['/a.html', '/b.html', '/c.html'])
        expect(result[0]).toBe(pages[0])
        expect(result[2]).toBe(pages[2])
        expect(result[1]).not.toBe(pages[1])
        expect(result[1].content).toBe(pages[1].content)
        expect(warnings()).toEqual([])
    })

    it('loads a single name into meta.data.<name>', () => {
        const [result] = getMetaData({ app, pagesData: [pageObject({ page_data: 'themes' })] })
        expect(result.meta.data.themes).toEqual([
            { name: 'Plain', package: '@nera-static/theme-blog', audience: 'A plain blog.' },
            { name: 'Stack', package: '@nera-static/theme-stack', audience: 'A code blog.' },
        ])
        expect(result.meta.page_data).toBe('themes')
    })

    it('loads a list of names, .yml included', () => {
        const [result] = getMetaData({ app, pagesData: [pageObject({ page_data: ['themes', ' starters '] })] })
        expect(Object.keys(result.meta.data)).toEqual(['themes', 'starters'])
        expect(result.meta.data.starters).toEqual(['blank', 'blog'])
    })

    it('resolves one file per page language, falling back to app.lang with one warning', () => {
        const pages = [
            pageObject({ href: '/index.html', page_data: 'themes' }),
            pageObject({ href: '/de/index.html', lang: 'de', page_data: 'themes' }),
            pageObject({ href: '/es/index.html', lang: 'es', page_data: 'themes' }),
            pageObject({ href: '/es/other.html', lang: 'es', page_data: 'themes' }),
        ]
        const result = getMetaData({ app, pagesData: pages })
        const audiences = result.map((p) => p.meta.data.themes.map((t) => t.audience))
        expect(audiences).toEqual([
            ['A plain blog.', 'A code blog.'],
            ['Ein schlichter Blog.', 'Ein Code-Blog.'],
            ['A plain blog.', 'A code blog.'],
            ['A plain blog.', 'A code blog.'],
        ])
        expect(warnings()).toEqual([
            '/es/index.html: data/themes.yaml: themes[].audience has no "es" value, using "en" — add the "es" translation',
        ])
    })

    it('says so when the fallback is missing too', () => {
        writeFiles(root, { 'data/motto.yaml': 'text:\n  de: Nur Deutsch\n' })
        const [result] = getMetaData({ app, pagesData: [pageObject({ lang: 'es', page_data: 'motto' })] })
        expect(result.meta.data.motto).toEqual({ text: undefined })
        expect(warnings()).toEqual([
            '/index.html: data/motto.yaml: motto.text has no "es" value, and no "en" either, left empty — add the "es" translation',
        ])
    })

    it('gives every page its own objects, never the cached ones', () => {
        const pages = [pageObject({ page_data: 'starters' }), pageObject({ page_data: 'starters' })]
        const [a, b] = getMetaData({ app, pagesData: pages })
        expect(a.meta.data.starters).toEqual(b.meta.data.starters)
        expect(a.meta.data.starters).not.toBe(b.meta.data.starters)
    })

    it('reads each file once per build, and again on the next build', () => {
        const read = vi.spyOn(fs, 'readFileSync')
        const pages = [pageObject({ page_data: 'themes' }), pageObject({ page_data: ['themes', './themes'] })]
        getMetaData({ app, pagesData: pages })
        const reads = () => read.mock.calls.filter(([file]) => String(file).endsWith('themes.yaml')).length
        expect(reads()).toBe(1)
        getMetaData({ app, pagesData: pages })
        expect(reads()).toBe(2)
    })

    it('a missing file and bad YAML warn with page and file, and the other keys still load', () => {
        writeFiles(root, { 'data/broken.yaml': 'a: 1\nb: [unclosed\n' })
        const pages = [
            pageObject({ href: '/one.html', page_data: ['nope', 'themes', 'broken', 'starters'] }),
            pageObject({ href: '/two.html', page_data: 'nope' }),
        ]
        const [one, two] = getMetaData({ app, pagesData: pages })
        expect(Object.keys(one.meta.data)).toEqual(['themes', 'starters'])
        expect(two.meta.data).toEqual({})
        const lines = warnings()
        expect(lines).toHaveLength(3)
        expect(lines[0]).toBe('/one.html: data file data/nope.yaml not found (also tried .yml) — create it or fix the name "nope"')
        expect(lines[1]).toMatch(/^\/one\.html: invalid YAML in data\/broken\.yaml at line \d+: .+ — fix the file$/)
        expect(lines[2]).toBe('/two.html: data file data/nope.yaml not found (also tried .yml) — create it or fix the name "nope"')
    })

    it('names the configured data folder in the invalid-name hint', () => {
        writeFiles(root, { 'content/data/themes.yaml': 'x: 1\n' })
        const site = { ...app, folders: { data: './content/data' } }
        const [result] = getMetaData({ app: site, pagesData: [pageObject({ page_data: ['../secret', 'themes'] })] })
        expect(result.meta.data).toEqual({ themes: { x: 1 } })
        expect(warnings()).toEqual([
            '/index.html: data file name "../secret" is not allowed — use a name inside content/data/, without ".." or a leading "/"',
        ])
    })

    it('warns about a non-string entry and an invalid or empty value', () => {
        const pages = [
            pageObject({ href: '/a.html', page_data: [42, 'starters'] }),
            pageObject({ href: '/b.html', page_data: { themes: true } }),
            pageObject({ href: '/c.html', page_data: null }),
        ]
        const [a, b, c] = getMetaData({ app, pagesData: pages })
        expect(a.meta.data).toEqual({ starters: ['blank', 'blog'] })
        expect(b).toBe(pages[1])
        expect(c).toBe(pages[2])
        expect(warnings()).toEqual([
            '/a.html: page_data entry 42 is not a name — use a data file name such as "themes"',
            '/b.html: page_data must be a name or a list of names, got {"themes":true} — write e.g. "page_data: themes"',
            '/c.html: page_data is empty — write e.g. "page_data: themes"',
        ])
    })

    it('loads a name listed twice once', () => {
        const [result] = getMetaData({ app, pagesData: [pageObject({ page_data: ['nope', 'nope', 'starters', 'starters'] })] })
        expect(Object.keys(result.meta.data)).toEqual(['starters'])
        expect(warnings()).toHaveLength(1)
    })

    it('merges into an object meta.data, a loaded key winning with a warning', () => {
        const [result] = getMetaData({
            app,
            pagesData: [pageObject({ page_data: ['starters'], data: { intro: 'Hi', starters: 'old' } })],
        })
        expect(result.meta.data).toEqual({ intro: 'Hi', starters: ['blank', 'blog'] })
        expect(warnings()).toEqual([
            '/index.html: meta.data.starters from the frontmatter is replaced by data/starters.yml — rename one of them',
        ])
    })

    it('keeps a non-object meta.data with a warning and loads nothing', () => {
        const pages = [pageObject({ page_data: 'themes', data: 'kept' })]
        const read = vi.spyOn(fs, 'readFileSync')
        const [result] = getMetaData({ app, pagesData: pages })
        expect(result).toBe(pages[0])
        expect(result.meta.data).toBe('kept')
        expect(read).not.toHaveBeenCalled()
        expect(warnings()).toEqual([
            '/index.html: meta.data is already set to "kept", so page_data is not loaded — rename that frontmatter key or set meta_property_name in config/page-data.yaml',
        ])
    })

    it('keeps a date-valued meta.data with a warning, never turning it into an object', () => {
        const date = new Date('2026-11-27')
        const pages = [pageObject({ page_data: 'themes', data: date })]
        const [result] = getMetaData({ app, pagesData: pages })
        expect(result).toBe(pages[0])
        expect(result.meta.data).toBe(date)
        expect(warnings()).toEqual([
            '/index.html: meta.data is already set to "2026-11-27T00:00:00.000Z", so page_data is not loaded — rename that frontmatter key or set meta_property_name in config/page-data.yaml',
        ])
    })

    it('does not mutate the input pagesData', () => {
        const pages = [pageObject({ page_data: ['themes'], data: { intro: 'Hi' } }), pageObject({})]
        const snapshot = structuredClone(pages)
        getMetaData({ app, pagesData: pages })
        expect(pages).toEqual(snapshot)
    })

    it('honours frontmatter_key and meta_property_name from config/page-data.yaml', () => {
        writeFiles(root, { 'config/page-data.yaml': 'frontmatter_key: sources\nmeta_property_name: lists\n' })
        const pages = [pageObject({ sources: 'starters', page_data: 'themes' })]
        const [result] = getMetaData({ app, pagesData: pages })
        expect(result.meta.lists).toEqual({ starters: ['blank', 'blog'] })
        expect(result.meta.data).toBeUndefined()
        expect(warnings()).toEqual([])
    })

    it('prints config warnings behind the plugin prefix, an inherited key included', () => {
        writeFiles(root, { 'config/page-data.yaml': 'constructor: x\nmeta_property_name: 42\n' })
        const site = { ...app, folders: { data: 42 } }
        const [result] = getMetaData({ app: site, pagesData: [pageObject({ page_data: 'themes' })] })
        expect(result.meta.data.themes).toHaveLength(2)
        expect(captured()).toEqual([
            '⚠️ plugin-page-data: config/page-data.yaml: ignoring unknown key "constructor"',
            '⚠️ plugin-page-data: config/page-data.yaml: invalid meta_property_name 42, using "data"',
            '⚠️ plugin-page-data: config/app.yaml: invalid folders.data 42, using "data"',
        ])
    })

    it('reads the config inside the hook, so a changed file applies to the next build', () => {
        const pages = [pageObject({ sources: 'starters' })]
        expect(getMetaData({ app, pagesData: pages })[0]).toBe(pages[0])
        writeFiles(root, { 'config/page-data.yaml': 'frontmatter_key: sources\n' })
        expect(getMetaData({ app, pagesData: pages })[0].meta.data).toEqual({ starters: ['blank', 'blog'] })
    })

    it('copes with a missing pagesData and pages without meta', () => {
        expect(getMetaData({ app })).toEqual([])
        const odd = { content: '' }
        expect(getMetaData({ app, pagesData: [odd] })[0]).toBe(odd)
    })
})
