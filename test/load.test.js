import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createLoader, describeFailure, resolveName } from '../src/load.js'
import { formatPageWarning, warnPage } from '../src/warn.js'
import { tempDir, write } from './helpers.js'

let root
let folder

beforeEach(() => {
    root = tempDir()
    folder = path.join(root, 'data')
    fs.mkdirSync(folder)
})

afterEach(() => {
    vi.restoreAllMocks()
})

const loader = () => createLoader({ dataFolder: folder, cwd: root })

describe('resolveName', () => {
    it('resolves a plain name and a subfolder name inside the folder', () => {
        expect(resolveName(folder, 'themes')).toBe(path.join(folder, 'themes'))
        expect(resolveName(folder, ' lists/themes ')).toBe(path.join(folder, 'lists', 'themes'))
        expect(resolveName(folder, './themes')).toBe(path.join(folder, 'themes'))
    })

    it('allows a name that merely starts with two dots', () => {
        expect(resolveName(folder, '..themes')).toBe(path.join(folder, '..themes'))
    })

    it.each([
        ['../x'],
        ['/abs'],
        ['a/../../x'],
        ['a/../b'],
        ['..'],
        ['a\\..\\..\\x'],
        ['C:\\x'],
        ['.'],
        [''],
        ['   '],
        [42],
        [null],
        [undefined],
        [['themes']],
    ])('refuses %j', (name) => {
        expect(resolveName(folder, name)).toBeNull()
    })
})

describe('createLoader', () => {
    it('loads a .yaml file', () => {
        write(path.join(folder, 'themes.yaml'), '- name: Plain\n  audience:\n    en: A blog.\n')
        expect(loader()('themes')).toEqual({
            ok: true,
            value: [{ name: 'Plain', audience: { en: 'A blog.' } }],
            file: 'data/themes.yaml',
        })
    })

    it('loads a .yml file', () => {
        write(path.join(folder, 'starters.yml'), 'count: 3\n')
        expect(loader()('starters')).toEqual({ ok: true, value: { count: 3 }, file: 'data/starters.yml' })
    })

    it('prefers .yaml over .yml', () => {
        write(path.join(folder, 'themes.yaml'), 'from: yaml\n')
        write(path.join(folder, 'themes.yml'), 'from: yml\n')
        expect(loader()('themes')).toMatchObject({ ok: true, value: { from: 'yaml' }, file: 'data/themes.yaml' })
    })

    it('loads from a subfolder of the data folder', () => {
        write(path.join(folder, 'lists', 'themes.yaml'), '- a\n')
        expect(loader()('lists/themes')).toEqual({ ok: true, value: ['a'], file: 'data/lists/themes.yaml' })
    })

    it('an empty or comment-only file is a valid empty data set (null)', () => {
        write(path.join(folder, 'empty.yaml'), '')
        write(path.join(folder, 'comments.yaml'), '# nothing yet\n')
        const load = loader()
        expect(load('empty')).toEqual({ ok: true, value: null, file: 'data/empty.yaml' })
        expect(load('comments')).toEqual({ ok: true, value: null, file: 'data/comments.yaml' })
    })

    it('a missing file fails cleanly, naming the .yaml', () => {
        expect(loader()('nope')).toEqual({ ok: false, reason: 'missing', file: 'data/nope.yaml' })
    })

    it('invalid YAML fails with the 1-based line and a one-line reason', () => {
        write(path.join(folder, 'bad.yaml'), 'a: 1\nb: 2\nb: 3\n')
        const result = loader()('bad')
        expect(result).toMatchObject({ ok: false, reason: 'invalid-yaml', file: 'data/bad.yaml', line: 3 })
        expect(result.message).not.toMatch(/\n/)
        expect(result.message).not.toMatch(/at line/)
        expect(result.message).toMatch(/unique/i)
    })

    it('an unreadable entry (a directory named like a file) fails as unreadable', () => {
        fs.mkdirSync(path.join(folder, 'dir.yaml'))
        expect(loader()('dir')).toMatchObject({ ok: false, reason: 'unreadable', file: 'data/dir.yaml' })
    })

    it.each([['../x'], ['/abs'], ['a/../../x']])('refuses %j without touching the disk', (name) => {
        write(path.join(root, 'x.yaml'), 'secret: 1\n')
        const read = vi.spyOn(fs, 'readFileSync')
        expect(loader()(name)).toEqual({ ok: false, reason: 'invalid-name' })
        expect(read).not.toHaveBeenCalled()
    })

    it('a second load of the same name is served from the cache', () => {
        write(path.join(folder, 'themes.yaml'), '- a\n')
        const load = loader()
        const read = vi.spyOn(fs, 'readFileSync')
        const first = load('themes')
        expect(read).toHaveBeenCalledTimes(1)
        expect(load('themes')).toBe(first)
        expect(load('./themes')).toBe(first)
        expect(read).toHaveBeenCalledTimes(1)
    })

    it('a cached failure is served from the cache too', () => {
        write(path.join(folder, 'bad.yaml'), 'a: [\n')
        const load = loader()
        const read = vi.spyOn(fs, 'readFileSync')
        const missing = load('nope')
        const bad = load('bad')
        const calls = read.mock.calls.length
        expect(calls).toBe(3) // nope.yaml, nope.yml, bad.yaml
        expect(load('nope')).toBe(missing)
        expect(load('bad')).toBe(bad)
        expect(read).toHaveBeenCalledTimes(calls)
    })

    it('each loader has its own cache, so a new build sees changed files', () => {
        const file = path.join(folder, 'themes.yaml')
        write(file, 'v: 1\n')
        expect(loader()('themes').value).toEqual({ v: 1 })
        write(file, 'v: 2\n')
        expect(loader()('themes').value).toEqual({ v: 2 })
    })
})

describe('describeFailure', () => {
    it('names the file and what to do for each reason', () => {
        expect(describeFailure('nope', { reason: 'missing', file: 'data/nope.yaml' })).toEqual({
            what: 'data file data/nope.yaml not found (also tried .yml)',
            todo: 'create it or fix the name "nope"',
        })
        expect(
            describeFailure('bad', { reason: 'invalid-yaml', file: 'data/bad.yaml', line: 3, message: 'Map keys must be unique' }),
        ).toEqual({
            what: 'invalid YAML in data/bad.yaml at line 3: Map keys must be unique',
            todo: 'fix the file',
        })
        expect(describeFailure('bad', { reason: 'invalid-yaml', file: 'data/bad.yaml', message: 'x' }).what).toBe(
            'invalid YAML in data/bad.yaml: x',
        )
        expect(describeFailure('../x', { reason: 'invalid-name' }, 'content')).toEqual({
            what: 'data file name "../x" is not allowed',
            todo: 'use a name inside content/, without ".." or a leading "/"',
        })
        expect(describeFailure('dir', { reason: 'unreadable', file: 'data/dir.yaml', message: 'EISDIR' })).toEqual({
            what: 'cannot read data/dir.yaml: EISDIR',
            todo: 'check the file and its permissions',
        })
    })

    it('shows a non-string name readably', () => {
        expect(describeFailure(undefined, { reason: 'invalid-name' }).what).toBe(
            'data file name undefined is not allowed',
        )
        expect(describeFailure(42, { reason: 'invalid-name' }).what).toBe('data file name 42 is not allowed')
    })
})

describe('page warnings', () => {
    it('format as "<page>: <what> — <what to do>" behind the plugin prefix', () => {
        expect(formatPageWarning('/themes.html', 'data file x not found', 'create it')).toBe(
            '/themes.html: data file x not found — create it',
        )
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        warnPage('/themes.html', 'data file x not found', 'create it')
        expect(warn).toHaveBeenCalledWith('⚠️ plugin-page-data: /themes.html: data file x not found — create it')
    })
})
