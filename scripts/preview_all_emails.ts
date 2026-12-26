/**
 * Safe offline preview generator for all 32 Ilé transactional email templates
 * and their status variants. Writes HTML previews to `.data/email-previews/`
 * without sending any real emails.
 *
 * Usage: npx tsx scripts/preview_all_emails.ts
 */
import fs from "fs"
import path from "path"
import {
  welcomeEmail,
  passwordResetEmail,
  passwordResetSuccessEmail,
  emailOtpEmail,
  ownerEmailOtpEmail,
  hostWelcomeEmail,
  hostApplicationSubmittedEmail,
  hostApplicationApprovedEmail,
  hostApplicationRejectedEmail,
  hostApplicationInfoRequestedEmail,
  hostPropertySubmittedEmail,
  propertyReviewStatusEmail,
  listingPublishedEmail,
  listingSuspendedEmail,
  hostAccountSuspendedEmail,
  bookingInitiatedEmail,
  hostBookingRequestEmail,
  guestHostAcceptedEmail,
  guestHostDeclinedEmail,
  guestHostWindowExpiredEmail,
  guestPaymentWindowExpiredEmail,
  guestLatePaymentResolutionEmail,
  adminLatePaymentReconEmail,
  bookingConfirmationEmail,
  bookingAccessPassEmail,
  bookingPaymentFailedEmail,
  bookingCancelledEmail,
  bookingRefundEmail,
  hostBookingConfirmedEmail,
  hostUpcomingArrivalEmail,
  hostNewReviewEmail,
  hostPayoutDisbursedEmail,
  type EmailPayload,
} from "../backend/src/modules/notifications/notifications.service"

const FIXTURE_EMAIL = "preview@example.test"

export function buildAllEmailPreviews(): Array<{ id: string; label: string; payload: EmailPayload }> {
  return [
    {
      id: "01-welcome",
      label: "Welcome (Guest)",
      payload: welcomeEmail({ name: "Amaka Okafor", email: FIXTURE_EMAIL }),
    },
    {
      id: "02-password-reset",
      label: "Password Reset",
      payload: passwordResetEmail({
        name: "Amaka Okafor",
        email: FIXTURE_EMAIL,
        resetUrl: "https://ilestays.ng/reset-password?token=fixture_token_only",
      }),
    },
    {
      id: "03-password-changed",
      label: "Password Changed",
      payload: passwordResetSuccessEmail({ name: "Amaka Okafor", email: FIXTURE_EMAIL }),
    },
    {
      id: "04-email-otp",
      label: "Email Verification OTP",
      payload: emailOtpEmail({
        name: "Amaka Okafor",
        email: FIXTURE_EMAIL,
        code: "482910",
        purpose: "email verification",
      }),
    },
    {
      id: "05-owner-otp",
      label: "Host Email OTP",
      payload: ownerEmailOtpEmail({ name: "Tunde Adeyemi", email: FIXTURE_EMAIL, code: "739104" }),
    },
    {
      id: "06-host-welcome",
      label: "Host Welcome",
      payload: hostWelcomeEmail({ name: "Tunde Adeyemi", email: FIXTURE_EMAIL }),
    },
    {
      id: "07-host-kyc-submitted",
      label: "Host Verification Submitted",
      payload: hostApplicationSubmittedEmail({ hostName: "Tunde Adeyemi", hostEmail: FIXTURE_EMAIL }),
    },
    {
      id: "08-host-kyc-approved",
      label: "Host Verification Approved",
      payload: hostApplicationApprovedEmail({ hostName: "Tunde Adeyemi", hostEmail: FIXTURE_EMAIL }),
    },
    {
      id: "09-host-kyc-rejected",
      label: "Host Verification Rejected",
      payload: hostApplicationRejectedEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        reason: "The uploaded ID image was blurry. Please upload a clearer photo.",
      }),
    },
    {
      id: "10-host-kyc-info",
      label: "Host Verification Info Requested",
      payload: hostApplicationInfoRequestedEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        instructions: "Please upload a recent utility bill matching your property address.",
      }),
    },
    {
      id: "11-host-property-submitted",
      label: "Property Submitted (Reserved)",
      payload: hostPropertySubmittedEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        propertyTitle: "Maitama Garden Two-Bedroom Residence",
        propertyId: "prop_fixture_1",
      }),
    },
    {
      id: "12-property-approved",
      label: "Property Approved",
      payload: propertyReviewStatusEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        propertyTitle: "Maitama Garden Two-Bedroom Residence",
        status: "APPROVED",
      }),
    },
    {
      id: "13-property-needs-changes",
      label: "Property Needs Changes",
      payload: propertyReviewStatusEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        propertyTitle: "Maitama Garden Two-Bedroom Residence",
        status: "REJECTED",
        reason: "Please add daytime photos of the living room and bedroom.",
      }),
    },
    {
      id: "14-listing-published",
      label: "Listing Published",
      payload: listingPublishedEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        propertyTitle: "Maitama Garden Two-Bedroom Residence",
        propertyId: "prop_fixture_1",
        propertySlug: "maitama-garden-two-bedroom",
        nightlyPrice: 145000,
        city: "Abuja",
        neighborhood: "Maitama",
      }),
    },
    {
      id: "15-listing-suspended",
      label: "Listing Paused",
      payload: listingSuspendedEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        propertyTitle: "Maitama Garden Two-Bedroom Residence",
        reason: "Updated ownership proof is needed.",
      }),
    },
    {
      id: "16-host-suspended",
      label: "Host Account Paused",
      payload: hostAccountSuspendedEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        reason: "Account verification needs re-review.",
      }),
    },
    {
      id: "17-booking-request-guest",
      label: "Booking Request Received (Guest)",
      payload: bookingInitiatedEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace — 3-Bedroom Serviced Apartment in Victoria Island",
        referenceCode: "ILE-2026-8421",
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
        totalAmount: 725000,
        guestCount: 4,
      }),
    },
    {
      id: "18-booking-request-host",
      label: "New Booking Request (Host)",
      payload: hostBookingRequestEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace — 3-Bedroom Serviced Apartment in Victoria Island",
        referenceCode: "ILE-2026-8421",
        guestName: "Amaka Okafor",
        guestCount: 4,
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
        hostResponseDeadlineAt: "2026-12-27T14:30:00.000Z",
        totalAmount: 725000,
      }),
    },
    {
      id: "19-booking-accepted-guest",
      label: "Booking Accepted (Guest)",
      payload: guestHostAcceptedEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
        totalAmount: 725000,
        paymentDeadlineAt: "2026-12-27T14:40:00.000Z",
      }),
    },
    {
      id: "20-booking-declined-guest",
      label: "Booking Declined (Guest)",
      payload: guestHostDeclinedEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
        reason: "The apartment is scheduled for maintenance on those dates.",
      }),
    },
    {
      id: "21-booking-host-expired",
      label: "Host Did Not Respond (Guest)",
      payload: guestHostWindowExpiredEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
      }),
    },
    {
      id: "22-booking-payment-expired",
      label: "Payment Time Expired (Guest)",
      payload: guestPaymentWindowExpiredEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
      }),
    },
    {
      id: "23-booking-confirmed-guest",
      label: "Booking Confirmed (Guest)",
      payload: bookingConfirmationEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
        checkInTime: "3:00 PM",
        checkOutTime: "11:00 AM",
        neighborhood: "Victoria Island",
        city: "Lagos",
        guestCount: 4,
        totalAmount: 725000,
        serviceFee: 25000,
        discount: 20000,
        bookingStatus: "CONFIRMED",
        hostPhone: "+2348099999999",
        accessGateCode: "SECRET-9999",
      }),
    },
    {
      id: "24-booking-confirmed-pending-variant",
      label: "Booking Confirmation (Payment Waiting Variant)",
      payload: bookingConfirmationEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
        totalAmount: 725000,
        bookingStatus: "PAYMENT_PENDING",
      }),
    },
    {
      id: "25-booking-access-pass",
      label: "Arrival Details (Reserved)",
      payload: bookingAccessPassEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
        address: "14 Adeola Odeku Street",
        neighborhood: "Victoria Island",
        city: "Lagos",
      }),
    },
    {
      id: "26-payment-failed",
      label: "Payment Failed (Guest)",
      payload: bookingPaymentFailedEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        amount: 725000,
        reason: "Your bank declined the transaction.",
      }),
    },
    {
      id: "27-late-payment-guest",
      label: "Late Payment Review (Guest)",
      payload: guestLatePaymentResolutionEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        amount: 725000,
      }),
    },
    {
      id: "28-late-payment-admin",
      label: "Late Payment Recon (Admin)",
      payload: adminLatePaymentReconEmail({
        adminEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        bookingId: "bkg_fixture_1",
        guestEmail: FIXTURE_EMAIL,
        amount: 725000,
      }),
    },
    {
      id: "29-booking-cancelled",
      label: "Booking Cancelled (Guest)",
      payload: bookingCancelledEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
        cancellationReason: "Cancelled by guest before payment.",
      }),
    },
    {
      id: "30-refund-completed",
      label: "Refund Completed (Guest)",
      payload: bookingRefundEmail({
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        refundAmount: 700000,
        status: "PROCESSED",
      }),
    },
    {
      id: "31-host-booking-confirmed",
      label: "Booking Confirmed (Host)",
      payload: hostBookingConfirmedEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        checkIn: "2026-12-28",
        checkOut: "2027-01-02",
        numberOfNights: 5,
        guestCount: 4,
        grossAmount: 725000,
        commissionAmount: 72500,
        netPayout: 652500,
      }),
    },
    {
      id: "32-host-upcoming-arrival",
      label: "Upcoming Guest Arrival (Host)",
      payload: hostUpcomingArrivalEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        referenceCode: "ILE-2026-8421",
        guestName: "Amaka Okafor",
        guestEmail: FIXTURE_EMAIL,
        checkIn: "2026-12-28",
        checkInTime: "3:00 PM",
        checkOut: "2027-01-02",
        guestCount: 4,
      }),
    },
    {
      id: "33-host-new-review",
      label: "New Guest Review (Host)",
      payload: hostNewReviewEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        propertyTitle: "The Palms Terrace",
        guestName: "Amaka Okafor",
        rating: 5,
        reviewTitle: "Felt right at home",
        reviewBody: "Spotless apartment, smooth check-in, and peaceful neighbourhood.",
      }),
    },
    {
      id: "34-host-payout-sent",
      label: "Payout Sent (Host)",
      payload: hostPayoutDisbursedEmail({
        hostName: "Tunde Adeyemi",
        hostEmail: FIXTURE_EMAIL,
        amount: 652500,
        bankName: "Guaranty Trust Bank",
        accountNumberMasked: "****4821",
        transferRef: "TRF-2026-0912",
      }),
    },
  ]
}

if (require.main === module) {
  const outDir = path.join(process.cwd(), ".data", "email-previews")
  fs.mkdirSync(outDir, { recursive: true })
  const previews = buildAllEmailPreviews()

  const links: string[] = []
  for (const item of previews) {
    const file = `${item.id}.html`
    fs.writeFileSync(path.join(outDir, file), item.payload.html, "utf8")
    links.push(
      `<li><a href="${file}" target="_blank"><strong>${item.label}</strong></a> — <code>${item.payload.subject}</code></li>`
    )
  }

  const indexHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><title>Ilé Email Previews</title></head><body style="font-family:sans-serif;max-width:800px;margin:32px auto;line-height:1.7;"><h1>Ilé Transactional Email Previews (${previews.length})</h1><ol>${links.join("")}</ol></body></html>`
  fs.writeFileSync(path.join(outDir, "index.html"), indexHtml, "utf8")
  console.log(`Generated ${previews.length} email previews in ${outDir}`)
}
