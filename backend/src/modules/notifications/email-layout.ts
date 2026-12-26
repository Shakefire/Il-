import { env } from "../../config/env"

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return ""
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function safeUrl(url?: string): string {
  if (!url) return ""
  const trimmed = url.trim()
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("tel:")
  ) {
    return trimmed
  }
  return ""
}

export function formatCurrency(
  amount: number | undefined | null,
  currency: string = "NGN"
): string {
  const num = Number(amount ?? 0)
  const val = Number.isFinite(num) ? num : 0
  const cur = (currency || "NGN").toUpperCase().trim()
  if (cur === "NGN" || cur === "₦") {
    return `₦${val.toLocaleString("en-NG")}`
  }
  if (cur === "USD" || cur === "$") {
    return `$${val.toLocaleString("en-US")}`
  }
  if (cur === "EUR" || cur === "€") {
    return `€${val.toLocaleString("en-IE")}`
  }
  if (cur === "GBP" || cur === "£") {
    return `£${val.toLocaleString("en-GB")}`
  }
  return `${cur} ${val.toLocaleString("en-US")}`
}

export function formatDisplayDate(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return ""
  try {
    if (dateStr instanceof Date) {
      if (Number.isNaN(dateStr.getTime())) return ""
      return dateStr.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Africa/Lagos",
      })
    }
    const raw = String(dateStr).trim()
    if (!raw) return ""
    const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (dateOnly) {
      const year = parseInt(dateOnly[1], 10)
      const month = parseInt(dateOnly[2], 10) - 1
      const day = parseInt(dateOnly[3], 10)
      const d = new Date(Date.UTC(year, month, day))
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString("en-GB", {
          timeZone: "UTC",
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      }
    }
    const parsed = new Date(raw)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString("en-GB", {
        timeZone: "Africa/Lagos",
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    }
    return raw
  } catch {
    return String(dateStr)
  }
}

/** Format an ISO deadline or timestamp into human-readable Lagos time (WAT). */
export function formatDisplayDateTime(
  value: string | Date | null | undefined
): string {
  if (!value) return ""
  try {
    const parsed = value instanceof Date ? value : new Date(String(value).trim())
    if (Number.isNaN(parsed.getTime())) {
      return String(value).trim()
    }
    const datePart = parsed.toLocaleDateString("en-GB", {
      timeZone: "Africa/Lagos",
      day: "numeric",
      month: "short",
      year: "numeric",
    })
    const timePart = parsed.toLocaleTimeString("en-US", {
      timeZone: "Africa/Lagos",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    return `${datePart} at ${timePart} WAT`
  } catch {
    return String(value)
  }
}

export function calculateStayNights(
  inStr: string,
  outStr: string,
  explicitNights?: number
): number {
  if (explicitNights && explicitNights > 0) return explicitNights
  try {
    const inDate = new Date(inStr + (inStr.includes("T") ? "" : "T00:00:00Z"))
    const outDate = new Date(outStr + (outStr.includes("T") ? "" : "T00:00:00Z"))
    const diff = Math.round(
      (outDate.getTime() - inDate.getTime()) / (1000 * 60 * 60 * 24)
    )
    return Number.isNaN(diff) || diff < 1 ? 1 : diff
  } catch {
    return 1
  }
}

export type EmailSummaryRow = {
  label: string
  value: string | null | undefined
  emphasize?: boolean
  tone?: "default" | "emerald" | "critical"
}

export type EmailNotice = {
  title?: string
  body: string
  tone?: "neutral" | "warning" | "critical" | "success"
}

export type EmailLayoutOptions = {
  title: string
  preheader?: string
  greeting?: string
  intro?: string
  statusBadge?: {
    label: string
    tone?: "success" | "warning" | "critical" | "neutral"
  }
  summaryTitle?: string
  summaryRows?: EmailSummaryRow[]
  extraHtml?: string
  notice?: EmailNotice
  cta?: {
    label: string
    url: string
  }
  supportingNote?: string
}

const BADGE_STYLES: Record<
  "success" | "warning" | "critical" | "neutral",
  { bg: string; fg: string; border: string }
> = {
  success: { bg: "#EDF5F2", fg: "#0B5D45", border: "#CFE3DC" },
  warning: { bg: "#FEF7ED", fg: "#9A5B13", border: "#F8DEC0" },
  critical: { bg: "#FDF2F2", fg: "#B91C1C", border: "#F5C6C6" },
  neutral: { bg: "#F4F3EF", fg: "#3F3F3B", border: "#E5E3DC" },
}

const NOTICE_STYLES: Record<
  "neutral" | "warning" | "critical" | "success",
  { bg: string; border: string; fg: string }
> = {
  neutral: { bg: "#FAFAF8", border: "#E7E5E0", fg: "#3F3F3B" },
  warning: { bg: "#FFFBEB", border: "#FDE68A", fg: "#92400E" },
  critical: { bg: "#FEF2F2", border: "#FECACA", fg: "#991B1B" },
  success: { bg: "#EDF5F2", border: "#CFE3DC", fg: "#0B5D45" },
}

export function renderSummaryTable(
  rows: EmailSummaryRow[],
  heading?: string
): string {
  const validRows = rows.filter(
    (r) => r.value !== null && r.value !== undefined && String(r.value).trim() !== ""
  )
  if (validRows.length === 0) return ""

  const rowsHtml = validRows
    .map((r, idx) => {
      const borderTop = idx === 0 ? "" : "border-top: 1px solid #EFECE6;"
      const valueColor =
        r.tone === "emerald"
          ? "#0B5D45"
          : r.tone === "critical"
            ? "#B91C1C"
            : "#171717"
      const weight = r.emphasize ? "700" : "500"
      const fontSize = r.emphasize ? "15px" : "14px"
      return `
        <tr>
          <td style="padding: 10px 0; ${borderTop} color: #6B6B67; font-size: 13.5px; vertical-align: top; width: 42%;">${escapeHtml(r.label)}</td>
          <td style="padding: 10px 0; ${borderTop} color: ${valueColor}; font-size: ${fontSize}; font-weight: ${weight}; text-align: right; vertical-align: top; word-break: break-word;">${escapeHtml(r.value)}</td>
        </tr>`
    })
    .join("")

  return `
    <div style="background-color: #FAFAF8; border: 1px solid #E7E5E0; border-radius: 12px; padding: 16px 20px; margin: 20px 0;">
      ${
        heading
          ? `<p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 700; letter-spacing: 0.6px; text-transform: uppercase; color: #0B5D45;">${escapeHtml(heading)}</p>`
          : ""
      }
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; border-collapse: collapse;">
        ${rowsHtml}
      </table>
    </div>`
}

/**
 * Unified, responsive, mobile-first Ilé transactional email layout.
 * Renders cleanly in Gmail, Outlook, Apple Mail, and mobile clients.
 */
export function renderIleEmail(options: EmailLayoutOptions): string {
  const logoUrl = `${env.FRONTEND_URL.replace(/\/$/, "")}/brand/ile-logo.png`
  const badgeHtml = options.statusBadge
    ? (() => {
        const s = BADGE_STYLES[options.statusBadge.tone || "neutral"]
        return `<div style="margin: 0 0 14px 0;"><span style="display: inline-block; background-color: ${s.bg}; color: ${s.fg}; border: 1px solid ${s.border}; border-radius: 999px; padding: 4px 12px; font-size: 12px; font-weight: 600;">${escapeHtml(options.statusBadge.label)}</span></div>`
      })()
    : ""

  const summaryHtml = options.summaryRows
    ? renderSummaryTable(options.summaryRows, options.summaryTitle)
    : ""

  const noticeHtml = options.notice
    ? (() => {
        const s = NOTICE_STYLES[options.notice.tone || "neutral"]
        return `
          <div style="background-color: ${s.bg}; border: 1px solid ${s.border}; border-radius: 10px; padding: 14px 16px; margin: 18px 0; color: ${s.fg}; font-size: 14px; line-height: 1.55;">
            ${options.notice.title ? `<p style="margin: 0 0 4px 0; font-weight: 700;">${escapeHtml(options.notice.title)}</p>` : ""}
            <p style="margin: 0;">${escapeHtml(options.notice.body)}</p>
          </div>`
      })()
    : ""

  const ctaUrl = options.cta ? safeUrl(options.cta.url) : ""
  const ctaHtml =
    options.cta && ctaUrl
      ? `
        <div style="margin: 24px 0 8px 0;">
          <a href="${ctaUrl}" style="display: inline-block; background-color: #0B5D45; color: #FFFFFF; font-size: 15px; font-weight: 600; padding: 13px 26px; border-radius: 8px; text-decoration: none; line-height: 1.2;">${escapeHtml(options.cta.label)}</a>
        </div>`
      : ""

  const preheaderText = options.preheader || options.intro || options.title

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeHtml(options.title)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8F7F4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #171717; -webkit-font-smoothing: antialiased;">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; mso-hide: all;">${escapeHtml(preheaderText)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #F8F7F4; width: 100%;">
    <tr>
      <td align="center" style="padding: 24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 580px; width: 100%; background-color: #FFFFFF; border: 1px solid #E7E5E0; border-radius: 14px; overflow: hidden;">
          <!-- Header -->
          <tr>
            <td style="padding: 22px 28px; border-bottom: 1px solid #EFECE6; background-color: #FFFFFF;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align: middle; padding-right: 10px;">
                    <img src="${logoUrl}" alt="Ilé" width="32" height="32" style="display: block; border-radius: 8px; border: 0; outline: none; text-decoration: none;" />
                  </td>
                  <td style="vertical-align: middle;">
                    <span style="font-family: Georgia, 'Times New Roman', serif; font-size: 22px; font-weight: 700; color: #0B5D45; letter-spacing: -0.3px;">Ilé</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Main Body -->
          <tr>
            <td style="padding: 28px 28px 24px 28px; font-size: 15px; line-height: 1.6; color: #171717;">
              ${badgeHtml}
              <h1 style="margin: 0 0 14px 0; font-size: 22px; line-height: 1.3; font-weight: 700; color: #171717; letter-spacing: -0.3px;">${escapeHtml(options.title)}</h1>
              ${options.greeting ? `<p style="margin: 0 0 12px 0; color: #171717;">${escapeHtml(options.greeting)}</p>` : ""}
              ${options.intro ? `<p style="margin: 0 0 16px 0; color: #3F3F3B;">${escapeHtml(options.intro)}</p>` : ""}
              ${summaryHtml}
              ${options.extraHtml || ""}
              ${noticeHtml}
              ${ctaHtml}
              ${options.supportingNote ? `<p style="margin: 18px 0 0 0; font-size: 13.5px; line-height: 1.55; color: #6B6B67;">${escapeHtml(options.supportingNote)}</p>` : ""}
            </td>
          </tr>
          <!-- Compact Footer -->
          <tr>
            <td style="padding: 18px 28px 22px 28px; background-color: #FAFAF8; border-top: 1px solid #EFECE6; font-size: 12.5px; line-height: 1.5; color: #6B6B67;">
              <p style="margin: 0 0 4px 0; font-weight: 600; color: #171717;">Ilé &middot; Your Home Away From Home.</p>
              <p style="margin: 0;">Need help? Email <a href="mailto:support@ilestays.ng" style="color: #0B5D45; text-decoration: underline;">support@ilestays.ng</a></p>
              <p style="margin: 8px 0 0 0; font-size: 11.5px; color: #8B8B86;">&copy; Ilé. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}
