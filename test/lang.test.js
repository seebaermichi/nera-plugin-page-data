import { describe, it, expect, vi } from 'vitest'
import { siteLanguages } from '@nera-static/plugin-utils/lang'
import { resolveLanguages } from '../src/lang.js'

const trilingual = { lang: 'en', translations: { en: {}, de: {}, es: {} } }
const languages = siteLanguages(trilingual)

const resolve = (value, lang, extra = {}) =>
    resolveLanguages(value, { lang, fallback: 'en', languages, ...extra })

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

    it('never reads a date, a Map or a class instance with language keys as a language map', () => {
        class Entry {
            constructor() {
                this.en = 'a'
            }
        }
        const date = new Date('2026-11-27')
        const map = new Map([['en', 'a']])
        const entry = new Entry()
        const onMissing = vi.fn()
        const result = resolve({ d: date, m: map, c: entry }, 'de', { onMissing })
        expect(result.d).toBe(date)
        expect(result.m).toBe(map)
        expect(result.c).toBe(entry)
        expect(onMissing).not.toHaveBeenCalled()
    })

    it('resolves a null-prototype language map', () => {
        const map = Object.assign(Object.create(null), { en: 'a', de: 'b' })
        expect(resolve({ title: map }, 'de')).toEqual({ title: 'b' })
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
