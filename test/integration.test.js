import path from 'node:path'
import { describe, it, expect, beforeAll } from 'vitest'
import { buildSite, makeSite, readPublic } from '@nera-static/test-utils'

// End to end through core's real pipeline: a throwaway en/de/es site in a
// temp dir loads this repo's index.js as a local plugin from its `plugins/`
// folder, and `run()` builds it — core's frontmatter parsing, `app.lang` and
// `app.translations` from config/app.yaml, the plugin's `getMetaData`, and
// the Pug layout reading `meta.data`. The data file, the frontmatter and the
// layout are the README's examples.

const ENTRY = path.resolve(import.meta.dirname, '../index.js')

const markdownPage = (frontmatter, body = 'Text.') => `---\n${frontmatter}\n---\n${body}\n`

const PREFIX = '⚠️ plugin-page-data: '

// The README's data file. Stack has no Spanish `audience`, so Spanish pages
// fall back to English for it (and warn once).
const THEMES = `- name: Plain
  package: '@nera-static/theme-blog'
  audience:
    en: A plain, general-purpose blog.
    de: Ein schlichter Blog für alles.
    es: Un blog sencillo para todo.
- name: Stack
  package: '@nera-static/theme-stack'
  audience:
    en: A blog for developers.
    de: Ein Blog für Entwickler.
`

// The README's layout.
const LAYOUT = `doctype html
html(lang=meta.lang || app.lang)
  body
    main!= content
    if meta.data && meta.data.themes
      ul.themes
        each theme in meta.data.themes
          li
            strong= theme.name
            span= theme.audience
`

const APP = `name: Demo
lang: en
translations:
  en: {}
  de: {}
  es: {}
`

/**
 * The README's site on `makeSite`: this repo's index.js as the local plugin
 * `plugins/page-data/`, en at the root, de and es under /de and /es, each
 * page naming `themes`. `files` adds or overrides site files by relative
 * path; `null` leaves a file out.
 *
 * @param {Record<string, string | null>} [files] relative path -> content
 * @returns {string} the site root
 */
function readmeSite(files = {}) {
    return makeSite({
        plugins: { 'page-data': ENTRY },
        files: {
            'config/app.yaml': APP,
            'views/layout.pug': LAYOUT,
            'data/themes.yaml': THEMES,
            'pages/index.md': markdownPage('title: Themes\nlayout: layout.pug\npage_data: themes'),
            'pages/de/index.md': markdownPage('title: Themes\nlayout: layout.pug\nlang: de\npage_data: themes'),
            'pages/es/index.md': markdownPage('title: Temas\nlayout: layout.pug\nlang: es\npage_data: themes'),
            ...files,
        },
    })
}

// Every `li` of the themes list as `[name, audience]`, whatever whitespace
// the HTML beautifier puts between the tags.
const themes = (html) =>
    [...html.matchAll(/<strong>([^<]*)<\/strong>\s*<span>([^<]*)<\/span>/g)].map((match) => [match[1], match[2]])

const strip = (lines) => lines.map((line) => line.replace(PREFIX, ''))

describe('an en/de/es site with a language-map data file', () => {
    let root
    let warnings

    beforeAll(async () => {
        root = readmeSite({
            'pages/missing.md': markdownPage('title: Missing\nlayout: layout.pug\npage_data: [themes, nope]'),
        })
        warnings = (await buildSite(root)).warnings
    }, 60_000)

    it('renders the English strings on the English page', () => {
        expect(themes(readPublic(root, 'index.html'))).toEqual([
            ['Plain', 'A plain, general-purpose blog.'],
            ['Stack', 'A blog for developers.'],
        ])
    })

    it('renders the German strings on the German page', () => {
        expect(themes(readPublic(root, 'de/index.html'))).toEqual([
            ['Plain', 'Ein schlichter Blog für alles.'],
            ['Stack', 'Ein Blog für Entwickler.'],
        ])
    })

    it('renders Spanish on the Spanish page, English where Spanish is missing', () => {
        expect(themes(readPublic(root, 'es/index.html'))).toEqual([
            ['Plain', 'Un blog sencillo para todo.'],
            ['Stack', 'A blog for developers.'],
        ])
    })

    it('still builds the page naming a missing file, with the files that exist', () => {
        expect(themes(readPublic(root, 'missing.html'))).toEqual([
            ['Plain', 'A plain, general-purpose blog.'],
            ['Stack', 'A blog for developers.'],
        ])
    })

    it('warns once for the missing file and once for the missing translation', () => {
        expect(strip(warnings)).toEqual([
            '/es/index.html: data/themes.yaml: themes[].audience has no "es" value, using "en" — add the "es" translation',
            '/missing.html: data file data/nope.yaml not found (also tried .yml) — create it or fix the name "nope"',
        ])
    })
})

describe('a site with folders.data and a name in a subfolder', () => {
    let root
    let warnings

    beforeAll(async () => {
        root = readmeSite({
            'config/app.yaml': `${APP}folders:\n  data: content/data\n`,
            'data/themes.yaml': null,
            'content/data/lists/themes.yaml': THEMES,
            // The README's bracket example: the key is the name as written.
            'views/layout.pug': `doctype html
html
  body
    ul.themes
      each theme in meta.data['lists/themes']
        li
          strong= theme.name
          span= theme.audience
`,
            'pages/index.md': markdownPage('title: Themes\nlayout: layout.pug\npage_data: lists/themes'),
            'pages/de/index.md': markdownPage('title: Themes\nlayout: layout.pug\nlang: de\npage_data: lists/themes'),
            'pages/es/index.md': null,
        })
        warnings = (await buildSite(root)).warnings
    }, 60_000)

    it('reads the data from the configured folder, without warnings', () => {
        expect(warnings).toEqual([])
        expect(themes(readPublic(root, 'index.html'))).toEqual([
            ['Plain', 'A plain, general-purpose blog.'],
            ['Stack', 'A blog for developers.'],
        ])
        expect(themes(readPublic(root, 'de/index.html'))).toEqual([
            ['Plain', 'Ein schlichter Blog für alles.'],
            ['Stack', 'Ein Blog für Entwickler.'],
        ])
    })
})
