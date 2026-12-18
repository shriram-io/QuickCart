import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Barcode,
  Boxes,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  PackagePlus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Tag,
  Upload,
} from 'lucide-react'
import {
  getSampleCatalogCsv,
  parseAndValidateCatalogCsv,
} from '../../lib/csvCatalog'
import BarcodeScanner from '../../BarcodeScanner'
import { supabase } from '../../lib/supabase'
import {
  formatPrice,
  type InventoryMovementEntry,
  type ManagedStoreProduct,
} from '../../types/shopping'

type OwnerCatalogInventoryProps = {
  storeId: string
  storeName: string
}

type AdjustmentReason =
  | 'receive'
  | 'return'
  | 'adjustment'
  | 'damage'
  | 'transfer_in'
  | 'transfer_out'

type InventorySnapshot = {
  id: string
  on_hand: number
  reserved: number
}

function getInventorySnapshot(
  rawInventory: InventorySnapshot[] | InventorySnapshot | null | undefined,
): InventorySnapshot | null {
  if (!rawInventory) return null
  if (Array.isArray(rawInventory)) {
    return rawInventory[0] ?? null
  }
  return rawInventory
}

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const rand = Math.floor(Math.random() * 16)
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8
    return value.toString(16)
  })
}

function formatTimestamp(iso: string) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function OwnerCatalogInventory({
  storeId,
  storeName,
}: OwnerCatalogInventoryProps) {
  const [items, setItems] = useState<ManagedStoreProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [catalogPage, setCatalogPage] = useState(1)

  // Add Single Product view
  const [showAddForm, setShowAddForm] = useState(false)
  const [newName, setNewName] = useState('')
  const [newBrand, setNewBrand] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newUnitLabel, setNewUnitLabel] = useState('')
  const [newSku, setNewSku] = useState('')
  const [newBarcode, setNewBarcode] = useState('')
  const [showAddScanner, setShowAddScanner] = useState(false)
  const [newPrice, setNewPrice] = useState('')
  const [addSaving, setAddSaving] = useState(false)
  const [addError, setAddError] = useState('')

  // Bulk CSV Import view (FR-022)
  const [showCsvImport, setShowCsvImport] = useState(false)
  const [csvText, setCsvText] = useState('')
  const [csvFileName, setCsvFileName] = useState('')
  const [csvImporting, setCsvImporting] = useState(false)
  const [csvImportSummary, setCsvImportSummary] = useState('')
  const [csvImportFailures, setCsvImportFailures] = useState<string[]>([])

  // Selected store_product detail view
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editPrice, setEditPrice] = useState('')
  const [editSku, setEditSku] = useState('')
  const [editAvailable, setEditAvailable] = useState(true)
  const [priceSaving, setPriceSaving] = useState(false)
  const [removingProduct, setRemovingProduct] = useState(false)

  // Attach additional barcode
  const [extraBarcode, setExtraBarcode] = useState('')
  const [barcodeSaving, setBarcodeSaving] = useState(false)

  // Stock adjustment
  const [adjReason, setAdjReason] = useState<AdjustmentReason>('receive')
  const [adjDirection, setAdjDirection] = useState<'add' | 'remove'>('add')
  const [adjQuantity, setAdjQuantity] = useState('1')
  const [adjNotes, setAdjNotes] = useState('')
  const [adjIdempotencyKey, setAdjIdempotencyKey] = useState<string>(() =>
    createIdempotencyKey(),
  )
  const [adjSaving, setAdjSaving] = useState(false)

  // Movement history for selected product
  const [movements, setMovements] = useState<InventoryMovementEntry[]>([])
  const [movementsLoading, setMovementsLoading] = useState(false)

  const [detailSuccess, setDetailSuccess] = useState('')
  const [detailError, setDetailError] = useState('')

  const csvPreview = useMemo(() => {
    if (!csvText.trim()) return null
    return parseAndValidateCatalogCsv(csvText)
  }, [csvText])

  const loadCatalog = useCallback(async () => {
    if (!storeId) {
      setItems([])
      setLoading(false)
      return
    }

    setLoading(true)
    setLoadError('')

    try {
      const pageSize = 1000
      let from = 0
      const allRows: ManagedStoreProduct[] = []
      while (true) {
        const { data, error } = await supabase
          .from('store_products')
          .select(`
            id,
            store_id,
            product_id,
            sku,
            price,
            currency_code,
            is_available,
            products!inner (
              id,
              name,
              brand,
              category,
              unit_label,
              image_url,
              is_active,
              product_barcodes (
                id,
                barcode,
                barcode_format
              )
            ),
            inventory (
              id,
              on_hand,
              reserved
            )
          `)
          .eq('store_id', storeId)
          .order('created_at', { ascending: false })
          .range(from, from + pageSize - 1)

        if (error) throw new Error(error.message)
        const batch = (data ?? []) as unknown as ManagedStoreProduct[]
        allRows.push(...batch)
        if (batch.length < pageSize) break
        from += pageSize
      }

      const mapped = allRows.sort(
        (a, b) => a.products.name.localeCompare(b.products.name),
      )
      setItems(mapped)
      setCatalogPage(1)
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Could not load store catalogue: ${err.message}`
          : 'Could not load store catalogue.',
      )
    } finally {
      setLoading(false)
    }
  }, [storeId])

  useEffect(() => {
    void loadCatalog()
  }, [loadCatalog])

  const selectedItem = items.find(item => item.id === selectedId) ?? null
  const selectedInventory = getInventorySnapshot(selectedItem?.inventory)

  const loadMovements = useCallback(async (inventoryId: string) => {
    setMovementsLoading(true)
    try {
      const { data, error } = await supabase
        .from('inventory_movements')
        .select(
          'id, inventory_id, quantity_delta, quantity_after, reason, notes, performed_by, created_at',
        )
        .eq('inventory_id', inventoryId)
        .order('created_at', { ascending: false })
        .limit(20)

      if (error) throw new Error(error.message)

      setMovements((data ?? []) as InventoryMovementEntry[])
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? `Could not load movement history: ${err.message}`
          : 'Could not load movement history.',
      )
    } finally {
      setMovementsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!selectedItem) {
      setMovements([])
      return
    }
    setEditPrice(String(selectedItem.price))
    setEditSku(selectedItem.sku ?? '')
    setEditAvailable(selectedItem.is_available)
    setExtraBarcode('')
    setAdjReason('receive')
    setAdjDirection('add')
    setAdjQuantity('1')
    setAdjNotes('')
    setAdjIdempotencyKey(createIdempotencyKey())
    setDetailError('')

    if (selectedInventory?.id) {
      void loadMovements(selectedInventory.id)
    } else {
      setMovements([])
    }
  }, [selectedItem, selectedInventory?.id, loadMovements])

  useEffect(() => {
    setAdjIdempotencyKey(createIdempotencyKey())
  }, [selectedId, adjReason, adjDirection, adjQuantity, adjNotes])

  const handleDownloadSampleCsv = () => {
    const blob = new Blob([getSampleCatalogCsv()], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'quickcart-catalog-template.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleCsvFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]
    if (!file) return

    setCsvFileName(file.name)
    setCsvImportSummary('')
    setCsvImportFailures([])

    const content = await file.text()
    setCsvText(content)
    event.target.value = ''
  }

  const handleRunCsvImport = async () => {
    if (!csvPreview || csvPreview.validRows.length === 0 || csvImporting) return

    setCsvImporting(true)
    setCsvImportSummary('')
    setCsvImportFailures([])

    let importedCount = 0
    let stockedCount = 0
    const rowFailures: string[] = []
    const batchTag = csvFileName || 'CSV bulk import'

    for (const row of csvPreview.validRows) {
      try {
        const { data: storeProductId, error: upsertError } = await supabase.rpc(
          'upsert_store_catalog_product',
          {
            p_store_id: storeId,
            p_name: row.name,
            p_price: row.price,
            p_sku: row.sku,
            p_barcode: row.barcode,
            p_barcode_format: null,
            p_brand: row.brand,
            p_category: row.category,
            p_unit_label: row.unit_label,
            p_image_url: null,
            p_currency_code: 'INR',
          },
        )

        if (upsertError) throw new Error(upsertError.message)
        importedCount += 1

        if (row.initial_stock > 0 && storeProductId) {
          const { error: stockError } = await supabase.rpc(
            'adjust_store_inventory',
            {
              p_store_product_id: storeProductId as string,
              p_quantity_delta: row.initial_stock,
              p_reason: 'receive',
              p_notes: `Initial stock via ${batchTag} (row ${row.rowNumber})`,
              p_idempotency_key: createIdempotencyKey(),
            },
          )
          if (stockError) throw new Error(stockError.message)
          stockedCount += 1
        }
      } catch (err) {
        rowFailures.push(
          `Row ${row.rowNumber} (${row.name}): ${
            err instanceof Error ? err.message : 'Import error'
          }`,
        )
      }
    }

    setCsvImportFailures(rowFailures)
    setCsvImportSummary(
      `Imported ${importedCount} of ${csvPreview.validRows.length} product(s)` +
        (stockedCount > 0 ? ` and recorded initial stock for ${stockedCount}.` : '.'),
    )
    setCsvImporting(false)
    await loadCatalog()
  }

  const handleCreateProduct = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault()
    if (addSaving) return

    const parsedPrice = Number(newPrice)
    if (!newName.trim() || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setAddError('Enter a valid product name and non-negative price.')
      return
    }

    setAddSaving(true)
    setAddError('')

    try {
      const { data, error } = await supabase.rpc(
        'upsert_store_catalog_product',
        {
          p_store_id: storeId,
          p_name: newName.trim(),
          p_price: parsedPrice,
          p_sku: newSku.trim() || null,
          p_barcode: newBarcode.trim() || null,
          p_barcode_format: null,
          p_brand: newBrand.trim() || null,
          p_category: newCategory.trim() || null,
          p_unit_label: newUnitLabel.trim() || null,
          p_image_url: null,
          p_currency_code: 'INR',
        },
      )

      if (error) throw new Error(error.message)

      setNewName('')
      setNewBrand('')
      setNewCategory('')
      setNewUnitLabel('')
      setNewSku('')
      setNewBarcode('')
      setNewPrice('')
      setShowAddForm(false)
      await loadCatalog()
      if (data) {
        setSelectedId(data as string)
        setDetailSuccess(
          'Product saved to store catalogue. Set initial stock below.',
        )
      }
    } catch (err) {
      setAddError(
        err instanceof Error ? err.message : 'Could not add product.',
      )
    } finally {
      setAddSaving(false)
    }
  }

  const handleSaveStoreProduct = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault()
    if (!selectedItem || priceSaving) return

    const parsedPrice = Number(editPrice)
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setDetailError('Enter a valid non-negative price.')
      return
    }

    setPriceSaving(true)
    setDetailError('')
    setDetailSuccess('')

    try {
      const { error } = await supabase
        .from('store_products')
        .update({
          price: parsedPrice,
          sku: editSku.trim() || null,
          is_available: editAvailable,
        })
        .eq('id', selectedItem.id)
        .eq('store_id', storeId)

      if (error) throw new Error(error.message)

      setDetailSuccess('Store pricing and availability updated.')
      await loadCatalog()
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Could not update product.',
      )
    } finally {
      setPriceSaving(false)
    }
  }

  const handleRemoveStoreProduct = async () => {
    if (!selectedItem || removingProduct || priceSaving) return

    const confirmed = window.confirm(
      `Remove "${selectedItem.products.name}" from this store? If it has never been ordered it will be deleted permanently; if past orders exist it will be hidden from customers.`,
    )
    if (!confirmed) return

    setRemovingProduct(true)
    setDetailError('')
    setDetailSuccess('')

    try {
      const { data, error } = await supabase.rpc('remove_store_catalog_product', {
        p_store_id: storeId,
        p_store_product_id: selectedItem.id,
      })

      if (error) throw new Error(error.message)

      const outcome = String(data ?? 'deleted')
      const removedName = selectedItem.products.name
      await loadCatalog()
      if (outcome === 'hidden') {
        setDetailSuccess(
          `"${removedName}" has past orders, so it was hidden from customers to keep historical receipts intact.`,
        )
      } else {
        setSelectedId(null)
      }
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Could not remove product from store.',
      )
    } finally {
      setRemovingProduct(false)
    }
  }

  const handleAddBarcode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedItem || barcodeSaving || !extraBarcode.trim()) return

    setBarcodeSaving(true)
    setDetailError('')
    setDetailSuccess('')

    try {
      const { error } = await supabase.rpc('add_store_product_barcode', {
        p_store_id: storeId,
        p_product_id: selectedItem.product_id,
        p_barcode: extraBarcode.trim(),
        p_barcode_format: null,
      })

      if (error) throw new Error(error.message)

      setExtraBarcode('')
      setDetailSuccess('Barcode linked to product.')
      await loadCatalog()
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Could not add barcode.',
      )
    } finally {
      setBarcodeSaving(false)
    }
  }

  const handleAdjustInventory = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault()
    if (!selectedItem || adjSaving) return

    const qty = Math.floor(Number(adjQuantity))
    if (Number.isNaN(qty) || qty <= 0) {
      setDetailError('Quantity must be a positive whole number.')
      return
    }

    const signedDelta = adjDirection === 'add' ? qty : -qty

    setAdjSaving(true)
    setDetailError('')
    setDetailSuccess('')

    try {
      const { error } = await supabase.rpc('adjust_store_inventory', {
        p_store_product_id: selectedItem.id,
        p_quantity_delta: signedDelta,
        p_reason: adjReason,
        p_notes: adjNotes.trim() || null,
        p_idempotency_key: adjIdempotencyKey,
      })

      if (error) throw new Error(error.message)

      setAdjQuantity('1')
      setAdjNotes('')
      setAdjIdempotencyKey(createIdempotencyKey())
      setDetailSuccess(
        `Inventory updated (${signedDelta > 0 ? `+${signedDelta}` : signedDelta} units).`,
      )
      await loadCatalog()
      if (selectedInventory?.id) {
        await loadMovements(selectedInventory.id)
      }
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Inventory adjustment failed.',
      )
    } finally {
      setAdjSaving(false)
    }
  }

  // Product Detail & Inventory Adjustment View
  if (selectedItem) {
    const onHand = selectedInventory?.on_hand ?? 0
    const reserved = selectedInventory?.reserved ?? 0
    const available = onHand - reserved

    return (
      <section className="entry-card">
        <div className="customer-nav-bar">
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setSelectedId(null)
              setDetailSuccess('')
              setDetailError('')
            }}
          >
            <ArrowLeft size={16} />
            Back to Catalogue
          </button>

          <button
            className="secondary-button"
            type="button"
            disabled={loading}
            onClick={() => {
              void loadCatalog()
              if (selectedInventory?.id) {
                void loadMovements(selectedInventory.id)
              }
            }}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>

        <div className="staff-order-detail-header">
          <div>
            <span
              className={`order-status-badge ${
                selectedItem.is_available ? 'paid' : 'cancelled'
              }`}
            >
              {selectedItem.is_available ? 'AVAILABLE IN STORE' : 'HIDDEN'}
            </span>
            <h2>{selectedItem.products.name}</h2>
            <small style={{ color: '#647269' }}>
              {[
                selectedItem.products.brand,
                selectedItem.products.unit_label,
                selectedItem.products.category,
              ]
                .filter(Boolean)
                .join(' · ') || 'Standard catalogue item'}
            </small>
          </div>

          <strong className="staff-order-total-hero">
            {formatPrice(Number(selectedItem.price), selectedItem.currency_code)}
          </strong>
        </div>

        <div
          className="store-stats"
          style={{ gridTemplateColumns: '1fr 1fr 1fr' }}
        >
          <div className="stat-card">
            <div>
              <small>On hand</small>
              <strong>{onHand}</strong>
            </div>
          </div>
          <div className="stat-card">
            <div>
              <small>Reserved</small>
              <strong>{reserved}</strong>
            </div>
          </div>
          <div className="stat-card">
            <div>
              <small>Available</small>
              <strong>{available}</strong>
            </div>
          </div>
        </div>

        {detailSuccess && (
          <p className="app-info-banner" role="status">
            {detailSuccess}
          </p>
        )}
        {detailError && <p className="app-error">{detailError}</p>}

        {/* Store Pricing & Availability */}
        <form
          className="verification-record-box"
          onSubmit={event => void handleSaveStoreProduct(event)}
        >
          <strong style={{ fontSize: 14 }}>
            <Tag
              size={15}
              style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
            />
            Store Price &amp; Availability
          </strong>

          <div className="policy-field">
            <label className="manual-code-label" htmlFor="edit-prod-price">
              Selling price (INR)
            </label>
            <input
              id="edit-prod-price"
              type="number"
              min={0}
              step="0.01"
              value={editPrice}
              disabled={priceSaving}
              onChange={event => setEditPrice(event.target.value)}
              required
            />
          </div>

          <div className="policy-field">
            <label className="manual-code-label" htmlFor="edit-prod-sku">
              Store SKU
            </label>
            <input
              id="edit-prod-sku"
              type="text"
              value={editSku}
              disabled={priceSaving}
              onChange={event => setEditSku(event.target.value)}
              placeholder="e.g. QC-RICE-003"
            />
          </div>

          <label className="catalog-checkbox-row">
            <input
              type="checkbox"
              checked={editAvailable}
              disabled={priceSaving}
              onChange={event => setEditAvailable(event.target.checked)}
            />
            <span>Available for customers to scan and purchase</span>
          </label>

          <button
            className="secondary-button"
            type="submit"
            disabled={priceSaving || removingProduct}
            style={{ width: '100%' }}
          >
            <Save size={15} />
            {priceSaving ? 'Saving...' : 'Save Price & Availability'}
          </button>

          <button
            className="danger-outline-button"
            type="button"
            disabled={priceSaving || removingProduct}
            onClick={() => void handleRemoveStoreProduct()}
            style={{ width: '100%', marginTop: 8 }}
          >
            <Trash2 size={15} />
            {removingProduct ? 'Removing...' : 'Remove Product from Store'}
          </button>
        </form>

        {/* Registered Barcodes */}
        <div className="verification-record-box">
          <strong style={{ fontSize: 14 }}>
            <Barcode
              size={15}
              style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
            />
            Registered Barcodes ({selectedItem.products.product_barcodes.length})
          </strong>

          {selectedItem.products.product_barcodes.length === 0 ? (
            <p style={{ margin: 0, fontSize: 12, color: '#647269' }}>
              No barcodes linked yet. Customers can still find this item by name.
            </p>
          ) : (
            <div className="feature-tags">
              {selectedItem.products.product_barcodes.map(pb => (
                <span key={pb.id} className="mono-id">
                  {pb.barcode}
                </span>
              ))}
            </div>
          )}

          <form
            className="manual-code-row"
            onSubmit={event => void handleAddBarcode(event)}
          >
            <input
              type="text"
              value={extraBarcode}
              disabled={barcodeSaving}
              onChange={event => setExtraBarcode(event.target.value)}
              placeholder="Add EAN / UPC barcode..."
            />
            <button
              type="submit"
              disabled={barcodeSaving || !extraBarcode.trim()}
            >
              {barcodeSaving ? 'Adding...' : 'Link'}
            </button>
          </form>
        </div>

        {/* Audited Stock Adjustment (adjust_store_inventory) */}
        <form
          className="verification-record-box"
          onSubmit={event => void handleAdjustInventory(event)}
        >
          <strong style={{ fontSize: 14 }}>
            <Boxes
              size={15}
              style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
            />
            Adjust Stock (Audited)
          </strong>

          <div className="verification-record-buttons">
            <select
              className="policy-select"
              value={adjDirection}
              disabled={adjSaving}
              onChange={event =>
                setAdjDirection(event.target.value as 'add' | 'remove')
              }
              aria-label="Adjustment direction"
            >
              <option value="add">+ Add stock</option>
              <option value="remove">- Deduct stock</option>
            </select>

            <select
              className="policy-select"
              value={adjReason}
              disabled={adjSaving}
              onChange={event =>
                setAdjReason(event.target.value as AdjustmentReason)
              }
              aria-label="Adjustment reason"
            >
              <option value="receive">Receive delivery</option>
              <option value="adjustment">Stock count adjustment</option>
              <option value="return">Customer return</option>
              <option value="damage">Damaged / expired</option>
              <option value="transfer_in">Branch transfer in</option>
              <option value="transfer_out">Branch transfer out</option>
            </select>
          </div>

          <div className="policy-field">
            <label className="manual-code-label" htmlFor="adj-qty-input">
              Quantity (units)
            </label>
            <input
              id="adj-qty-input"
              type="number"
              min={1}
              step={1}
              value={adjQuantity}
              disabled={adjSaving}
              onChange={event => setAdjQuantity(event.target.value)}
              required
            />
          </div>

          <div className="policy-field">
            <label className="manual-code-label" htmlFor="adj-notes-input">
              Audit note (optional)
            </label>
            <input
              id="adj-notes-input"
              type="text"
              value={adjNotes}
              disabled={adjSaving}
              onChange={event => setAdjNotes(event.target.value)}
              placeholder="e.g. Morning supplier invoice #104"
            />
          </div>

          <button
            className="primary-button"
            type="submit"
            disabled={adjSaving}
          >
            {adjSaving ? 'Recording Adjustment...' : 'Apply Stock Adjustment'}
          </button>
        </form>

        {/* Inventory Movement Audit History */}
        <div className="order-meta-box">
          <strong style={{ fontSize: 13 }}>
            <History
              size={14}
              style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
            />
            Recent Inventory Movements
          </strong>

          {movementsLoading ? (
            <small style={{ color: '#647269' }}>Loading audit log...</small>
          ) : movements.length === 0 ? (
            <small style={{ color: '#647269' }}>
              No recorded stock movements yet.
            </small>
          ) : (
            movements.map(mv => (
              <div className="order-meta-row" key={mv.id}>
                <span>
                  <strong>
                    {mv.quantity_delta > 0
                      ? `+${mv.quantity_delta}`
                      : mv.quantity_delta}
                  </strong>{' '}
                  ({mv.reason}) → after: {mv.quantity_after}
                  {mv.notes ? ` · ${mv.notes}` : ''}
                </span>
                <small>{formatTimestamp(mv.created_at)}</small>
              </div>
            ))
          )}
        </div>
      </section>
    )
  }

  // Bulk CSV Import View (FR-022)
  if (showCsvImport) {
    return (
      <section className="entry-card">
        <div className="customer-nav-bar">
          <button
            className="text-button"
            type="button"
            disabled={csvImporting}
            onClick={() => {
              setShowCsvImport(false)
              setCsvImportSummary('')
              setCsvImportFailures([])
            }}
          >
            <ArrowLeft size={16} />
            Back to Catalogue
          </button>

          <span className="location-badge">
            <FileSpreadsheet size={13} />
            BULK CSV IMPORT
          </span>
        </div>

        <div className="cart-heading">
          <div>
            <h2>Import Products via CSV</h2>
            <p>
              Upload a spreadsheet for {storeName}. Required columns:{' '}
              <code>name,price</code>. Optional:{' '}
              <code>barcode,sku,brand,category,unit_label,initial_stock</code>.
            </p>
          </div>
        </div>

        <div className="verification-record-buttons">
          <button
            className="secondary-button"
            type="button"
            disabled={csvImporting}
            onClick={handleDownloadSampleCsv}
          >
            <Download size={15} />
            Download CSV Template
          </button>

          <label
            className="secondary-button"
            style={{ cursor: csvImporting ? 'not-allowed' : 'pointer' }}
          >
            <Upload size={15} />
            {csvFileName ? csvFileName : 'Choose .CSV File'}
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={csvImporting}
              onChange={event => void handleCsvFileSelected(event)}
              style={{ display: 'none' }}
            />
          </label>
        </div>

        <div className="policy-field">
          <label className="manual-code-label" htmlFor="csv-raw-textarea">
            CSV rows (upload a file above or paste CSV directly)
          </label>
          <textarea
            id="csv-raw-textarea"
            rows={6}
            value={csvText}
            disabled={csvImporting}
            onChange={event => {
              setCsvText(event.target.value)
              setCsvImportSummary('')
              setCsvImportFailures([])
            }}
            placeholder={
              'name,price,barcode,sku,brand,category,unit_label,initial_stock\n"Toor Dal 1kg",145.00,8901234567001,QC-DAL-101,"Tata Sampann",Staples,1kg,25'
            }
            style={{
              width: '100%',
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid #cbd7cf',
              fontFamily: 'monospace',
              fontSize: 12,
              resize: 'vertical',
            }}
          />
        </div>

        {csvPreview && csvPreview.headerError && (
          <p className="app-error">{csvPreview.headerError}</p>
        )}

        {csvPreview && !csvPreview.headerError && (
          <div className="verification-record-box">
            <strong style={{ fontSize: 13 }}>
              Pre-Import Validation Preview
            </strong>

            <div className="store-stats" style={{ marginBottom: 4 }}>
              <div className="stat-card">
                <div>
                  <small>Ready to import</small>
                  <strong>{csvPreview.validRows.length} row(s)</strong>
                </div>
              </div>
              <div className="stat-card">
                <div>
                  <small>Validation errors</small>
                  <strong>{csvPreview.errors.length} row(s)</strong>
                </div>
              </div>
            </div>

            {csvPreview.errors.length > 0 && (
              <div className="verification-gate-banner pending">
                <div className="verification-gate-top">
                  <AlertTriangle size={15} />
                  <strong>Rows skipped due to validation errors</strong>
                </div>
                {csvPreview.errors.slice(0, 6).map(err => (
                  <p key={`${err.rowNumber}-${err.rawName}`}>
                    Row {err.rowNumber} ({err.rawName}): {err.message}
                  </p>
                ))}
              </div>
            )}

            {csvPreview.validRows.length > 0 && (
              <div className="order-meta-box">
                {csvPreview.validRows.slice(0, 5).map(row => (
                  <div className="order-meta-row" key={row.rowNumber}>
                    <span>
                      <strong>{row.name}</strong>
                      {row.barcode ? ` · ${row.barcode}` : ''}
                      {row.initial_stock > 0
                        ? ` · +${row.initial_stock} stock`
                        : ''}
                    </span>
                    <strong>{formatPrice(row.price, 'INR')}</strong>
                  </div>
                ))}
                {csvPreview.validRows.length > 5 && (
                  <small style={{ color: '#647269' }}>
                    + {csvPreview.validRows.length - 5} more valid row(s)...
                  </small>
                )}
              </div>
            )}

            <button
              className="primary-button"
              type="button"
              disabled={csvImporting || csvPreview.validRows.length === 0}
              onClick={() => void handleRunCsvImport()}
            >
              <CheckCircle2 size={18} />
              {csvImporting
                ? 'Importing Products...'
                : `Import ${csvPreview.validRows.length} Valid Product(s)`}
            </button>
          </div>
        )}

        {csvImportSummary && (
          <p className="app-info-banner" role="status">
            {csvImportSummary}
          </p>
        )}

        {csvImportFailures.length > 0 && (
          <div className="app-error">
            {csvImportFailures.map(msg => (
              <div key={msg}>{msg}</div>
            ))}
          </div>
        )}
      </section>
    )
  }

  // Add Single Product Form View
  if (showAddForm) {
    return (
      <section className="entry-card">
        <div className="customer-nav-bar">
          <button
            className="text-button"
            type="button"
            disabled={addSaving}
            onClick={() => {
              setShowAddForm(false)
              setAddError('')
            }}
          >
            <ArrowLeft size={16} />
            Back to Catalogue
          </button>

          <span className="location-badge">
            <PackagePlus size={13} />
            NEW PRODUCT
          </span>
        </div>

        <div className="cart-heading">
          <div>
            <h2>Add Store Product</h2>
            <p>Create a product and link its barcode to {storeName}.</p>
          </div>
        </div>

        <form
          className="policy-form"
          onSubmit={event => void handleCreateProduct(event)}
        >
          <div className="policy-field">
            <label className="manual-code-label" htmlFor="new-prod-name">
              Product name *
            </label>
            <input
              id="new-prod-name"
              type="text"
              value={newName}
              disabled={addSaving}
              onChange={event => setNewName(event.target.value)}
              placeholder="e.g. Toor Dal 1kg"
              required
            />
          </div>

          <div className="verification-record-buttons">
            <div className="policy-field">
              <label className="manual-code-label" htmlFor="new-prod-price">
                Price (INR) *
              </label>
              <input
                id="new-prod-price"
                type="number"
                min={0}
                step="0.01"
                value={newPrice}
                disabled={addSaving}
                onChange={event => setNewPrice(event.target.value)}
                placeholder="140.00"
                required
              />
            </div>

            <div className="policy-field">
              <label className="manual-code-label" htmlFor="new-prod-unit">
                Unit label
              </label>
              <input
                id="new-prod-unit"
                type="text"
                value={newUnitLabel}
                disabled={addSaving}
                onChange={event => setNewUnitLabel(event.target.value)}
                placeholder="1kg / 500ml"
              />
            </div>
          </div>

          <div className="verification-record-buttons">
            <div className="policy-field">
              <label className="manual-code-label" htmlFor="new-prod-brand">
                Brand
              </label>
              <input
                id="new-prod-brand"
                type="text"
                value={newBrand}
                disabled={addSaving}
                onChange={event => setNewBrand(event.target.value)}
                placeholder="e.g. Tata Sampann"
              />
            </div>

            <div className="policy-field">
              <label className="manual-code-label" htmlFor="new-prod-sku">
                Store SKU
              </label>
              <input
                id="new-prod-sku"
                type="text"
                value={newSku}
                disabled={addSaving}
                onChange={event => setNewSku(event.target.value)}
                placeholder="QC-DAL-009"
              />
            </div>
          </div>

          <div className="policy-field">
            <label className="manual-code-label" htmlFor="new-prod-barcode">
              Barcode (EAN / UPC)
            </label>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                <input
              id="new-prod-barcode"
              type="text"
              value={newBarcode}
              disabled={addSaving}
              onChange={event => setNewBarcode(event.target.value)}
              placeholder="8901234567890"
            />
              </div>
              <button
                type="button"
                className="secondary-button"
                disabled={addSaving}
                onClick={() => setShowAddScanner(true)}
                style={{ whiteSpace: 'nowrap' }}
              >
                <Barcode size={16} />
                Scan
              </button>
            </div>
            {showAddScanner && (
              <BarcodeScanner
                onScan={(code) => {
                  setNewBarcode(code)
                  setShowAddScanner(false)
                }}
                onClose={() => setShowAddScanner(false)}
              />
            )}
          </div>

          <div className="policy-field">
            <label className="manual-code-label" htmlFor="new-prod-category">
              Category
            </label>
            <input
              id="new-prod-category"
              type="text"
              value={newCategory}
              disabled={addSaving}
              onChange={event => setNewCategory(event.target.value)}
              placeholder="Staples / Dairy / Snacks"
            />
          </div>

          {addError && <p className="app-error">{addError}</p>}

          <button
            className="primary-button"
            type="submit"
            disabled={addSaving}
          >
            <PackagePlus size={18} />
            {addSaving ? 'Saving Product...' : 'Save Product to Store'}
          </button>
        </form>
      </section>
    )
  }

  // Store Catalogue & Stock Overview List
  const query = searchQuery.trim().toLowerCase()
  const filteredItems = items.filter(item => {
    if (!query) return true
    const barcodeMatch = item.products.product_barcodes.some(b =>
      b.barcode.toLowerCase().includes(query),
    )
    return (
      item.products.name.toLowerCase().includes(query) ||
      (item.sku ?? '').toLowerCase().includes(query) ||
      (item.products.brand ?? '').toLowerCase().includes(query) ||
      barcodeMatch
    )
  })

  return (
    <section className="entry-card">
      <div className="cart-heading">
        <div>
          <h2>Products &amp; Inventory</h2>
          <p>
            {storeName} · {items.length} product{items.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="desk-header-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setCsvImportSummary('')
              setCsvImportFailures([])
              setShowCsvImport(true)
            }}
          >
            <FileSpreadsheet size={15} />
            Import CSV
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setAddError('')
              setShowAddForm(true)
            }}
          >
            <PackagePlus size={15} />
            Add Product
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={loading}
            onClick={() => void loadCatalog()}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </div>

      <div className="staff-search-row">
        <Search size={16} />
        <input
          type="search"
          value={searchQuery}
          onChange={event => { setSearchQuery(event.target.value); setCatalogPage(1) }}
          placeholder="Search name, SKU, or barcode..."
          aria-label="Search store catalogue"
        />
      </div>

      {loadError && <p className="app-error">{loadError}</p>}

      {loading ? (
        <div className="lookup-loading">
          <RefreshCw size={22} />
          <p>Loading catalogue and stock...</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="cart-empty">
          <Boxes size={32} />
          <h3>No matching products found</h3>
          <p>Add a product, import a CSV, or clear your search filter.</p>
        </div>
      ) : (
        <div className="staff-order-list">
          {filteredItems.slice((catalogPage - 1) * 50, catalogPage * 50).map(item => {
            const inv = getInventorySnapshot(item.inventory)
            const onHand = inv?.on_hand ?? 0
            const reserved = inv?.reserved ?? 0
            const available = onHand - reserved

            return (
              <button
                key={item.id}
                type="button"
                className="staff-order-card"
                onClick={() => {
                  setDetailSuccess('')
                  setDetailError('')
                  setSelectedId(item.id)
                }}
              >
                <div className="staff-order-card-top">
                  <strong>{item.products.name}</strong>
                  <span
                    className={`order-status-badge ${
                      !item.is_available
                        ? 'cancelled'
                        : available <= 5
                          ? 'pending'
                          : 'paid'
                    }`}
                  >
                    {!item.is_available
                      ? 'HIDDEN'
                      : `${available} AVAIL (${onHand} ON HAND)`}
                  </span>
                </div>

                <div className="staff-order-card-meta">
                  <span>
                    {[
                      item.sku ? `SKU ${item.sku}` : null,
                      item.products.unit_label,
                      item.products.product_barcodes[0]?.barcode
                        ? `Barcode ${item.products.product_barcodes[0].barcode}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No SKU'}
                  </span>
                  <strong>
                    {formatPrice(Number(item.price), item.currency_code)}
                  </strong>
                </div>
              </button>
            )
          })}
          {filteredItems.length > 50 && (<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, gap: 8 }}><button className="secondary-button" type="button" disabled={catalogPage <= 1} onClick={() => setCatalogPage(p => Math.max(1, p - 1))}>Previous</button><small>Page {catalogPage} of {Math.ceil(filteredItems.length / 50)} ({filteredItems.length} SKUs)</small><button className="secondary-button" type="button" disabled={catalogPage >= Math.ceil(filteredItems.length / 50)} onClick={() => setCatalogPage(p => p + 1)}>Next</button></div>)}
        </div>
      )}
    </section>
  )
}