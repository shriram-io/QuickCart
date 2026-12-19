import { useState } from 'react'
import { KeyRound, Save, Store } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type StoreSettingsPanelProps = {
  mode: 'store' | 'account'
  storeId: string
  initialStore: {
    name: string
    address_line?: string | null
    city?: string | null
    state?: string | null
    phone?: string | null
    gst_number?: string | null
    fssai_number?: string | null
  }
  userEmail: string
  onStoreUpdated?: () => void
}

export function StoreSettingsPanel({
  mode,
  storeId,
  initialStore,
  userEmail,
  onStoreUpdated,
}: StoreSettingsPanelProps) {
  const [name, setName] = useState(initialStore.name)
  const [address, setAddress] = useState(initialStore.address_line ?? '')
  const [city, setCity] = useState(initialStore.city ?? '')
  const [stateVal, setStateVal] = useState(initialStore.state ?? '')
  const [phone, setPhone] = useState(initialStore.phone ?? '')
  const [gst, setGst] = useState(initialStore.gst_number ?? '')
  const [fssai, setFssai] = useState(initialStore.fssai_number ?? '')
  const [savingStore, setSavingStore] = useState(false)
  const [storeMsg, setStoreMsg] = useState('')
  const [storeErr, setStoreErr] = useState('')

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPwd, setSavingPwd] = useState(false)
  const [pwdMsg, setPwdMsg] = useState('')
  const [pwdErr, setPwdErr] = useState('')

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setStoreErr('Store name cannot be empty.')
      return
    }
    setSavingStore(true)
    setStoreMsg('')
    setStoreErr('')

    const { error } = await supabase
      .from('stores')
      .update({
        name: name.trim(),
        address_line: address.trim() || null,
        city: city.trim() || null,
        state: stateVal.trim() || null,
        phone: phone.trim() || null,
        gst_number: gst.trim() || null,
        fssai_number: fssai.trim() || null,
      })
      .eq('id', storeId)

    setSavingStore(false)
    if (error) {
      setStoreErr(error.message)
      return
    }
    setStoreMsg('Store settings saved successfully.')
    onStoreUpdated?.()
  }

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwdMsg('')
    setPwdErr('')

    if (newPassword.length < 6) {
      setPwdErr('Password must be at least 6 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPwdErr('Passwords do not match.')
      return
    }

    setSavingPwd(true)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    setSavingPwd(false)

    if (error) {
      setPwdErr(error.message)
      return
    }
    setNewPassword('')
    setConfirmPassword('')
    setPwdMsg('Password updated successfully.')
  }

  if (mode === 'account') {
    return (
      <section className="qc-panel">
        <div className="qc-panel-header">
          <KeyRound size={20} />
          <div>
            <h2>Account &amp; Security</h2>
            <p>Manage your login email and update your workspace password.</p>
          </div>
        </div>

        <div className="qc-field-readonly">
          <small>Signed in as</small>
          <strong>{userEmail}</strong>
        </div>

        <form className="qc-form" onSubmit={e => void handleUpdatePassword(e)}>
          <label className="qc-label">
            New Password
            <input
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              disabled={savingPwd}
            />
          </label>
          <label className="qc-label">
            Confirm New Password
            <input
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              disabled={savingPwd}
            />
          </label>
          {pwdErr && <p className="app-error">{pwdErr}</p>}
          {pwdMsg && <p className="app-info-banner">{pwdMsg}</p>}
          <button type="submit" className="primary-button" disabled={savingPwd}>
            <Save size={16} />
            {savingPwd ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </section>
    )
  }

  return (
    <section className="qc-panel">
      <div className="qc-panel-header">
        <Store size={20} />
        <div>
          <h2>Store Settings</h2>
          <p>Update your store identity, receipt header, and compliance IDs.</p>
        </div>
      </div>

      <form className="qc-form" onSubmit={e => void handleSaveStore(e)}>
        <label className="qc-label">
          Store Name
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            disabled={savingStore}
            required
          />
        </label>

        <div className="qc-form-grid">
          <label className="qc-label">
            Address Line
            <input
              type="text"
              value={address}
              onChange={e => setAddress(e.target.value)}
              placeholder="Shop 12, Main Market Road"
              disabled={savingStore}
            />
          </label>
          <label className="qc-label">
            Phone Number
            <input
              type="text"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              disabled={savingStore}
            />
          </label>
          <label className="qc-label">
            City
            <input
              type="text"
              value={city}
              onChange={e => setCity(e.target.value)}
              disabled={savingStore}
            />
          </label>
          <label className="qc-label">
            State
            <input
              type="text"
              value={stateVal}
              onChange={e => setStateVal(e.target.value)}
              disabled={savingStore}
            />
          </label>
          <label className="qc-label">
            GST Number (GSTIN)
            <input
              type="text"
              value={gst}
              onChange={e => setGst(e.target.value)}
              placeholder="27ABCDE1234F1Z5"
              disabled={savingStore}
            />
          </label>
          <label className="qc-label">
            FSSAI License No.
            <input
              type="text"
              value={fssai}
              onChange={e => setFssai(e.target.value)}
              placeholder="11524012345678"
              disabled={savingStore}
            />
          </label>
        </div>

        {storeErr && <p className="app-error">{storeErr}</p>}
        {storeMsg && <p className="app-info-banner">{storeMsg}</p>}
        <button type="submit" className="primary-button" disabled={savingStore}>
          <Save size={16} />
          {savingStore ? 'Saving...' : 'Save Store Settings'}
        </button>
      </form>
    </section>
  )
}