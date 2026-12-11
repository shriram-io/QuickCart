import { describe, expect, it } from 'vitest'
import {
  buildStoreEntryUrl,
  parseStoreEntryInput,
  resolveStoreFromCode,
} from '../../src/lib/storeEntry'
import type { StoreInfo } from '../../src/types/shopping'

const sampleStores: StoreInfo[] = [
  {
    id: '3a8beed6-c595-4d92-878c-df9372e8df02',
    name: 'QuickCart Demo Market',
    slug: 'quickcart-demo-market',
    city: 'Chhatrapati Sambhajinagar',
    state: 'Maharashtra',
  },
  {
    id: '9f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f',
    name: 'Deolai Fresh Mart',
    slug: 'deolai-fresh-mart',
    city: 'Deolai',
    state: 'Maharashtra',
  },
]

describe('parseStoreEntryInput', () => {
  it('extracts store slug or UUID from URLs, deep links, and raw codes', () => {
    expect(
      parseStoreEntryInput('https://quickcart.app/?store=QuickCart-Demo-Market'),
    ).toBe('quickcart-demo-market')
    expect(
      parseStoreEntryInput('quickcart://store/deolai-fresh-mart'),
    ).toBe('deolai-fresh-mart')
    expect(parseStoreEntryInput('  ?store=deolai-fresh-mart  ')).toBe(
      'deolai-fresh-mart',
    )
    expect(parseStoreEntryInput('QUICKCART-DEMO-MARKET')).toBe(
      'quickcart-demo-market',
    )
    expect(parseStoreEntryInput('   ')).toBeNull()
  })
})

describe('resolveStoreFromCode', () => {
  it('matches active stores by slug or UUID case-insensitively', () => {
    expect(resolveStoreFromCode(sampleStores, 'deolai-fresh-mart')?.id).toBe(
      '9f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f',
    )
    expect(
      resolveStoreFromCode(
        sampleStores,
        'https://example.com/?store=3A8BEED6-C595-4D92-878C-DF9372E8DF02',
      )?.name,
    ).toBe('QuickCart Demo Market')
    expect(resolveStoreFromCode(sampleStores, 'unknown-store')).toBeNull()
  })
})

describe('buildStoreEntryUrl', () => {
  it('builds a clean query-parameter deep link for entrance QR codes', () => {
    expect(
      buildStoreEntryUrl('http://localhost:5173/', 'quickcart-demo-market'),
    ).toBe('http://localhost:5173/?store=quickcart-demo-market')
  })
})
