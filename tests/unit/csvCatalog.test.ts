import { describe, expect, it } from 'vitest'
import {
  getSampleCatalogCsv,
  parseAndValidateCatalogCsv,
  parseCsvMatrix,
} from '../../src/lib/csvCatalog'

describe('parseCsvMatrix', () => {
  it('parses quoted fields containing commas and escaped quotes', () => {
    const csv = [
      'name,price,brand',
      '"Basmati Rice, Aged 5kg",540.50,"India ""Royal"" Gate"',
    ].join('\n')

    expect(parseCsvMatrix(csv)).toEqual([
      ['name', 'price', 'brand'],
      ['Basmati Rice, Aged 5kg', '540.50', 'India "Royal" Gate'],
    ])
  })
})

describe('parseAndValidateCatalogCsv', () => {
  it('validates the built-in sample CSV template cleanly', () => {
    const result = parseAndValidateCatalogCsv(getSampleCatalogCsv())

    expect(result.headerError).toBeNull()
    expect(result.errors).toEqual([])
    expect(result.validRows).toHaveLength(3)
    expect(result.validRows[0]).toEqual({
      rowNumber: 2,
      name: 'Toor Dal Premium 1kg',
      price: 145,
      barcode: '8901234567001',
      sku: 'QC-DAL-101',
      brand: 'Tata Sampann',
      category: 'Staples',
      unit_label: '1kg',
      initial_stock: 25,
    })
  })

  it('rejects CSV input missing required name or price headers', () => {
    const result = parseAndValidateCatalogCsv('sku,barcode\nQC-1,890123')
    expect(result.headerError).toContain('Missing required CSV header columns')
    expect(result.validRows).toEqual([])
  })

  it('separates invalid rows (negative price, fractional stock, duplicate barcode) from valid rows', () => {
    const csv = [
      'name,price,barcode,initial_stock',
      'Good Item,50,8900001,10',
      'Negative Price,-12,8900002,5',
      'Bad Stock,30,8900003,2.5',
      'Duplicate Barcode,40,8900001,1',
    ].join('\n')

    const result = parseAndValidateCatalogCsv(csv)

    expect(result.headerError).toBeNull()
    expect(result.validRows).toHaveLength(1)
    expect(result.validRows[0].name).toBe('Good Item')
    expect(result.errors).toHaveLength(3)
    expect(result.errors[0].rowNumber).toBe(3)
    expect(result.errors[1].rowNumber).toBe(4)
    expect(result.errors[2].rowNumber).toBe(5)
  })
})