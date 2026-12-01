import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadYaml } from '@nera-static/test-utils'
import { defaults, normalizeConfig } from '../src/config.js'

const shipped = path.join(import.meta.dirname, '..', 'config', 'page-data.yaml')

describe('config/page-data.yaml', () => {
    it('lists every key with its default', () => {
        expect(loadYaml(shipped)).toEqual(defaults())
    })

    it('reads without a warning', () => {
        const warnings = []
        expect(normalizeConfig(loadYaml(shipped), { warn: (msg) => warnings.push(msg) })).toEqual(defaults())
        expect(warnings).toEqual([])
    })
})
