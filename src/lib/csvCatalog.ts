export type ParsedCatalogCsvRow = {
  rowNumber: number
  name: string
  price: number
  barcode: string | null
  sku: string | null
  brand: string | null
  category: string | null
  unit_label: string | null
  initial_stock: number
}

export type CatalogCsvRowError = {
  rowNumber: number
  rawName: string
  message: string
}

export type CatalogCsvParseResult = {
  validRows: ParsedCatalogCsvRow[]
  errors: CatalogCsvRowError[]
  headerError: string | null
}

const SAMPLE_CSV_CONTENT = [
  'name,price,barcode,sku,brand,category,unit_label,initial_stock',
  '"Toor Dal Premium 1kg",145.00,8901234567001,QC-DAL-101,"Tata Sampann",Staples,1kg,25',
  '"Sunflower Cooking Oil 1L",132.50,8901234567002,QC-OIL-102,Fortune,Oils,1L,40',
  '"Brown Bread 400g",45.00,8901234567003,QC-BRD-103,Harvest,Bakery,400g,15',
].join('\n')

export function getSampleCatalogCsv(): string {
  return SAMPLE_CSV_CONTENT
}

/**
 * Parses RFC-4180 CSV text (supports quoted fields containing commas and escaped quotes).
 */
export function parseCsvMatrix(rawText: string): string[][] {
  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false

  for (let i = 0; i < normalized.length; i++) {
    const char = normalized[i]
    const nextChar = normalized[i + 1]

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentField += '"'
        i++
      } else if (char === '"') {
        inQuotes = false
      } else {
        currentField += char
      }
      continue
    }

    if (char === '"') {
      inQuotes = true
    } else if (char === ',') {
      currentRow.push(currentField.trim())
      currentField = ''
    } else if (char === '\n') {
      currentRow.push(currentField.trim())
      if (currentRow.some(cell => cell !== '')) {
        rows.push(currentRow)
      }
      currentRow = []
      currentField = ''
    } else {
      currentField += char
    }
  }

  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField.trim())
    if (currentRow.some(cell => cell !== '')) {
      rows.push(currentRow)
    }
  }

  return rows
}

function normalizeHeaderName(header: string): string {
  return header.trim().toLowerCase().replace(/[\s-]+/g, '_')
}

export function parseAndValidateCatalogCsv(rawCsv: string): CatalogCsvParseResult {
  const matrix = parseCsvMatrix(rawCsv)

  if (matrix.length === 0) {
    return {
      validRows: [],
      errors: [],
      headerError: 'CSV content is empty. Upload a .csv file or paste rows first.',
    }
  }

  const headers = matrix[0].map(normalizeHeaderName)
  const nameIdx = headers.indexOf('name')
  const priceIdx = headers.indexOf('price')

  if (nameIdx === -1 || priceIdx === -1) {
    return {
      validRows: [],
      errors: [],
      headerError:
        'Missing required CSV header columns. Both "name" and "price" columns are required.',
    }
  }

  if (matrix.length === 1) {
    return {
      validRows: [],
      errors: [],
      headerError: 'Header row found, but no product rows were provided below it.',
    }
  }

  const barcodeIdx = headers.indexOf('barcode')
  const skuIdx = headers.indexOf('sku')
  const brandIdx = headers.indexOf('brand')
  const categoryIdx = headers.indexOf('category')
  const unitIdx = headers.indexOf('unit_label')
  const stockIdx = ['initial_stock', 'on_hand', 'stock'].map(k => headers.indexOf(k)).find(idx => idx >= 0) ?? -1

  const validRows: ParsedCatalogCsvRow[] = []
  const errors: CatalogCsvRowError[] = []
  const seenBarcodes = new Set<string>()

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i]
    const rowNumber = i + 1
    const rawName = (row[nameIdx] ?? '').trim()
    const rawPrice = (row[priceIdx] ?? '').trim()

    if (!rawName) {
      errors.push({
        rowNumber,
        rawName: '(blank)',
        message: 'Product name is required.',
      })
      continue
    }

    const parsedPrice = Number(rawPrice)
    if (!rawPrice || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      errors.push({
        rowNumber,
        rawName,
        message: `Invalid price "${rawPrice || '(empty)'}". Must be a number >= 0.`,
      })
      continue
    }

    const rawBarcode = barcodeIdx >= 0 ? (row[barcodeIdx] ?? '').trim() : ''
    if (rawBarcode) {
      if (seenBarcodes.has(rawBarcode)) {
        errors.push({
          rowNumber,
          rawName,
          message: `Duplicate barcode "${rawBarcode}" in CSV file.`,
        })
        continue
      }
      seenBarcodes.add(rawBarcode)
    }

    let parsedStock = 0
    if (stockIdx >= 0) {
      const rawStock = (row[stockIdx] ?? '').trim()
      if (rawStock !== '') {
        const numericStock = Number(rawStock)
        if (
          Number.isNaN(numericStock) ||
          !Number.isInteger(numericStock) ||
          numericStock < 0
        ) {
          errors.push({
            rowNumber,
            rawName,
            message: `Invalid initial_stock "${rawStock}". Must be a whole number >= 0.`,
          })
          continue
        }
        parsedStock = numericStock
      }
    }

    validRows.push({
      rowNumber,
      name: rawName,
      price: Math.round(parsedPrice * 100) / 100,
      barcode: rawBarcode || null,
      sku: skuIdx >= 0 ? (row[skuIdx] ?? '').trim() || null : null,
      brand: brandIdx >= 0 ? (row[brandIdx] ?? '').trim() || null : null,
      category: categoryIdx >= 0 ? (row[categoryIdx] ?? '').trim() || null : null,
      unit_label: unitIdx >= 0 ? (row[unitIdx] ?? '').trim() || null : null,
      initial_stock: parsedStock,
    })
  }

  return {
    validRows,
    errors,
    headerError: null,
  }
}