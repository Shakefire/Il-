"use client"

import { useCallback, useEffect, useState } from "react"
import { api } from "@/lib/api"
import { formatNaira } from "@/lib/utils"
import { Pause, Play, Pencil, Trash2, Plus, X } from "lucide-react"

type DiscountType = "PERCENTAGE" | "FIXED_PER_NIGHT"

type PromotionRow = {
  id: string
  name: string
  discountType: DiscountType
  discountValue: number
  maxDiscountAmount?: number | null
  minimumNights?: number | null
  startDate: string
  endDate: string
  status: string
  lifecycle?: string
  createdAt?: string
}

type PreviewResult = {
  originalAccommodationSubtotal: number
  discountAmount: number
  discountedAccommodationSubtotal: number
  savings: number
  eligible: boolean
  ineligibilityReason?: string | null
  promotion?: { name: string } | null
}

type FormState = {
  name: string
  discountType: DiscountType
  discountValue: string
  maxDiscountAmount: string
  minimumNights: string
  startDate: string
  endDate: string
}

const emptyForm = (): FormState => ({
  name: "",
  discountType: "PERCENTAGE",
  discountValue: "20",
  maxDiscountAmount: "",
  minimumNights: "1",
  startDate: "",
  endDate: "",
})

type PropertyDiscountsPanelProps = {
  propertyId: string
  propertyTitle: string
  onClose: () => void
}

export const PropertyDiscountsPanel = ({
  propertyId,
  propertyTitle,
  onClose,
}: PropertyDiscountsPanelProps) => {
  const [promotions, setPromotions] = useState<PromotionRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm())
  const [isSaving, setIsSaving] = useState(false)
  const [previewCheckIn, setPreviewCheckIn] = useState("")
  const [previewCheckOut, setPreviewCheckOut] = useState("")
  const [preview, setPreview] = useState<PreviewResult | null>(null)

  const handleLoad = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const res = await api.listHostPromotions(propertyId)
      setPromotions(res.promotions || [])
    } catch (err: any) {
      setError(err.message || "Failed to load discounts")
    } finally {
      setIsLoading(false)
    }
  }, [propertyId])

  useEffect(() => {
    void handleLoad()
  }, [handleLoad])

  const handleOpenCreate = () => {
    setEditingId(null)
    setForm(emptyForm())
    setIsFormOpen(true)
    setPreview(null)
  }

  const handleOpenEdit = (promo: PromotionRow) => {
    setEditingId(promo.id)
    setForm({
      name: promo.name,
      discountType: promo.discountType,
      discountValue: String(promo.discountValue),
      maxDiscountAmount: promo.maxDiscountAmount != null ? String(promo.maxDiscountAmount) : "",
      minimumNights: promo.minimumNights != null ? String(promo.minimumNights) : "",
      startDate: promo.startDate,
      endDate: promo.endDate,
    })
    setIsFormOpen(true)
    setPreview(null)
  }

  const buildPayload = () => {
    const discountValue = Math.round(Number(form.discountValue))
    if (!form.name.trim()) throw new Error("Name is required")
    if (!form.startDate || !form.endDate) throw new Error("Start and end dates are required")
    if (form.startDate > form.endDate) throw new Error("Start date must be on or before end date")
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      throw new Error("Discount value must be a positive number")
    }
    if (form.discountType === "PERCENTAGE" && (discountValue < 1 || discountValue > 100)) {
      throw new Error("Percentage must be between 1 and 100")
    }
    return {
      name: form.name.trim(),
      discountType: form.discountType,
      discountValue,
      maxDiscountAmount: form.maxDiscountAmount
        ? Math.round(Number(form.maxDiscountAmount))
        : null,
      minimumNights: form.minimumNights ? Math.round(Number(form.minimumNights)) : null,
      startDate: form.startDate,
      endDate: form.endDate,
    }
  }

  const handleSave = async () => {
    setIsSaving(true)
    setError(null)
    setMessage(null)
    try {
      const payload = buildPayload()
      if (editingId) {
        await api.updateHostPromotion(propertyId, editingId, payload)
        setMessage("Discount updated")
      } else {
        await api.createHostPromotion(propertyId, payload)
        setMessage("Discount created")
      }
      setIsFormOpen(false)
      setEditingId(null)
      await handleLoad()
    } catch (err: any) {
      setError(err.message || "Could not save discount")
    } finally {
      setIsSaving(false)
    }
  }

  const handlePauseResume = async (promo: PromotionRow) => {
    setError(null)
    try {
      if (promo.status === "PAUSED") {
        await api.resumeHostPromotion(propertyId, promo.id)
        setMessage("Discount resumed")
      } else {
        await api.pauseHostPromotion(propertyId, promo.id)
        setMessage("Discount paused")
      }
      await handleLoad()
    } catch (err: any) {
      setError(err.message || "Could not update status")
    }
  }

  const handleDelete = async (promo: PromotionRow) => {
    if (!confirm(`Delete discount "${promo.name}"? Guests will no longer see it.`)) return
    setError(null)
    try {
      await api.deleteHostPromotion(propertyId, promo.id)
      setMessage("Discount deleted")
      await handleLoad()
    } catch (err: any) {
      setError(err.message || "Could not delete discount")
    }
  }

  const handlePreview = async () => {
    setError(null)
    setPreview(null)
    if (!previewCheckIn || !previewCheckOut) {
      setError("Enter preview check-in and check-out dates")
      return
    }
    try {
      const draft = buildPayload()
      const res = await api.previewHostPromotion(propertyId, {
        checkInDate: previewCheckIn,
        checkOutDate: previewCheckOut,
        draft,
      })
      setPreview(res)
    } catch (err: any) {
      setError(err.message || "Preview failed")
    }
  }

  const lifecycleLabel = (promo: PromotionRow) => {
    const life = promo.lifecycle || promo.status
    if (life === "SCHEDULED") return "Scheduled"
    if (life === "EXPIRED") return "Expired"
    if (life === "PAUSED") return "Paused"
    if (life === "ACTIVE") return "Active"
    return life
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Manage discounts"
    >
      <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-xl">
        <div className="sticky top-0 bg-white border-b border-[#E7E5E0] px-5 py-4 flex items-start justify-between gap-3 z-10">
          <div>
            <p className="text-[11px] uppercase tracking-wider font-bold text-[#6B6B67]">
              Manage listing · Discounts
            </p>
            <h2 className="font-display text-xl text-[#171717] mt-0.5">{propertyTitle}</h2>
            <p className="text-xs text-[#6B6B67] mt-1">
              Date-based discounts for this property only. Guests get the best eligible offer
              automatically — no coupon codes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-stone-100 min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Close discounts"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 text-rose-800 text-sm" role="alert">
              {error}
            </div>
          )}
          {message && (
            <div className="p-3 rounded-xl bg-emerald-50 text-emerald-900 text-sm">{message}</div>
          )}

          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-[#6B6B67]">
              {promotions.length} discount{promotions.length === 1 ? "" : "s"}
            </p>
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B5D45] text-white text-sm font-semibold min-h-[44px]"
            >
              <Plus size={16} aria-hidden="true" />
              <span>Create discount</span>
            </button>
          </div>

          {isLoading ? (
            <p className="text-sm text-[#6B6B67]">Loading discounts…</p>
          ) : promotions.length === 0 ? (
            <p className="text-sm text-[#6B6B67] py-6 text-center border border-dashed border-[#E7E5E0] rounded-xl">
              No discounts yet. Create one to offer a percentage or fixed nightly savings for a date
              range.
            </p>
          ) : (
            <ul className="space-y-3">
              {promotions.map((promo) => (
                <li
                  key={promo.id}
                  className="border border-[#E7E5E0] rounded-xl p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-[#171717]">{promo.name}</p>
                      <p className="text-xs text-[#6B6B67] mt-1">
                        {promo.discountType === "PERCENTAGE"
                          ? `${promo.discountValue}% off`
                          : `${formatNaira(promo.discountValue)} off / night`}
                        {promo.maxDiscountAmount
                          ? ` · max ${formatNaira(promo.maxDiscountAmount)}`
                          : ""}
                        {promo.minimumNights ? ` · min ${promo.minimumNights} nights` : ""}
                      </p>
                      <p className="text-xs text-[#6B6B67] mt-1">
                        {promo.startDate} → {promo.endDate} · {lifecycleLabel(promo)}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold uppercase tracking-wide px-2 py-1 rounded-md bg-stone-100 text-[#171717]">
                      {lifecycleLabel(promo)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(promo)}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-[#E7E5E0] min-h-[44px]"
                      aria-label={`Edit ${promo.name}`}
                    >
                      <Pencil size={12} aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePauseResume(promo)}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-[#E7E5E0] min-h-[44px]"
                      aria-label={
                        promo.status === "PAUSED" ? `Resume ${promo.name}` : `Pause ${promo.name}`
                      }
                    >
                      {promo.status === "PAUSED" ? (
                        <Play size={12} aria-hidden="true" />
                      ) : (
                        <Pause size={12} aria-hidden="true" />
                      )}
                      {promo.status === "PAUSED" ? "Resume" : "Pause"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(promo)}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-rose-200 text-rose-700 min-h-[44px]"
                      aria-label={`Delete ${promo.name}`}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {isFormOpen && (
            <div className="border border-[#E7E5E0] rounded-xl p-5 sm:p-6 space-y-5 bg-[#FAFAF8]">
              <div>
                <h3 className="font-medium text-[#171717] text-base">
                  {editingId ? "Edit discount" : "New discount"}
                </h3>
                <p className="text-xs text-[#6B6B67] mt-1">
                  Guests get this offer automatically — no coupon code.
                </p>
              </div>
              <label className="block text-sm font-semibold text-[#3D3D3A]">
                Name *
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="mt-2 w-full rounded-lg border border-[#E7E5E0] px-3 py-3 text-sm text-[#171717] min-h-[48px] bg-white"
                  aria-label="Discount name"
                  required
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <label className="block text-sm font-semibold text-[#3D3D3A]">
                  Type *
                  <select
                    value={form.discountType}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        discountType: e.target.value as DiscountType,
                      }))
                    }
                    className="mt-2 w-full rounded-lg border border-[#E7E5E0] px-3 py-3 text-sm min-h-[48px] bg-white"
                    aria-label="Discount type"
                  >
                    <option value="PERCENTAGE">Percentage</option>
                    <option value="FIXED_PER_NIGHT">Fixed ₦ per night</option>
                  </select>
                </label>
                <label className="block text-sm font-semibold text-[#3D3D3A]">
                  {form.discountType === "PERCENTAGE" ? "Percent (1–100) *" : "₦ off per night *"}
                  <input
                    type="number"
                    min={1}
                    value={form.discountValue}
                    onChange={(e) => setForm((f) => ({ ...f, discountValue: e.target.value }))}
                    className="mt-2 w-full rounded-lg border border-[#E7E5E0] px-3 py-3 text-sm min-h-[48px] bg-white"
                    aria-label="Discount value"
                    required
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <label className="block text-sm font-semibold text-[#3D3D3A]">
                  Max total discount (optional)
                  <input
                    type="number"
                    min={1}
                    value={form.maxDiscountAmount}
                    onChange={(e) => setForm((f) => ({ ...f, maxDiscountAmount: e.target.value }))}
                    className="mt-2 w-full rounded-lg border border-[#E7E5E0] px-3 py-3 text-sm min-h-[48px] bg-white"
                    aria-label="Maximum discount amount"
                    placeholder="e.g. 30000"
                  />
                </label>
                <label className="block text-sm font-semibold text-[#3D3D3A]">
                  Minimum nights (optional)
                  <input
                    type="number"
                    min={1}
                    value={form.minimumNights}
                    onChange={(e) => setForm((f) => ({ ...f, minimumNights: e.target.value }))}
                    className="mt-2 w-full rounded-lg border border-[#E7E5E0] px-3 py-3 text-sm min-h-[48px] bg-white"
                    aria-label="Minimum nights"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <label className="block text-sm font-semibold text-[#3D3D3A]">
                  Start date *
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                    className="mt-2 w-full rounded-lg border border-[#E7E5E0] px-3 py-3 text-sm min-h-[48px] bg-white"
                    aria-label="Promotion start date"
                    required
                  />
                </label>
                <label className="block text-sm font-semibold text-[#3D3D3A]">
                  End date *
                  <input
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                    className="mt-2 w-full rounded-lg border border-[#E7E5E0] px-3 py-3 text-sm min-h-[48px] bg-white"
                    aria-label="Promotion end date"
                    required
                  />
                </label>
              </div>

              <div className="border-t border-[#E7E5E0] pt-5 space-y-3">
                <p className="text-sm font-semibold text-[#3D3D3A]">Preview stay savings</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <input
                    type="date"
                    value={previewCheckIn}
                    onChange={(e) => setPreviewCheckIn(e.target.value)}
                    className="rounded-lg border border-[#E7E5E0] px-3 py-3 text-sm min-h-[48px] bg-white"
                    aria-label="Preview check-in"
                  />
                  <input
                    type="date"
                    value={previewCheckOut}
                    onChange={(e) => setPreviewCheckOut(e.target.value)}
                    className="rounded-lg border border-[#E7E5E0] px-3 py-3 text-sm min-h-[48px] bg-white"
                    aria-label="Preview check-out"
                  />
                </div>
                <button
                  type="button"
                  onClick={handlePreview}
                  className="text-sm font-semibold text-[#0B5D45] underline min-h-[44px] px-1"
                >
                  Calculate preview
                </button>
                {preview && (
                  <div className="text-sm space-y-1 bg-white rounded-lg border border-[#E7E5E0] p-3">
                    {!preview.eligible ? (
                      <p className="text-[#6B6B67]">
                        Not eligible for these dates
                        {preview.ineligibilityReason ? ` (${preview.ineligibilityReason})` : ""}
                      </p>
                    ) : (
                      <>
                        <p>
                          Original:{" "}
                          <span className="tabular-nums">
                            {formatNaira(preview.originalAccommodationSubtotal)}
                          </span>
                        </p>
                        <p>
                          Discount:{" "}
                          <span className="tabular-nums text-[#0B5D45]">
                            −{formatNaira(preview.discountAmount)}
                          </span>
                        </p>
                        <p className="font-semibold">
                          Guest pays:{" "}
                          <span className="tabular-nums">
                            {formatNaira(preview.discountedAccommodationSubtotal)}
                          </span>
                        </p>
                        {typeof (preview as any).hostNetAmount === "number" && (
                          <p className="text-[#0B5D45] font-medium">
                            Est. host net:{" "}
                            <span className="tabular-nums">
                              {formatNaira((preview as any).hostNetAmount)}
                            </span>
                            {typeof (preview as any).hostCommissionAmount === "number"
                              ? ` (after ${formatNaira((preview as any).hostCommissionAmount)} commission)`
                              : ""}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-lg bg-[#0B5D45] text-white text-sm font-semibold min-h-[44px] disabled:opacity-60"
                >
                  {isSaving ? "Saving…" : editingId ? "Save changes" : "Create"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false)
                    setEditingId(null)
                  }}
                  className="px-4 py-2 rounded-lg border border-[#E7E5E0] text-sm font-semibold min-h-[44px]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
