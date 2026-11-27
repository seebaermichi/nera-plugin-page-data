import { describe, it, expect, vi } from 'vitest'
import { isLanguageMap, resolveLanguages, siteLanguages } from '../src/lang.js'

const trilingual = { lang: 'en', translations: { en: {}, de: {}, es: {} } }
const languages = siteLanguages(trilingual)

const resolve = (value, lang, extra = {}) =>
    resolveLanguages(value, { lang, fallback: 'en', languages, ...extra })

describe('siteLanguages', () => {
    it('collects app.lang and the translation keys', () => {
        expect([...siteLanguages(trilingual)].sort()).toEqual(['de', 'en', 'es'])
        expect([...siteLanguages({ lang: 'fr', translations: { de: {} } })].sort()).toEqual(['de', 'fr'])
    })

    it('is app.lang alone on a monolingual site', () => {
        expect([...siteLanguages({ lang: 'en' })]).toEqual(['en'])
        expect([...siteLanguages({ lang: 'en', translations: null })]).toEqual(['en'])
    })

    it('ignores a missing app, a blank lang and a non-object translations', () => {
        expect(siteLanguages(undefined).size).toBe(0)
        expect([...siteLanguages({ lang: ' ', translations: ['de'] })]).toEqual([])
    })
})

describe('isLanguageMap', () => {
    it('accepts a full map and a subset of the site languages', () => {
        expect(isLanguageMap({ en: 'a', de: 'b', es: 'c' }, languages)).toBe(true)
        expect(isLanguageMap({ en: 'a' }, languages)).toBe(true)
    })

    it('rejects an ordinary map and a map with one non-language key', () => {
        expect(isLanguageMap({ name: 'a', url: 'b' }, languages)).toBe(false)
        expect(isLanguageMap({ en: 'a', de: 'b', note: 'c' }, languages)).toBe(false)
        expect(isLanguageMap({ en: 'a', fr: 'b' }, languages)).toBe(false)
    })

    it('rejects an empty object, arrays, null, primitives and non-plain objects', () => {
        expect(isLanguageMap({}, languages)).toBe(false)
        expect(isLanguageMap(['en', 'de'], languages)).toBe(false)
        expect(isLanguageMap(null, languages)).toBe(false)
        expect(isLanguageMap(undefined, languages)).toBe(false)
        expect(isLanguageMap('en', languages)).toBe(false)
        expect(isLanguageMap(new Date('2026-11-27'), languages)).toBe(false)
        expect(isLanguageMap(new Map([['en', 'a']]), languages)).toBe(false)
        class Entry {
            constructor() {
                this.en = 'a'
            }
        }
        expect(isLanguageMap(new Entry(), languages)).toBe(false)
    })

    it('accepts a null-prototype object', () => {
        const map = Object.assign(Object.create(null), { en: 'a' })
        expect(isLanguageMap(map, languages)).toBe(true)
    })
})

describe('resolveLanguages', () => {
    const themes = {
        title: { en: 'Themes', de: 'Themen', es: 'Temas' },
        themes: [
            { name: 'Stack', url: 'https://example.org/stack', audience: { en: 'Developers', de: 'Entwickler' } },
            { name: 'Ansitz', url: 'https://example.org/ansitz', audience: { en: 'Photographers', de: 'Fotografen' } },
            { name: 'Umwege', tags: [{ label: { en: 'travel', de: 'Reisen', es: 'viajes' } }] },
        ],
    }

    it('resolves maps at any depth, lists of objects included', () => {
        expect(resolve(themes, 'de')).toEqual({
            title: 'Themen',
            themes: [
                { name: 'Stack', url: 'https://example.org/stack', audience: 'Entwickler' },
                { name: 'Ansitz', url: 'https://example.org/ansitz', audience: 'Fotografen' },
                { name: 'Umwege', tags: [{ label: 'Reisen' }] },
            ],
        })
        expect(resolve(themes, 'es').themes[2].tags[0].label).toBe('viajes')
        expect(resolve(themes, 'es').title).toBe('Temas')
    })

    it('leaves an ordinary map and a map with a non-language key untouched', () => {
        const value = { link: { name: 'Nera', url: '/' }, mixed: { en: 'a', de: 'b', note: 'c' } }
        expect(resolve(value, 'de')).toEqual(value)
    })

    it('falls back to app.lang and reports the collapsed path once', () => {
        const onMissing = vi.fn()
        const result = resolve(themes, 'es', { onMissing, path: '' })
        expect(result.themes[0].audience).toBe('Developers')
        expect(result.themes[1].audience).toBe('Photographers')
        expect(onMissing).toHaveBeenCalledTimes(1)
        expect(onMissing).toHaveBeenCalledWith('themes[].audience', { lang: 'es', fallback: 'en', resolved: true })
    })

    it('prefixes the paths with the given root path', () => {
        const onMissing = vi.fn()
        resolve(themes.themes, 'es', { onMissing, path: 'themes' })
        expect(onMissing).toHaveBeenCalledWith('themes[].audience', expect.any(Object))
        const top = vi.fn()
        resolve({ de: 'nur Deutsch' }, 'es', { onMissing: top, path: 'motto' })
        expect(top).toHaveBeenCalledWith('motto', expect.any(Object))
    })

    it('treats a null value as missing and gives undefined when the fallback is missing too', () => {
        const onMissing = vi.fn()
        const result = resolve({ a: { en: 'A', es: null }, b: { de: 'B' } }, 'es', { onMissing })
        expect(result).toEqual({ a: 'A', b: undefined })
        expect(onMissing).toHaveBeenCalledWith('a', { lang: 'es', fallback: 'en', resolved: true })
        expect(onMissing).toHaveBeenCalledWith('b', { lang: 'es', fallback: 'en', resolved: false })
    })

    it('does not report a field the page language has', () => {
        const onMissing = vi.fn()
        resolve(themes, 'de', { onMissing })
        expect(onMissing).not.toHaveBeenCalled()
    })

    it('resolves maps nested inside the chosen value', () => {
        const value = { hero: { en: { heading: 'Hi', note: { en: 'n', de: 'N' } }, de: { heading: 'Hallo', note: { de: 'N' } } } }
        expect(resolve(value, 'de')).toEqual({ hero: { heading: 'Hallo', note: 'N' } })
    })

    it('resolves { en } on a monolingual site without reporting', () => {
        const onMissing = vi.fn()
        const mono = siteLanguages({ lang: 'en' })
        const value = { title: { en: 'Hello' }, other: { de: 'Hallo' } }
        const result = resolveLanguages(value, { lang: 'en', fallback: 'en', languages: mono, onMissing })
        expect(result).toEqual({ title: 'Hello', other: { de: 'Hallo' } })
        expect(onMissing).not.toHaveBeenCalled()
    })

    it('keeps primitives, dates and empty containers as they are', () => {
        const date = new Date('2026-11-27')
        const result = resolve({ n: 1, s: 'x', z: null, d: date, e: {}, l: [] }, 'de')
        expect(result).toEqual({ n: 1, s: 'x', z: null, d: date, e: {}, l: [] })
        expect(result.d).toBe(date)
        expect(resolve('plain', 'de')).toBe('plain')
        expect(resolve(null, 'de')).toBe(null)
    })

    it('keeps a __proto__ key as an own field, not as the prototype', () => {
        const value = JSON.parse('{"__proto__": {"en": {"polluted": true}, "de": {"polluted": true}}, "x": 1}')
        const result = resolve(value, 'de')
        expect(Object.hasOwn(result, '__proto__')).toBe(true)
        expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
        expect(result.polluted).toBeUndefined()
    })

    it('never mutates the input and returns fresh containers', () => {
        const before = structuredClone(themes)
        const result = resolve(themes, 'de')
        resolve(themes, 'es', { onMissing: () => {} })
        expect(themes).toEqual(before)
        expect(result).not.toBe(themes)
        expect(result.themes).not.toBe(themes.themes)
        // Two pages of the same language share no objects either.
        expect(resolve(themes, 'de').themes[0]).not.toBe(result.themes[0])
    })
})
