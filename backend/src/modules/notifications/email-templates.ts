import { env } from "../../config/env"
import {
  calculateStayNights,
  escapeHtml,
  formatCurrency,
  formatDisplayDate,
  formatDisplayDateTime,
  renderIleEmail,
  renderSummaryTable,
  safeUrl,
  type EmailSummaryRow,
} from "./email-layout"
import type { EmailPayload } from "./notifications.service"

const baseUrl = () => env.FRONTEND_URL.replace(/\/$/, "")

const safeNameOr = (name: string | undefined | null, fallback = "there") => {
  const cleaned = (name || "").trim()
  return cleaned.length > 0 ? cleaned : fallback
}

// ─── 1. Guest Welcome Email ───

export function welcomeEmail(data: { name: string; email: string }): EmailPayload {
  const name = safeNameOr(data.name)
  const searchUrl = `${baseUrl()}/search`

  return {
    to: data.email,
    subject: "Welcome to Ilé",
    html: renderIleEmail({
      title: "Welcome to Ilé",
      preheader: "Your account is ready. Find a place that feels like home.",
      greeting: `Hello ${name},`,
      intro:
        "Your Ilé account is ready. You can now browse carefully selected apartments in Abuja, Lagos, and beyond.",
      cta: { label: "Explore Stays", url: searchUrl },
      supportingNote:
        "Have an apartment to share? You can apply to host anytime from your account.",
    }),
    text: `Hello ${name},\n\nYour Ilé account is ready. Browse stays at ${searchUrl}\n\nIlé · Your Home Away From Home.`,
  }
}

// ─── 2. Password Reset Email ───

export function passwordResetEmail(data: {
  name: string
  email: string
  resetUrl: string
}): EmailPayload {
  const name = safeNameOr(data.name)
  const resetUrl = safeUrl(data.resetUrl) || `${baseUrl()}/forgot-password`

  return {
    to: data.email,
    subject: "Reset your Ilé password",
    html: renderIleEmail({
      title: "Reset your password",
      preheader: "Use this link to choose a new password for your Ilé account.",
      greeting: `Hello ${name},`,
      intro:
        "We received a request to reset the password for your Ilé account. Use the button below to set a new password.",
      cta: { label: "Reset Password", url: resetUrl },
      notice: {
        tone: "neutral",
        body: "This link expires in 2 hours. If you didn't request a password reset, you can safely ignore this email.",
      },
    }),
    text: `Hello ${name},\n\nReset your Ilé password here (link expires in 2 hours): ${resetUrl}\n\nIf you didn't request this, you can safely ignore this email.`,
  }
}

// ─── 3. Booking Confirmation Email (with status variants) ───

export interface BookingConfirmationData {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  checkIn: string
  checkOut: string
  totalAmount: number

  bookingStatus?: "CONFIRMED" | "PENDING" | "PAYMENT_PENDING" | "CANCELLED" | "FAILED" | string
  accessToken?: string

  propertyImage?: string
  propertyType?: string
  spaceType?: string
  propertyTagline?: string
  propertyDescription?: string
  bedrooms?: number
  bathrooms?: number
  beds?: number
  maxGuests?: number
  guestCount?: number
  neighborhood?: string
  city?: string
  state?: string
  powerType?: string

  address?: string
  unitNumber?: string
  latitude?: number
  longitude?: number
  accessGateCode?: string
  accessInstructions?: string
  checkInTime?: string
  checkOutTime?: string

  nightlyPrice?: number
  numberOfNights?: number
  cleaningFee?: number
  serviceFee?: number
  taxes?: number
  discount?: number
  amountPaid?: number
  outstandingBalance?: number
  currency?: string

  paymentMethod?: string
  paymentReference?: string
  paymentStatus?: "SUCCESS" | "INITIALIZED" | "PENDING" | "FAILED" | string
  paidAt?: string | Date

  payerName?: string
  payerEmail?: string
  payerPhone?: string

  guestPhone?: string

  hostName?: string
  hostPhone?: string
  hostEmail?: string

  houseRules?: string
  cancellationPolicy?: string

  manageUrl?: string
}

export function bookingConfirmationEmail(
  data: BookingConfirmationData
): EmailPayload {
  const status = (data.bookingStatus || "CONFIRMED").toUpperCase().trim()
  const isPending = status === "PENDING" || status === "PAYMENT_PENDING"
  const isCancelled = status === "CANCELLED"
  const isFailed = status === "FAILED"
  const isConfirmed = !isPending && !isCancelled && !isFailed

  const name = safeNameOr(data.guestName)
  const propertyTitle = (data.propertyTitle || "your stay").trim()
  const nights = calculateStayNights(data.checkIn, data.checkOut, data.numberOfNights)
  const currency = data.currency || "NGN"

  const totalAmount = Number(data.totalAmount || 0)
  const cleaningFee = Number(data.cleaningFee || 0)
  const serviceFee = Number(data.serviceFee || 0)
  const taxes = Number(data.taxes || 0)
  const discount = Math.max(0, Number(data.discount || 0))
  const feesTotal = cleaningFee + serviceFee + taxes

  const accommodationSubtotal = Math.max(
    0,
    totalAmount - feesTotal + discount
  )
  const amountPaid =
    data.amountPaid !== undefined ? Number(data.amountPaid) : isConfirmed ? totalAmount : 0

  const location = [data.neighborhood, data.city].filter(Boolean).join(", ")
  const checkInDate = formatDisplayDate(data.checkIn)
  const checkOutDate = formatDisplayDate(data.checkOut)
  const checkInTime = data.checkInTime ? `at ${data.checkInTime}` : ""
  const checkOutTime = data.checkOutTime ? `by ${data.checkOutTime}` : ""

  const bookingUrl =
    safeUrl(data.manageUrl) ||
    (data.accessToken
      ? `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}&token=${encodeURIComponent(data.accessToken)}`
      : `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}`)

  const stayRows: EmailSummaryRow[] = [
    { label: "Property", value: propertyTitle, emphasize: true },
    { label: "Location", value: location || undefined },
    {
      label: "Check-in",
      value: [checkInDate, checkInTime].filter(Boolean).join(" "),
    },
    {
      label: "Check-out",
      value: [checkOutDate, checkOutTime].filter(Boolean).join(" "),
    },
    {
      label: "Stay length",
      value: `${nights} ${nights === 1 ? "night" : "nights"}`,
    },
    {
      label: "Guests",
      value: data.guestCount
        ? `${data.guestCount} ${data.guestCount === 1 ? "guest" : "guests"}`
        : undefined,
    },
    { label: "Booking reference", value: data.referenceCode },
  ]

  const paymentRows: EmailSummaryRow[] = [
    {
      label: `Accommodation (${nights} ${nights === 1 ? "night" : "nights"})`,
      value: formatCurrency(accommodationSubtotal, currency),
    },
    ...(feesTotal > 0
      ? [{ label: "Applicable fees", value: formatCurrency(feesTotal, currency) }]
      : []),
    ...(discount > 0
      ? [
          {
            label: "Discount",
            value: `−${formatCurrency(discount, currency)}`,
            tone: "emerald" as const,
          },
        ]
      : []),
    {
      label: isConfirmed ? "Total paid" : "Total",
      value: formatCurrency(isConfirmed ? amountPaid : totalAmount, currency),
      emphasize: true,
      tone: isConfirmed ? "emerald" : "default",
    },
  ]

  if (isPending) {
    const subject = `Your booking request was accepted — ${propertyTitle}`
    return {
      to: data.guestEmail,
      subject,
      html: renderIleEmail({
        title: "Your booking request was accepted",
        preheader: `Complete payment to confirm your stay at ${propertyTitle}.`,
        statusBadge: { label: "Payment needed", tone: "warning" },
        greeting: `Hello ${name},`,
        intro: `The host has accepted your request for ${propertyTitle}. Complete your payment to confirm your stay.`,
        summaryTitle: "Your stay",
        summaryRows: stayRows,
        extraHtml: renderSummaryTable(paymentRows, "Payment summary"),
        notice: {
          tone: "warning",
          body: "Host acceptance alone doesn't confirm your booking. Your dates are confirmed only after payment is completed.",
        },
        cta: { label: "Complete Payment", url: bookingUrl },
      }),
      text: `Hello ${name},\n\nThe host has accepted your request for ${propertyTitle} (${checkInDate} – ${checkOutDate}).\nAmount to pay: ${formatCurrency(totalAmount, currency)}\nRef: ${data.referenceCode}\n\nComplete payment here: ${bookingUrl}`,
    }
  }

  if (isCancelled) {
    const subject = `Your booking was cancelled — ${propertyTitle}`
    return {
      to: data.guestEmail,
      subject,
      html: renderIleEmail({
        title: "Your booking was cancelled",
        preheader: `Booking ${data.referenceCode} for ${propertyTitle} has been cancelled.`,
        statusBadge: { label: "Cancelled", tone: "critical" },
        greeting: `Hello ${name},`,
        intro: `Your booking for ${propertyTitle} (${data.referenceCode}) has been cancelled and the dates have been released.`,
        summaryTitle: "Cancelled stay",
        summaryRows: stayRows,
        cta: { label: "Find Another Stay", url: `${baseUrl()}/search` },
      }),
      text: `Hello ${name},\n\nYour booking for ${propertyTitle} (${data.referenceCode}) has been cancelled.\nExplore stays: ${baseUrl()}/search`,
    }
  }

  if (isFailed) {
    const subject = "Your payment wasn't completed"
    return {
      to: data.guestEmail,
      subject,
      html: renderIleEmail({
        title: "Your payment wasn't completed",
        preheader: `We couldn't confirm payment for ${propertyTitle}.`,
        statusBadge: { label: "Payment not completed", tone: "critical" },
        greeting: `Hello ${name},`,
        intro: `We couldn't confirm your payment for ${propertyTitle}. Your stay isn't confirmed yet.`,
        summaryTitle: "Booking details",
        summaryRows: stayRows,
        notice: {
          tone: "warning",
          body: "If your account was debited, don't pay again until the transaction has been checked.",
        },
        cta: { label: "View Payment Status", url: bookingUrl },
      }),
      text: `Hello ${name},\n\nWe couldn't confirm payment for ${propertyTitle} (${data.referenceCode}). If your account was debited, don't pay again until it has been checked.\nView status: ${bookingUrl}`,
    }
  }

  // Confirmed stay (never exposes host private phone, exact street address, or gate code)
  const subject = `Your stay is confirmed — ${propertyTitle}`
  return {
    to: data.guestEmail,
    subject,
    html: renderIleEmail({
      title: "Your stay is confirmed",
      preheader: `Payment confirmed for ${propertyTitle}. Check-in: ${checkInDate}.`,
      statusBadge: { label: "Confirmed", tone: "success" },
      greeting: `Hello ${name},`,
      intro: `Your payment was successful and your stay at ${propertyTitle} is confirmed. We look forward to hosting you.`,
      summaryTitle: "Your stay",
      summaryRows: stayRows,
      extraHtml: renderSummaryTable(paymentRows, "Payment summary"),
      notice: {
        tone: "neutral",
        title: "Getting ready for your stay",
        body: "Your full property address and arrival instructions are available anytime in your Ilé account under My Trips.",
      },
      cta: { label: "View My Booking", url: bookingUrl },
    }),
    text: `Hello ${name},\n\nYour payment was successful and your stay at ${propertyTitle} is confirmed.\n\nProperty: ${propertyTitle}${location ? `\nLocation: ${location}` : ""}\nCheck-in: ${checkInDate}${checkInTime ? ` ${checkInTime}` : ""}\nCheck-out: ${checkOutDate}${checkOutTime ? ` ${checkOutTime}` : ""}\nBooking reference: ${data.referenceCode}\nTotal paid: ${formatCurrency(amountPaid, currency)}\n\nView your booking and arrival details: ${bookingUrl}`,
  }
}

// ─── 4. Booking Access Pass & Arrival Details Email (reserved; currently unused) ───

export interface BookingAccessPassData {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  checkIn: string
  checkOut: string
  address: string

  unitNumber?: string
  city?: string
  state?: string
  neighborhood?: string
  postalCode?: string
  latitude?: number
  longitude?: number
  accessInstructions?: string
  accessGateCode?: string

  propertyImage?: string
  propertyType?: string
  spaceType?: string
  propertyTagline?: string
  propertyDescription?: string
  bedrooms?: number
  bathrooms?: number
  guestCount?: number
  numberOfNights?: number

  hostName?: string
  hostPhone?: string
  hostEmail?: string
  hostAvatar?: string
  hostRole?: string

  checkInTime?: string
  checkOutTime?: string
  timeZone?: string

  parkingDescription?: string
  powerDescription?: string
  securityDescription?: string
  waterDescription?: string
  houseRules?: string

  accessToken?: string
  manageUrl?: string
}

export function bookingAccessPassEmail(
  data: BookingAccessPassData
): EmailPayload {
  const name = safeNameOr(data.guestName)
  const propertyTitle = (data.propertyTitle || "your stay").trim()
  const checkInDate = formatDisplayDate(data.checkIn)
  const checkOutDate = formatDisplayDate(data.checkOut)
  const fullAddress = [
    data.address,
    data.unitNumber ? `Unit ${data.unitNumber}` : "",
    data.neighborhood,
    data.city,
    data.state,
  ]
    .filter(Boolean)
    .join(", ")

  const bookingUrl =
    safeUrl(data.manageUrl) ||
    (data.accessToken
      ? `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}&token=${encodeURIComponent(data.accessToken)}`
      : `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}`)

  const summaryRows: EmailSummaryRow[] = [
    { label: "Property", value: propertyTitle, emphasize: true },
    { label: "Address", value: fullAddress || undefined },
    {
      label: "Check-in",
      value: [checkInDate, data.checkInTime].filter(Boolean).join(" · "),
    },
    {
      label: "Check-out",
      value: [checkOutDate, data.checkOutTime].filter(Boolean).join(" · "),
    },
    { label: "Booking reference", value: data.referenceCode },
    { label: "Gate / access code", value: data.accessGateCode || undefined },
    { label: "Host", value: data.hostName || undefined },
    { label: "Host contact", value: data.hostPhone || data.hostEmail || undefined },
  ]

  const notes = [
    data.accessInstructions ? `Arrival instructions: ${data.accessInstructions}` : "",
    data.parkingDescription ? `Parking: ${data.parkingDescription}` : "",
    data.houseRules ? `House rules: ${data.houseRules}` : "",
  ].filter(Boolean)

  return {
    to: data.guestEmail,
    subject: `Arrival details for ${propertyTitle}`,
    html: renderIleEmail({
      title: "Your arrival details",
      preheader: `Check-in information for ${propertyTitle} (${data.referenceCode}).`,
      greeting: `Hello ${name},`,
      intro: `Here are your arrival details for ${propertyTitle}.`,
      summaryTitle: "Arrival summary",
      summaryRows,
      notice:
        notes.length > 0
          ? { title: "Good to know", body: notes.join(" "), tone: "neutral" }
          : undefined,
      cta: { label: "View My Booking", url: bookingUrl },
    }),
    text: `Hello ${name},\n\nArrival details for ${propertyTitle} (${data.referenceCode}):\nAddress: ${fullAddress}\nCheck-in: ${checkInDate}\nCheck-out: ${checkOutDate}\n\nView booking: ${bookingUrl}`,
  }
}

// ─── 5. Host Property Submitted (reserved; verified hosts publish directly) ───

export function hostPropertySubmittedEmail(data: {
  hostName: string
  hostEmail: string
  propertyTitle: string
  propertyId: string
}): EmailPayload {
  const name = safeNameOr(data.hostName)
  const dashboardUrl = `${baseUrl()}/host/dashboard`

  return {
    to: data.hostEmail,
    subject: `We received your listing — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "We received your listing",
      preheader: `${data.propertyTitle} is being reviewed by our team.`,
      greeting: `Hello ${name},`,
      intro: `We've received ${data.propertyTitle} and our team is reviewing the details. We'll let you know once the review is complete.`,
      cta: { label: "View Host Dashboard", url: dashboardUrl },
    }),
    text: `Hello ${name},\n\nWe've received ${data.propertyTitle} and our team is reviewing it. View your dashboard: ${dashboardUrl}`,
  }
}

// ─── 6. Property Review Status (Approved / Needs Changes) ───

export function propertyReviewStatusEmail(data: {
  hostName: string
  hostEmail: string
  propertyTitle: string
  status: "APPROVED" | "REJECTED"
  reason?: string
}): EmailPayload {
  const name = safeNameOr(data.hostName)
  const isApproved = data.status === "APPROVED"
  const dashboardUrl = `${baseUrl()}/host/dashboard`

  if (isApproved) {
    return {
      to: data.hostEmail,
      subject: `Your property is live — ${data.propertyTitle}`,
      html: renderIleEmail({
        title: "Your property is live",
        preheader: `${data.propertyTitle} is now visible to guests on Ilé.`,
        statusBadge: { label: "Live", tone: "success" },
        greeting: `Hello ${name},`,
        intro: `${data.propertyTitle} has been approved and is now visible to guests on Ilé.`,
        cta: { label: "Manage Listing", url: dashboardUrl },
      }),
      text: `Hello ${name},\n\n${data.propertyTitle} has been approved and is now live on Ilé. Manage it here: ${dashboardUrl}`,
    }
  }

  const reason = (data.reason || "").trim()
  return {
    to: data.hostEmail,
    subject: `Your property needs a few changes — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "Your property needs a few changes",
      preheader: `Update ${data.propertyTitle} before it can be published.`,
      statusBadge: { label: "Changes needed", tone: "warning" },
      greeting: `Hello ${name},`,
      intro: `${data.propertyTitle} isn't visible to guests yet. Please update the details below so it can be published.`,
      notice: {
        title: "What needs updating",
        body:
          reason ||
          "Please review your photos and property details in your host dashboard.",
        tone: "warning",
      },
      cta: { label: "Update Listing", url: dashboardUrl },
    }),
    text: `Hello ${name},\n\n${data.propertyTitle} needs a few changes before it can be published.${reason ? `\nReason: ${reason}` : ""}\nUpdate it here: ${dashboardUrl}`,
  }
}

// ─── 7. Property Owner Email OTP ───

export function ownerEmailOtpEmail(data: {
  name: string
  email: string
  code: string
}): EmailPayload {
  const name = safeNameOr(data.name)

  return {
    to: data.email,
    subject: `${data.code} is your Ilé verification code`,
    html: renderIleEmail({
      title: "Verify your email address",
      preheader: `Your Ilé verification code is ${data.code}.`,
      greeting: `Hello ${name},`,
      intro:
        "Enter this 6-digit code to verify your email address and continue setting up your host account.",
      extraHtml: `
        <div style="margin: 22px 0; text-align: center;">
          <span style="display: inline-block; background-color: #FAFAF8; border: 1.5px solid #0B5D45; border-radius: 10px; font-size: 30px; font-weight: 700; letter-spacing: 8px; color: #0B5D45; padding: 14px 28px; font-family: monospace;">${escapeHtml(data.code)}</span>
        </div>`,
      notice: {
        tone: "neutral",
        body: "This code expires in 15 minutes. Never share it with anyone — Ilé will never ask for your code.",
      },
    }),
    text: `Hello ${name},\n\nYour Ilé verification code is ${data.code}. It expires in 15 minutes. Never share this code with anyone.`,
  }
}

// ─── 8. Host Application Submitted ───

export function hostApplicationSubmittedEmail(data: {
  hostName: string
  hostEmail: string
}): EmailPayload {
  const name = safeNameOr(data.hostName)
  const dashboardUrl = `${baseUrl()}/host/dashboard`

  return {
    to: data.hostEmail,
    subject: "We're reviewing your host documents",
    html: renderIleEmail({
      title: "We're reviewing your documents",
      preheader: "Your host verification documents have been received.",
      statusBadge: { label: "Under review", tone: "neutral" },
      greeting: `Hello ${name},`,
      intro:
        "We've received your host verification documents and our team is reviewing them. We'll email you as soon as the review is complete.",
      cta: { label: "Check Status", url: dashboardUrl },
    }),
    text: `Hello ${name},\n\nWe've received your host verification documents and are reviewing them. Check your status here: ${dashboardUrl}`,
  }
}

// ─── 9. Host Application Approved ───

export function hostApplicationApprovedEmail(data: {
  hostName: string
  hostEmail: string
}): EmailPayload {
  const name = safeNameOr(data.hostName)
  const dashboardUrl = `${baseUrl()}/host/dashboard`

  return {
    to: data.hostEmail,
    subject: "You're verified to host on Ilé",
    html: renderIleEmail({
      title: "You're verified to host on Ilé",
      preheader: "Your host verification is complete. You can now publish your property.",
      statusBadge: { label: "Verified host", tone: "success" },
      greeting: `Hello ${name},`,
      intro:
        "Your host verification has been approved. You can now publish your properties, manage bookings, and track payouts from your host dashboard.",
      cta: { label: "Go to Host Dashboard", url: dashboardUrl },
    }),
    text: `Hello ${name},\n\nYour host verification is approved. You can now publish your properties on Ilé: ${dashboardUrl}`,
  }
}

// ─── 10. Host Application Rejected ───

export function hostApplicationRejectedEmail(data: {
  hostName: string
  hostEmail: string
  reason?: string
}): EmailPayload {
  const name = safeNameOr(data.hostName)
  const reason = (data.reason || "").trim()
  const onboardingUrl = `${baseUrl()}/host/onboarding`

  return {
    to: data.hostEmail,
    subject: "Update on your host verification",
    html: renderIleEmail({
      title: "Your verification needs an update",
      preheader: "We couldn't verify your host documents yet.",
      statusBadge: { label: "Action needed", tone: "critical" },
      greeting: `Hello ${name},`,
      intro:
        "We couldn't approve your host verification with the documents submitted. Please review the note below and upload updated documents.",
      notice: {
        title: "Reason",
        body:
          reason ||
          "Your ID or property documents could not be verified. Please upload clear, valid copies.",
        tone: "critical",
      },
      cta: { label: "Update Documents", url: onboardingUrl },
    }),
    text: `Hello ${name},\n\nWe couldn't approve your host verification yet.${reason ? `\nReason: ${reason}` : ""}\nUpdate your documents here: ${onboardingUrl}`,
  }
}

// ─── 11. Host Application Info Requested ───

export function hostApplicationInfoRequestedEmail(data: {
  hostName: string
  hostEmail: string
  instructions: string
}): EmailPayload {
  const name = safeNameOr(data.hostName)
  const onboardingUrl = `${baseUrl()}/host/onboarding`

  return {
    to: data.hostEmail,
    subject: "More details needed for your host verification",
    html: renderIleEmail({
      title: "More details needed",
      preheader: "Please upload the requested details to finish verification.",
      statusBadge: { label: "Action needed", tone: "warning" },
      greeting: `Hello ${name},`,
      intro:
        "We need a bit more information before we can complete your host verification.",
      notice: {
        title: "What we need",
        body: data.instructions || "Please review your verification checklist in your host account.",
        tone: "warning",
      },
      cta: { label: "Update Documents", url: onboardingUrl },
    }),
    text: `Hello ${name},\n\nWe need more details for your host verification:\n${data.instructions}\n\nUpdate your documents: ${onboardingUrl}`,
  }
}

// ─── 12. Host Welcome Email ───

export function hostWelcomeEmail(data: { name: string; email: string }): EmailPayload {
  const name = safeNameOr(data.name)
  const onboardingUrl = `${baseUrl()}/host/onboarding/authority`

  return {
    to: data.email,
    subject: "Welcome to hosting on Ilé",
    html: renderIleEmail({
      title: "Welcome to hosting on Ilé",
      preheader: "Complete your verification to start listing your property.",
      greeting: `Hello ${name},`,
      intro:
        "Thanks for joining Ilé as a host. Complete a few quick steps to get your property ready for guests:",
      extraHtml: `
        <div style="background-color: #FAFAF8; border: 1px solid #E7E5E0; border-radius: 12px; padding: 16px 20px; margin: 18px 0;">
          <ol style="margin: 0; padding-left: 18px; font-size: 14px; color: #3F3F3B; line-height: 1.75;">
            <li>Upload your ID and property documents for verification.</li>
            <li>Add your Nigerian bank account for payouts.</li>
            <li>Create and publish your listing once verified.</li>
          </ol>
        </div>`,
      cta: { label: "Continue Verification", url: onboardingUrl },
    }),
    text: `Hello ${name},\n\nWelcome to hosting on Ilé. Complete your verification to publish your property: ${onboardingUrl}`,
  }
}

// ─── 13. Generic Email OTP ───

export function emailOtpEmail(data: {
  name: string
  email: string
  code: string
  purpose?: string
}): EmailPayload {
  const name = safeNameOr(data.name)
  const purpose = (data.purpose || "verification").trim()

  return {
    to: data.email,
    subject: `${data.code} is your Ilé verification code`,
    html: renderIleEmail({
      title: "Verify your email address",
      preheader: `Your Ilé verification code is ${data.code}.`,
      greeting: `Hello ${name},`,
      intro: `Enter this 6-digit code to complete your ${purpose}:`,
      extraHtml: `
        <div style="margin: 22px 0; text-align: center;">
          <span style="display: inline-block; background-color: #FAFAF8; border: 1.5px solid #0B5D45; border-radius: 10px; font-size: 30px; font-weight: 700; letter-spacing: 8px; color: #0B5D45; padding: 14px 28px; font-family: monospace;">${escapeHtml(data.code)}</span>
        </div>`,
      notice: {
        tone: "neutral",
        body: "This code expires in 15 minutes. Never share it with anyone — Ilé will never ask for your code.",
      },
    }),
    text: `Hello ${name},\n\nYour Ilé verification code is ${data.code}. It expires in 15 minutes. Never share this code with anyone.`,
  }
}

// ─── 14. Password Changed Security Alert ───

export function passwordResetSuccessEmail(data: {
  name: string
  email: string
}): EmailPayload {
  const name = safeNameOr(data.name)
  const loginUrl = `${baseUrl()}/login`

  return {
    to: data.email,
    subject: "Your Ilé password was changed",
    html: renderIleEmail({
      title: "Your password was changed",
      preheader: "The password for your Ilé account was recently updated.",
      statusBadge: { label: "Security alert", tone: "neutral" },
      greeting: `Hello ${name},`,
      intro: `The password for your Ilé account (${data.email}) was just changed.`,
      notice: {
        tone: "warning",
        body: "If you made this change, no further action is needed. If you didn't change your password, contact support@ilestays.ng right away.",
      },
      cta: { label: "Sign In", url: loginUrl },
    }),
    text: `Hello ${name},\n\nYour Ilé password for ${data.email} was changed. If you didn't make this change, contact support@ilestays.ng right away.`,
  }
}

// ─── 15. Listing Published ───

export function listingPublishedEmail(data: {
  hostName: string
  hostEmail: string
  propertyTitle: string
  propertyId: string
  propertySlug?: string
  nightlyPrice: number
  city: string
  neighborhood: string
  currency?: string
}): EmailPayload {
  const name = safeNameOr(data.hostName)
  const formattedPrice = formatCurrency(data.nightlyPrice, data.currency || "NGN")
  const location = [data.neighborhood, data.city].filter(Boolean).join(", ")
  const publicUrl = data.propertySlug
    ? `${baseUrl()}/stay/${encodeURIComponent(data.propertySlug)}`
    : `${baseUrl()}/host/dashboard`

  return {
    to: data.hostEmail,
    subject: `Your property is live — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "Your property is live",
      preheader: `${data.propertyTitle} is now visible to guests on Ilé.`,
      statusBadge: { label: "Live", tone: "success" },
      greeting: `Hello ${name},`,
      intro: `${data.propertyTitle} is published and guests can now view and request to book it on Ilé.`,
      summaryTitle: "Listing details",
      summaryRows: [
        { label: "Property", value: data.propertyTitle, emphasize: true },
        { label: "Location", value: location || undefined },
        {
          label: "Nightly rate",
          value: `${formattedPrice} / night`,
          emphasize: true,
          tone: "emerald",
        },
      ],
      cta: { label: "View Listing", url: publicUrl },
      supportingNote:
        "You can update your calendar, pricing, and listing details anytime from your host dashboard.",
    }),
    text: `Hello ${name},\n\n${data.propertyTitle} is now live on Ilé (${location ? `${location}, ` : ""}${formattedPrice}/night).\nView listing: ${publicUrl}`,
  }
}

// ─── 16. Listing Suspended ───

export function listingSuspendedEmail(data: {
  hostName: string
  hostEmail: string
  propertyTitle: string
  reason?: string
}): EmailPayload {
  const name = safeNameOr(data.hostName)
  const reason = (data.reason || "").trim()
  const supportMailto = `mailto:support@ilestays.ng?subject=${encodeURIComponent(`Listing review: ${data.propertyTitle}`)}`

  return {
    to: data.hostEmail,
    subject: `Your property has been paused — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "Your property has been paused",
      preheader: `${data.propertyTitle} is currently hidden from guests.`,
      statusBadge: { label: "Paused", tone: "critical" },
      greeting: `Hello ${name},`,
      intro: `${data.propertyTitle} is currently not visible to guests and cannot receive new bookings.`,
      notice: {
        title: "Reason",
        body:
          reason ||
          "Our team needs to review this listing before it can return to search.",
        tone: "critical",
      },
      cta: { label: "Contact Support", url: supportMailto },
      supportingNote:
        "Existing confirmed bookings are unaffected. Reply or email support@ilestays.ng if you have questions or updates to share.",
    }),
    text: `Hello ${name},\n\n${data.propertyTitle} has been paused and is not visible to guests.${reason ? `\nReason: ${reason}` : ""}\nContact support@ilestays.ng for help.`,
  }
}

// ─── 17. Host Account Suspended ───

export function hostAccountSuspendedEmail(data: {
  hostName: string
  hostEmail: string
  reason?: string
}): EmailPayload {
  const name = safeNameOr(data.hostName)
  const reason = (data.reason || "").trim()
  const supportMailto = "mailto:support@ilestays.ng?subject=Host%20Account%20Review"

  return {
    to: data.hostEmail,
    subject: "Your Ilé host account has been paused",
    html: renderIleEmail({
      title: "Your host account has been paused",
      preheader: "Your host account and listings are currently paused.",
      statusBadge: { label: "Account paused", tone: "critical" },
      greeting: `Hello ${name},`,
      intro:
        "Your Ilé host account has been paused and your listings are currently hidden from guests.",
      notice: {
        title: "Reason",
        body:
          reason ||
          "Our team needs to review your account before hosting can resume.",
        tone: "critical",
      },
      cta: { label: "Contact Support", url: supportMailto },
      supportingNote:
        "If you have confirmed upcoming bookings or pending payouts, our team will follow up directly.",
    }),
    text: `Hello ${name},\n\nYour Ilé host account has been paused.${reason ? `\nReason: ${reason}` : ""}\nContact support@ilestays.ng for help.`,
  }
}

// ─── 18. Booking Request Received (Guest) ───

export function bookingInitiatedEmail(data: {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  checkIn: string
  checkOut: string
  totalAmount: number
  currency?: string
  paymentUrl?: string
  discountAmount?: number
  originalAccommodationSubtotal?: number
  guestCount?: number
}): EmailPayload {
  const name = safeNameOr(data.guestName)
  const currency = data.currency || "NGN"
  const formattedTotal = formatCurrency(data.totalAmount, currency)
  const discount = Math.max(0, Math.round(Number(data.discountAmount || 0)))
  const checkIn = formatDisplayDate(data.checkIn)
  const checkOut = formatDisplayDate(data.checkOut)
  const statusUrl = `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}`

  return {
    to: data.guestEmail,
    subject: `We received your booking request — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "We received your booking request",
      preheader: `Your request for ${data.propertyTitle} has been sent to the host.`,
      statusBadge: { label: "Waiting for host", tone: "warning" },
      greeting: `Hello ${name},`,
      intro: `Your request for ${data.propertyTitle} has been sent to the host.`,
      summaryTitle: "Your stay",
      summaryRows: [
        { label: "Property", value: data.propertyTitle, emphasize: true },
        { label: "Check-in", value: checkIn },
        { label: "Check-out", value: checkOut },
        {
          label: "Guests",
          value: data.guestCount
            ? `${data.guestCount} ${data.guestCount === 1 ? "guest" : "guests"}`
            : undefined,
        },
        ...(discount > 0
          ? [
              {
                label: "Discount",
                value: `−${formatCurrency(discount, currency)}`,
                tone: "emerald" as const,
              },
            ]
          : []),
        { label: "Total", value: formattedTotal, emphasize: true, tone: "emerald" },
        { label: "Booking reference", value: data.referenceCode },
      ],
      notice: {
        tone: "neutral",
        body: "The host has a short time to respond. You won't be charged unless your request is accepted and you complete payment.",
      },
      cta: { label: "View Booking", url: statusUrl },
    }),
    text: `Hello ${name},\n\nYour booking request for ${data.propertyTitle} (${checkIn} – ${checkOut}, ${formattedTotal}) has been sent to the host.\nRef: ${data.referenceCode}\n\nYou won't be charged unless your request is accepted and you complete payment.\nView booking: ${statusUrl}`,
  }
}

// ─── 19. New Booking Request (Host) ───

export function hostBookingRequestEmail(data: {
  hostName: string
  hostEmail: string
  propertyTitle: string
  referenceCode: string
  guestName: string
  guestCount: number
  checkIn: string
  checkOut: string
  hostResponseDeadlineAt: string
  totalAmount: number
  currency?: string
}): EmailPayload {
  const hostName = safeNameOr(data.hostName)
  const guestName = safeNameOr(data.guestName, "A guest")
  const checkIn = formatDisplayDate(data.checkIn)
  const checkOut = formatDisplayDate(data.checkOut)
  const deadline = formatDisplayDateTime(data.hostResponseDeadlineAt)
  const formattedTotal = formatCurrency(data.totalAmount, data.currency || "NGN")
  const hostUrl = `${baseUrl()}/host/dashboard?tab=bookings`

  return {
    to: data.hostEmail,
    subject: `New booking request for ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "New booking request",
      preheader: `${guestName} wants to stay at ${data.propertyTitle}.`,
      statusBadge: { label: "Response needed", tone: "warning" },
      greeting: `Hello ${hostName},`,
      intro: `${guestName} would like to stay at ${data.propertyTitle}.`,
      summaryTitle: "Request details",
      summaryRows: [
        { label: "Check-in", value: checkIn },
        { label: "Check-out", value: checkOut },
        {
          label: "Guests",
          value: `${data.guestCount} ${data.guestCount === 1 ? "guest" : "guests"}`,
        },
        { label: "Guest total", value: formattedTotal, emphasize: true },
        { label: "Respond before", value: deadline, emphasize: true, tone: "critical" },
      ],
      cta: { label: "Review Request", url: hostUrl },
    }),
    text: `Hello ${hostName},\n\n${guestName} would like to stay at ${data.propertyTitle}.\nCheck-in: ${checkIn}\nCheck-out: ${checkOut}\nGuests: ${data.guestCount}\nGuest total: ${formattedTotal}\nPlease respond before: ${deadline}\n\nReview request: ${hostUrl}`,
  }
}

// ─── 20. Booking Accepted (Guest) ───

export function guestHostAcceptedEmail(data: {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  checkIn: string
  checkOut: string
  totalAmount: number
  currency?: string
  paymentDeadlineAt: string
  accessToken?: string
}): EmailPayload {
  const name = safeNameOr(data.guestName)
  const checkIn = formatDisplayDate(data.checkIn)
  const checkOut = formatDisplayDate(data.checkOut)
  const deadline = formatDisplayDateTime(data.paymentDeadlineAt)
  const formattedTotal = formatCurrency(data.totalAmount, data.currency || "NGN")
  const payParams = new URLSearchParams({ ref: data.referenceCode })
  if (data.accessToken) payParams.set("token", data.accessToken)
  const payUrl = `${baseUrl()}/trips?${payParams.toString()}`

  return {
    to: data.guestEmail,
    subject: `Your booking request was accepted — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "Your booking request was accepted",
      preheader: `Complete payment before ${deadline} to confirm your stay.`,
      statusBadge: { label: "Action needed", tone: "success" },
      greeting: `Hello ${name},`,
      intro: `Good news — the host has accepted your request for ${data.propertyTitle}.`,
      summaryTitle: "Your stay",
      summaryRows: [
        { label: "Dates", value: `${checkIn} – ${checkOut}` },
        {
          label: "Amount to pay",
          value: formattedTotal,
          emphasize: true,
          tone: "emerald",
        },
        { label: "Pay before", value: deadline, emphasize: true },
        { label: "Booking reference", value: data.referenceCode },
      ],
      notice: {
        tone: "warning",
        body: "Your stay isn't confirmed until payment is complete. If the payment time ends, the dates will be released.",
      },
      cta: { label: "Complete Payment", url: payUrl },
    }),
    text: `Hello ${name},\n\nGood news! The host accepted your request for ${data.propertyTitle} (${checkIn} – ${checkOut}).\nAmount to pay: ${formattedTotal}\nComplete payment before ${deadline} to confirm your stay.\n\nComplete payment: ${payUrl}`,
  }
}

// ─── 21. Booking Declined (Guest) ───

export function guestHostDeclinedEmail(data: {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  checkIn: string
  checkOut: string
  reason?: string
}): EmailPayload {
  const name = safeNameOr(data.guestName)
  const checkIn = formatDisplayDate(data.checkIn)
  const checkOut = formatDisplayDate(data.checkOut)
  const reason = (data.reason || "").trim()
  const exploreUrl = `${baseUrl()}/search`

  return {
    to: data.guestEmail,
    subject: `Update on your booking request — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "Your booking request wasn't accepted",
      preheader: `The host couldn't accept your request for ${data.propertyTitle}.`,
      greeting: `Hello ${name},`,
      intro: `Unfortunately, the host couldn't accept your request for ${data.propertyTitle} (${checkIn} – ${checkOut}).`,
      notice: reason
        ? { title: "Message from the host", body: reason, tone: "neutral" }
        : undefined,
      supportingNote:
        "You haven't been charged. You can explore other available stays on Ilé.",
      cta: { label: "Find Another Stay", url: exploreUrl },
    }),
    text: `Hello ${name},\n\nUnfortunately, the host couldn't accept your request for ${data.propertyTitle} (${checkIn} – ${checkOut}).${reason ? `\nHost note: ${reason}` : ""}\nYou haven't been charged. Explore other stays: ${exploreUrl}`,
  }
}

// ─── 22. Host Did Not Respond / Request Expired (Guest) ───

export function guestHostWindowExpiredEmail(data: {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  checkIn: string
  checkOut: string
}): EmailPayload {
  const name = safeNameOr(data.guestName)
  const checkIn = formatDisplayDate(data.checkIn)
  const checkOut = formatDisplayDate(data.checkOut)
  const exploreUrl = `${baseUrl()}/search`

  return {
    to: data.guestEmail,
    subject: `Your booking request expired — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "Your booking request expired",
      preheader: `The host didn't respond in time for ${data.propertyTitle}.`,
      greeting: `Hello ${name},`,
      intro: `The host didn't respond in time, so your request for ${data.propertyTitle} (${checkIn} – ${checkOut}) has expired.`,
      supportingNote:
        "You haven't been charged. You can explore other available stays on Ilé.",
      cta: { label: "Find Another Stay", url: exploreUrl },
    }),
    text: `Hello ${name},\n\nThe host didn't respond in time, so your request for ${data.propertyTitle} (${checkIn} – ${checkOut}) expired. You haven't been charged.\nFind another stay: ${exploreUrl}`,
  }
}

// ─── 23. Payment Deadline Expired (Guest) ───

export function guestPaymentWindowExpiredEmail(data: {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  checkIn: string
  checkOut: string
}): EmailPayload {
  const name = safeNameOr(data.guestName)
  const checkIn = formatDisplayDate(data.checkIn)
  const checkOut = formatDisplayDate(data.checkOut)
  const bookingUrl = `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}`

  return {
    to: data.guestEmail,
    subject: "Your booking payment time has expired",
    html: renderIleEmail({
      title: "Your payment time has expired",
      preheader: `The payment time for ${data.propertyTitle} has ended.`,
      statusBadge: { label: "Expired", tone: "neutral" },
      greeting: `Hello ${name},`,
      intro: `The payment time for ${data.propertyTitle} (${checkIn} – ${checkOut}) has ended, and your booking hold has been released.`,
      notice: {
        tone: "warning",
        body: "If you were charged after the deadline, please contact Ilé support. Don't make another payment for this booking reference until it has been checked.",
      },
      cta: { label: "View Booking", url: bookingUrl },
    }),
    text: `Hello ${name},\n\nThe payment time for ${data.propertyTitle} (${data.referenceCode}) has ended and your hold has been released.\nIf you were charged after the deadline, contact support@ilestays.ng before paying again.\nView booking: ${bookingUrl}`,
  }
}

// ─── 24. Late Payment Resolution (Guest) ───

export function guestLatePaymentResolutionEmail(data: {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  amount: number
  currency?: string
}): EmailPayload {
  const name = safeNameOr(data.guestName)
  const formatted = formatCurrency(data.amount, data.currency || "NGN")
  const statusUrl = `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}`

  return {
    to: data.guestEmail,
    subject: `We're reviewing your payment — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "We're reviewing your payment",
      preheader: `Your payment of ${formatted} arrived after the booking deadline.`,
      statusBadge: { label: "Under review", tone: "warning" },
      greeting: `Hello ${name},`,
      intro: `We received your payment of ${formatted} for ${data.propertyTitle} (${data.referenceCode}) after the payment deadline had passed.`,
      notice: {
        tone: "warning",
        title: "Your stay is not confirmed",
        body: "Our team has been notified to review and arrange a refund. Please don't make another payment for this booking reference.",
      },
      cta: { label: "View Booking", url: statusUrl },
    }),
    text: `Hello ${name},\n\nWe received your payment of ${formatted} for ${data.propertyTitle} (${data.referenceCode}) after the deadline. Your stay is not confirmed. Our team is reviewing it for a refund — please don't pay again.\nView booking: ${statusUrl}`,
  }
}

// ─── 25. Late Payment Reconciliation Alert (Admin) ───

export function adminLatePaymentReconEmail(data: {
  adminEmail: string
  propertyTitle: string
  referenceCode: string
  bookingId: string
  guestEmail: string
  amount: number
  currency?: string
}): EmailPayload {
  const formatted = formatCurrency(data.amount, data.currency || "NGN")
  const adminUrl = `${baseUrl()}/admin`

  return {
    to: data.adminEmail,
    subject: `[Ilé Admin] Late payment refund review — #${data.referenceCode}`,
    html: renderIleEmail({
      title: "Late payment requires refund review",
      preheader: `Payment of ${formatted} received after deadline for #${data.referenceCode}.`,
      statusBadge: { label: "Admin action needed", tone: "critical" },
      intro:
        "A payment succeeded after the booking left payment-pending status. Review and process the refund in Admin Finance.",
      summaryTitle: "Reconciliation details",
      summaryRows: [
        { label: "Reference", value: `#${data.referenceCode}`, emphasize: true },
        { label: "Booking ID", value: data.bookingId },
        { label: "Property", value: data.propertyTitle },
        { label: "Guest email", value: data.guestEmail },
        { label: "Amount", value: formatted, emphasize: true, tone: "critical" },
      ],
      notice: {
        tone: "neutral",
        body: "Stay was not confirmed and no host earnings were credited.",
      },
      cta: { label: "Open Admin Finance", url: adminUrl },
    }),
    text: `Late payment requires refund review for #${data.referenceCode} (${formatted}, guest ${data.guestEmail}, property ${data.propertyTitle}). Open Admin Finance: ${adminUrl}`,
  }
}

// ─── 26. Payment Failed (Guest) ───

export function bookingPaymentFailedEmail(data: {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  amount: number
  currency?: string
  reason?: string
  retryUrl?: string
}): EmailPayload {
  const name = safeNameOr(data.guestName)
  const formattedTotal = formatCurrency(data.amount, data.currency || "NGN")
  const reason = (data.reason || "").trim()
  const statusUrl =
    safeUrl(data.retryUrl) ||
    `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}`

  return {
    to: data.guestEmail,
    subject: "Your payment wasn't completed",
    html: renderIleEmail({
      title: "Your payment wasn't completed",
      preheader: `We couldn't confirm payment for ${data.propertyTitle}.`,
      statusBadge: { label: "Payment not completed", tone: "critical" },
      greeting: `Hello ${name},`,
      intro: `We couldn't confirm your payment of ${formattedTotal} for ${data.propertyTitle}.`,
      summaryTitle: "Payment details",
      summaryRows: [
        { label: "Property", value: data.propertyTitle, emphasize: true },
        { label: "Amount", value: formattedTotal },
        { label: "Booking reference", value: data.referenceCode },
        ...(reason ? [{ label: "Reason", value: reason }] : []),
      ],
      notice: {
        tone: "warning",
        body: "You can try again from your booking page if your payment window is still open. If your account was debited, don't pay again until the transaction has been checked.",
      },
      cta: { label: "View Payment Status", url: statusUrl },
    }),
    text: `Hello ${name},\n\nWe couldn't confirm your payment of ${formattedTotal} for ${data.propertyTitle} (${data.referenceCode}).${reason ? `\nReason: ${reason}` : ""}\nIf your account was debited, don't pay again until the transaction has been checked.\nView payment status: ${statusUrl}`,
  }
}

// ─── 27. Booking Cancelled (Guest) ───

export function bookingCancelledEmail(data: {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  checkIn: string
  checkOut: string
  cancellationReason?: string
  refundNote?: string
}): EmailPayload {
  const name = safeNameOr(data.guestName)
  const checkIn = formatDisplayDate(data.checkIn)
  const checkOut = formatDisplayDate(data.checkOut)
  const reason = (data.cancellationReason || "").trim()
  const refundNote = (data.refundNote || "").trim()
  const bookingUrl = `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}`

  return {
    to: data.guestEmail,
    subject: `Your booking was cancelled — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "Your booking was cancelled",
      preheader: `Booking ${data.referenceCode} for ${data.propertyTitle} has been cancelled.`,
      statusBadge: { label: "Cancelled", tone: "neutral" },
      greeting: `Hello ${name},`,
      intro: `Your booking for ${data.propertyTitle} (${checkIn} – ${checkOut}) has been cancelled.`,
      summaryTitle: "Cancellation summary",
      summaryRows: [
        { label: "Property", value: data.propertyTitle, emphasize: true },
        { label: "Dates", value: `${checkIn} – ${checkOut}` },
        { label: "Booking reference", value: data.referenceCode },
        ...(reason ? [{ label: "Reason", value: reason }] : []),
      ],
      notice: refundNote
        ? { title: "Refund information", body: refundNote, tone: "neutral" }
        : undefined,
      cta: { label: "View Booking", url: bookingUrl },
    }),
    text: `Hello ${name},\n\nYour booking for ${data.propertyTitle} (${checkIn} – ${checkOut}, Ref ${data.referenceCode}) has been cancelled.${reason ? `\nReason: ${reason}` : ""}${refundNote ? `\nRefund: ${refundNote}` : ""}\nView booking: ${bookingUrl}`,
  }
}

// ─── 28. Booking Refund Update (Guest) ───

export function bookingRefundEmail(data: {
  guestName: string
  guestEmail: string
  propertyTitle: string
  referenceCode: string
  refundAmount: number
  currency?: string
  status: string
}): EmailPayload {
  const name = safeNameOr(data.guestName)
  const formattedRefund = formatCurrency(data.refundAmount, data.currency || "NGN")
  const rawStatus = (data.status || "").toUpperCase().trim()
  const isFailed = rawStatus.includes("FAIL")
  const isCompleted = rawStatus === "PROCESSED" || rawStatus === "COMPLETED" || rawStatus === "SUCCESS"
  const isProcessing =
    !isFailed &&
    !isCompleted &&
    (rawStatus.includes("PROCESSING") ||
      rawStatus.includes("PENDING") ||
      rawStatus.includes("REQUEST"))

  const statusLabel = isFailed
    ? "Needs attention"
    : isProcessing
      ? "Processing"
      : "Completed"
  const badgeTone = isFailed ? "critical" : isProcessing ? "warning" : "success"
  const subject = isFailed
    ? `Update on your refund — ${data.propertyTitle}`
    : isProcessing
      ? `Your refund is being processed — ${data.propertyTitle}`
      : `Your refund has been processed — ${formattedRefund}`
  const title = isFailed
    ? "Your refund needs attention"
    : isProcessing
      ? "Your refund is being processed"
      : "Your refund has been processed"
  const intro = isFailed
    ? `We couldn't complete your refund of ${formattedRefund} for ${data.propertyTitle}. Our team is looking into it and will update you.`
    : isProcessing
      ? `Your refund of ${formattedRefund} for ${data.propertyTitle} is currently being processed.`
      : `Your refund of ${formattedRefund} for ${data.propertyTitle} has been processed to your original payment method.`
  const bookingUrl = `${baseUrl()}/trips?ref=${encodeURIComponent(data.referenceCode)}`

  return {
    to: data.guestEmail,
    subject,
    html: renderIleEmail({
      title,
      preheader: `${title} (${formattedRefund} · ${data.referenceCode}).`,
      statusBadge: { label: statusLabel, tone: badgeTone },
      greeting: `Hello ${name},`,
      intro,
      summaryTitle: "Refund summary",
      summaryRows: [
        { label: "Property", value: data.propertyTitle, emphasize: true },
        { label: "Booking reference", value: data.referenceCode },
        {
          label: "Refund amount",
          value: formattedRefund,
          emphasize: true,
          tone: isFailed ? "critical" : "emerald",
        },
        { label: "Status", value: statusLabel },
      ],
      supportingNote: isFailed
        ? "If you have questions, email support@ilestays.ng with your booking reference."
        : "Your bank or card issuer determines when the funds appear in your account.",
      cta: { label: "View Booking", url: bookingUrl },
    }),
    text: `Hello ${name},\n\n${intro}\nBooking reference: ${data.referenceCode}\nRefund amount: ${formattedRefund}\nStatus: ${statusLabel}\n\nView booking: ${bookingUrl}`,
  }
}

// ─── 29. Host Booking Confirmed ───

export function hostBookingConfirmedEmail(data: {
  hostName: string
  hostEmail: string
  propertyTitle: string
  referenceCode: string
  guestName: string
  guestPhone?: string
  guestEmail: string
  checkIn: string
  checkOut: string
  numberOfNights: number
  guestCount: number
  grossAmount: number
  commissionAmount: number
  netPayout: number
  currency?: string
}): EmailPayload {
  const hostName = safeNameOr(data.hostName)
  const guestName = safeNameOr(data.guestName, "A guest")
  const cur = data.currency || "NGN"
  const checkIn = formatDisplayDate(data.checkIn)
  const checkOut = formatDisplayDate(data.checkOut)
  const formattedNet = formatCurrency(data.netPayout, cur)
  const dashboardUrl = `${baseUrl()}/host/dashboard?tab=bookings`

  return {
    to: data.hostEmail,
    subject: `You have a confirmed booking — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "You have a confirmed booking",
      preheader: `${guestName} has completed payment for ${data.propertyTitle}.`,
      statusBadge: { label: "Confirmed", tone: "success" },
      greeting: `Hello ${hostName},`,
      intro: `${guestName} has completed payment for ${data.propertyTitle}.`,
      summaryTitle: "Booking details",
      summaryRows: [
        { label: "Guest", value: guestName, emphasize: true },
        { label: "Check-in", value: checkIn },
        { label: "Check-out", value: checkOut },
        {
          label: "Guests",
          value: `${data.guestCount} ${data.guestCount === 1 ? "guest" : "guests"}`,
        },
        { label: "Booking reference", value: data.referenceCode },
        {
          label: "Your expected earnings",
          value: formattedNet,
          emphasize: true,
          tone: "emerald",
        },
      ],
      notice: {
        tone: "neutral",
        body: "Your earnings will become available according to Ilé's payout schedule.",
      },
      cta: { label: "View Booking", url: dashboardUrl },
    }),
    text: `Hello ${hostName},\n\n${guestName} has completed payment for ${data.propertyTitle}.\nCheck-in: ${checkIn}\nCheck-out: ${checkOut}\nGuests: ${data.guestCount}\nRef: ${data.referenceCode}\nExpected earnings: ${formattedNet} (available according to Ilé's payout schedule).\n\nView booking: ${dashboardUrl}`,
  }
}

// ─── 30. Host Upcoming Arrival Reminder ───

export function hostUpcomingArrivalEmail(data: {
  hostName: string
  hostEmail: string
  propertyTitle: string
  referenceCode: string
  guestName: string
  guestPhone?: string
  guestEmail: string
  checkIn: string
  checkInTime?: string
  checkOut: string
  guestCount: number
}): EmailPayload {
  const hostName = safeNameOr(data.hostName)
  const guestName = safeNameOr(data.guestName, "Your guest")
  const checkIn = formatDisplayDate(data.checkIn)
  const checkInTime = data.checkInTime || "2:00 PM"
  const dashboardUrl = `${baseUrl()}/host/dashboard?tab=bookings`

  return {
    to: data.hostEmail,
    subject: `${guestName} arrives tomorrow — ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "Your guest arrives tomorrow",
      preheader: `${guestName} is checking in to ${data.propertyTitle} tomorrow.`,
      greeting: `Hello ${hostName},`,
      intro: `${guestName} is arriving at ${data.propertyTitle} tomorrow. Please make sure the apartment is ready for check-in.`,
      summaryTitle: "Arrival details",
      summaryRows: [
        { label: "Guest", value: guestName, emphasize: true },
        { label: "Check-in", value: `${checkIn} (${checkInTime})` },
        {
          label: "Guests",
          value: `${data.guestCount} ${data.guestCount === 1 ? "guest" : "guests"}`,
        },
        { label: "Booking reference", value: data.referenceCode },
      ],
      cta: { label: "View Booking", url: dashboardUrl },
    }),
    text: `Hello ${hostName},\n\n${guestName} is arriving at ${data.propertyTitle} tomorrow (${checkIn}, ${checkInTime}). Please make sure the apartment is ready.\nView booking: ${dashboardUrl}`,
  }
}

// ─── 31. Host New Review ───

export function hostNewReviewEmail(data: {
  hostName: string
  hostEmail: string
  propertyTitle: string
  guestName: string
  rating: number
  reviewTitle?: string
  reviewBody?: string
}): EmailPayload {
  const hostName = safeNameOr(data.hostName)
  const guestName = safeNameOr(data.guestName, "A guest")
  const rating = Math.min(5, Math.max(1, Math.round(data.rating || 5)))
  const dashboardUrl = `${baseUrl()}/host/dashboard`

  return {
    to: data.hostEmail,
    subject: `New ${rating}-star review for ${data.propertyTitle}`,
    html: renderIleEmail({
      title: "You have a new guest review",
      preheader: `${guestName} left a ${rating}-star review for ${data.propertyTitle}.`,
      greeting: `Hello ${hostName},`,
      intro: `${guestName} left a ${rating}-star review for their stay at ${data.propertyTitle}.`,
      notice: data.reviewBody
        ? {
            title: data.reviewTitle || `${rating} out of 5`,
            body: data.reviewBody,
            tone: "neutral",
          }
        : undefined,
      cta: { label: "View Review", url: dashboardUrl },
    }),
    text: `Hello ${hostName},\n\n${guestName} left a ${rating}-star review for ${data.propertyTitle}.${data.reviewBody ? `\n"${data.reviewBody}"` : ""}\nView review: ${dashboardUrl}`,
  }
}

// ─── 32. Host Payout Sent ───

export function hostPayoutDisbursedEmail(data: {
  hostName: string
  hostEmail: string
  amount: number
  bankName?: string
  accountNumberMasked?: string
  transferRef?: string
  currency?: string
}): EmailPayload {
  const hostName = safeNameOr(data.hostName)
  const formattedAmount = formatCurrency(data.amount, data.currency || "NGN")
  const earningsUrl = `${baseUrl()}/host/dashboard?tab=earnings`

  return {
    to: data.hostEmail,
    subject: `Your payout has been sent — ${formattedAmount}`,
    html: renderIleEmail({
      title: "Your payout has been sent",
      preheader: `${formattedAmount} has been sent to your bank account.`,
      statusBadge: { label: "Sent", tone: "success" },
      greeting: `Hello ${hostName},`,
      intro: `Your payout of ${formattedAmount} has been sent to your bank account.`,
      summaryTitle: "Payout details",
      summaryRows: [
        {
          label: "Amount sent",
          value: formattedAmount,
          emphasize: true,
          tone: "emerald",
        },
        { label: "Bank", value: data.bankName || undefined },
        { label: "Account", value: data.accountNumberMasked || undefined },
        { label: "Reference", value: data.transferRef || undefined },
        { label: "Status", value: "Sent" },
      ],
      supportingNote:
        "Transfer timing depends on your bank. View your payout history anytime in your host dashboard.",
      cta: { label: "View Earnings", url: earningsUrl },
    }),
    text: `Hello ${hostName},\n\nYour payout of ${formattedAmount} has been sent to your bank account.${data.bankName ? `\nBank: ${data.bankName}` : ""}${data.accountNumberMasked ? `\nAccount: ${data.accountNumberMasked}` : ""}${data.transferRef ? `\nReference: ${data.transferRef}` : ""}\nView earnings: ${earningsUrl}`,
  }
}
