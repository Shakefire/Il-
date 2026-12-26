"use client";

import { useEffect, useState, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  Calendar,
  MapPin,
  Users,
  ShieldCheck,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  X,
  CreditCard,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { canConfirmGuestCheckIn } from "@/lib/phase7-guest-host-ui";
import {
  guestCancelCtaLabel,
  guestRefundStatusMessage,
} from "@/lib/phase9-cancel-ui";
import { guestReservationOutcome } from "@/lib/phase11-guest-outcome";
import { GuestMessages, guestStatusLabel } from "@/lib/guest-messages";
import { formatNaira } from "@/lib/utils";
import { StayFollowUp } from "@/components/StayFollowUp";

interface BookingItem {
  id: string;
  referenceCode: string;
  propertyId: string;
  checkInDate: string;
  checkOutDate: string;
  numberOfNights: number;
  guestCount: number;
  totalAmount: number;
  currency: string;
  status: string;
  createdAt: string;
  accessToken: string;
  hostResponseDeadlineAt?: string | null;
  paymentDeadlineAt?: string | null;
  cancellationReason?: string | null;
  hostResponse?: string | null;
  guestCheckInConfirmedAt?: string | null;
  guestCheckInConfirmed?: boolean;
  property?: {
    id: string;
    title: string;
    city: string;
    neighborhood: string;
    coverImage: string;
    slug: string;
  };
}

interface PrivateAccessDetails {
  bookingReference?: string;
  propertyName?: string;
  reference?: string;
  neighborhood?: string | null;
  city?: string | null;
  checkInInstructions?: string | null;
  arrivalNotes?: string | null;
  checkIn?: { date?: string; after?: string | null };
  checkOut?: { date?: string; before?: string | null };
}

function TripsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, isLoading } = useAuth();

  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [selectedBookingForAccess, setSelectedBookingForAccess] = useState<BookingItem | null>(null);
  const [accessDetails, setAccessDetails] = useState<PrivateAccessDetails | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<{
    type: "success" | "pending" | "error";
    title: string;
    message: string;
    ref?: string;
  } | null>(null);
  const [reverifying, setReverifying] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [tripActionError, setTripActionError] = useState<string | null>(null);
  const [refundGuidanceBooking, setRefundGuidanceBooking] = useState<BookingItem | null>(null);

  // Fast booking lookup states
  const [lookupRef, setLookupRef] = useState("");
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const handleLookupBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupRef.trim()) return;
    setLookupLoading(true);
    setLookupError(null);
    try {
      const emailQuery = lookupEmail.trim() ? `?email=${encodeURIComponent(lookupEmail.trim())}` : "";
      const res = await fetch(`/api/bookings/${encodeURIComponent(lookupRef.trim())}${emailQuery}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Booking not found");
      if (data.booking) {
        const found = data.booking;
        setBookings((prev) => [found, ...prev.filter((b) => b.id !== found.id)]);
        try {
          const stored = JSON.parse(localStorage.getItem("ile_guest_bookings") || "[]");
          const merged = [found, ...stored.filter((b: any) => b.id !== found.id)];
          localStorage.setItem("ile_guest_bookings", JSON.stringify(merged));
        } catch {}
        handleOpenAccessModal(found);
      }
    } catch (err: any) {
      setLookupError(err.message || "Failed to locate booking");
    } finally {
      setLookupLoading(false);
    }
  };

  const paymentRef = searchParams.get("ref") || searchParams.get("reference") || searchParams.get("trxref");

  // Load stored guest bookings from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem("ile_guest_bookings");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setBookings((prev) => {
            const map = new Map<string, BookingItem>();
            parsed.forEach((b: BookingItem) => map.set(b.id, b));
            prev.forEach((b: BookingItem) => map.set(b.id, b));
            return Array.from(map.values());
          });
          setLoadingBookings(false);
        }
      }
    } catch {}
  }, []);

  const loadBookings = useCallback(async () => {
    try {
      const res = await api.getUserBookings();
      const rows: BookingItem[] | null = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.bookings)
          ? res.bookings
          : null;
      if (rows) {
        setBookings((prev) => {
          const map = new Map<string, BookingItem>();
          prev.forEach((b: BookingItem) => map.set(b.id, b));
          rows.forEach((b: BookingItem) => map.set(b.id, b));
          return Array.from(map.values());
        });
        return rows;
      }
    } catch (err) {
      console.warn("Notice: user bookings sync:", err);
    } finally {
      setLoadingBookings(false);
    }
    return [];
  }, []);

  // Check for Paystack redirect parameters and auto-verify
  const verifyAndRefresh = useCallback(async (targetRef?: string) => {
    const ref = targetRef || paymentRef;
    if (!ref) return;

    setReverifying(true);
    try {
      const verifyRes = await api.verifyPayment(ref);

      if (verifyRes && verifyRes.verified) {
        const stayConfirmed =
          verifyRes.bookingConfirmed === true || verifyRes.booking?.status === "CONFIRMED";
        const isLateRecon =
          !stayConfirmed &&
          (!!verifyRes.reconciliationRequired ||
            !!verifyRes.resolutionPending ||
            verifyRes.bookingConfirmed === false);

        if (isLateRecon) {
          setPaymentNotice({
            type: "pending",
            title: "Payment received — stay not confirmed",
            message: `A payment for reference ${ref} arrived after this booking was no longer payable. Your stay was not confirmed. Ilé is reviewing a refund — do not pay again.`,
            ref,
          });
          if (verifyRes.booking) {
            const updated = verifyRes.booking;
            try {
              const stored = JSON.parse(localStorage.getItem("ile_guest_bookings") || "[]");
              const merged = [updated, ...stored.filter((b: any) => b.id !== updated.id)];
              localStorage.setItem("ile_guest_bookings", JSON.stringify(merged));
            } catch {}
            setBookings((prev) => [updated, ...prev.filter((b) => b.id !== updated.id)]);
          }
          await loadBookings();
        } else {
          setPaymentNotice({
            type: "success",
            title: "Payment confirmed",
            message: verifyRes.reconciliationRequired
              ? `Your stay is confirmed. An extra charge on reference ${ref} is queued for review and does not change this booking.`
              : `Your payment was verified (ref ${ref}). Your stay is confirmed and arrival details are unlocked.`,
            ref,
          });

          if (verifyRes.booking) {
            const confirmedB = verifyRes.booking;
            try {
              const stored = JSON.parse(localStorage.getItem("ile_guest_bookings") || "[]");
              const merged = [confirmedB, ...stored.filter((b: any) => b.id !== confirmedB.id)];
              localStorage.setItem("ile_guest_bookings", JSON.stringify(merged));
            } catch {}

            setBookings((prev) => [confirmedB, ...prev.filter((b) => b.id !== confirmedB.id)]);
            setLoadingBookings(false);

            const storedToken =
              confirmedB.accessToken ||
              (() => {
                try {
                  const stored = JSON.parse(localStorage.getItem("ile_guest_bookings") || "[]");
                  return stored.find((b: BookingItem) => b.id === confirmedB.id)?.accessToken;
                } catch {
                  return undefined;
                }
              })();
            if (storedToken) {
              try {
                const contact = await api.getBookingContact(confirmedB.id, storedToken);
                setAccessDetails(contact.contact || contact);
              } catch {
                setAccessDetails(null);
              }
            }
            setSelectedBookingForAccess({ ...confirmedB, accessToken: storedToken });
          }

          await loadBookings();
        }
      } else if (verifyRes && (verifyRes.pending || verifyRes.status === "pending")) {
        setPaymentNotice({
          type: "pending",
          title: "Confirming your payment",
          message: `We're verifying payment reference ${ref}. Do not pay again — refresh in a moment if the status hasn't updated.`,
          ref,
        });
      } else {
        setPaymentNotice({
          type: "error",
          title: "Payment not completed",
          message: verifyRes?.error || `We couldn't confirm payment ${ref}. If your bank shows a debit, it usually reverses automatically, or write support@ilestays.ng.`,
          ref,
        });
        try {
          const stored = JSON.parse(localStorage.getItem("ile_guest_bookings") || "[]");
          const filtered = stored.filter((b: any) => !b.id?.includes(ref) && b.referenceCode !== ref);
          localStorage.setItem("ile_guest_bookings", JSON.stringify(filtered));
        } catch {}
      }
    } catch (err: any) {
      console.warn("Payment auto-verification notice:", err);
      setPaymentNotice({
        type: "error",
        title: "Payment not completed",
        message: err.message || "We couldn't confirm this payment. If your bank shows a debit, it usually reverses automatically, or write support@ilestays.ng.",
        ref,
      });
    } finally {
      setReverifying(false);
    }
  }, [paymentRef, loadBookings]);

  useEffect(() => {
    const paymentStatus = searchParams.get("payment");

    if (
      paymentRef &&
      (paymentStatus === "success" || paymentStatus === "mock" || searchParams.has("trxref"))
    ) {
      verifyAndRefresh(paymentRef);
    }
  }, [searchParams, paymentRef, verifyAndRefresh]);

  useEffect(() => {
    if (isAuthenticated) {
      loadBookings();
    } else {
      setLoadingBookings(false);
    }
  }, [isAuthenticated, loadBookings]);

  // Status recovery: refresh on tab focus (bounded — no websockets)
  useEffect(() => {
    const handleFocus = () => {
      if (isAuthenticated) void loadBookings();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && isAuthenticated) void loadBookings();
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isAuthenticated, loadBookings]);

  // Bounded poll while any unpaid active holds exist
  useEffect(() => {
    const hasActiveUnpaid = bookings.some(
      (b) => b.status === "PENDING_HOST" || b.status === "PAYMENT_PENDING"
    );
    if (!hasActiveUnpaid) return;
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      if (n > 45) {
        window.clearInterval(id);
        return;
      }
      void loadBookings();
    }, 8000);
    return () => window.clearInterval(id);
  }, [bookings, loadBookings]);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const waiting = bookings.some(
      (b) =>
        (b.status === "PENDING_HOST" && b.hostResponseDeadlineAt) ||
        (b.status === "PAYMENT_PENDING" && b.paymentDeadlineAt)
    );
    if (!waiting) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [bookings]);

  const formatWindow = (iso?: string | null) => {
    if (!iso) return null;
    const ms = new Date(iso).getTime() - nowMs;
    if (Number.isNaN(ms)) return null;
    if (ms <= 0) return "Refreshing…";
    const total = Math.floor(ms / 1000);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  const canConfirmCheckIn = (b: BookingItem) => canConfirmGuestCheckIn(b);

  const handleConfirmCheckIn = async (booking: BookingItem) => {
    setActionBusyId(booking.id);
    setTripActionError(null);
    try {
      const res = await api.confirmCheckIn(booking.id, booking.accessToken);
      setBookings((prev) =>
        prev.map((b) =>
          b.id === booking.id
            ? {
                ...b,
                guestCheckInConfirmed: true,
                guestCheckInConfirmedAt:
                  res.guestCheckInConfirmedAt || new Date().toISOString(),
              }
            : b
        )
      );
      setPaymentNotice({
        type: "success",
        title: res.idempotent ? "Already confirmed" : "Check-in confirmed",
        message:
          res.message ||
          "Thanks — your host can settle earnings once hold rules are met.",
      });
    } catch (err: any) {
      setTripActionError(err.message || "Could not confirm check-in");
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelUnpaid = async (booking: BookingItem) => {
    if (booking.status !== "PENDING_HOST" && booking.status !== "PAYMENT_PENDING" && booking.status !== "PENDING") {
      return;
    }
    if (!confirm("Cancel booking request?\n\nThis will cancel the booking request you started.")) return;
    setTripActionError(null);
    setActionBusyId(booking.id);
    try {
      await api.cancelBooking(booking.id, booking.accessToken, "Guest cancelled from trips");
      await loadBookings();
      setBookings((prev) =>
        prev.map((b) => (b.id === booking.id ? { ...b, status: "CANCELLED" } : b))
      );
    } catch (err: any) {
      setTripActionError(err.message || "Could not cancel reservation.");
      if (err.code === "REFUND_REQUIRED") {
        setRefundGuidanceBooking(booking);
      }
    } finally {
      setActionBusyId(null);
    }
  };

  /** Paid cancel: fetches authoritative refund estimate then opens REQUESTED refund for admin — guest never calls Paystack. */
  const handleRequestPaidRefund = async (booking: BookingItem) => {
    if (booking.status !== "CONFIRMED" && booking.status !== "COMPLETED") return;
    setTripActionError(null);
    let estimateSummary = "";
    try {
      const estRes = await api.getGuestRefundEstimate(booking.id, booking.accessToken);
      const est = estRes?.estimate;
      if (est) {
        const amt = Number(est.estimatedRefundableAmount ?? est.refundableAmount ?? 0);
        const policy = est.policyWindowLabel || est.policyName || "Standard policy";
        estimateSummary = `\n\nEstimated refundable amount: ₦${amt.toLocaleString()} (${policy}).`;
      }
    } catch {
      // Fallback to standard confirmation copy if estimate is unavailable
    }
    if (
      !confirm(
        `Request cancellation for this paid stay?${estimateSummary}\n\nIlé admin reviews refunds — you will not trigger a Paystack refund yourself. Your stay stays confirmed until admin resolves it.`
      )
    ) {
      return;
    }
    setActionBusyId(booking.id);
    try {
      await api.cancelBooking(
        booking.id,
        booking.accessToken,
        "GUEST_REFUND_REQUESTED_AFTER_PAYMENT"
      );
    } catch (err: any) {
      if (err.code === "REFUND_REQUIRED") {
        setRefundGuidanceBooking({
          ...booking,
          // surface pending admin resolution
        });
        const statusMsg = guestRefundStatusMessage(err.refund);
        setTripActionError(
          err.refund
            ? `${statusMsg || "Refund request pending admin review."} (₦${Number(
                err.refund.refundableAmount || 0
              ).toLocaleString()} estimated). Guest cannot execute Paystack refunds.`
            : statusMsg || "Refund request is pending admin review."
        );
        await loadBookings();
      } else {
        setTripActionError(err.message || "Could not open refund request.");
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCompletePayment = async (booking: BookingItem) => {
    setTripActionError(null);
    setActionBusyId(booking.id);
    try {
      const latestRes = await api.getBooking(booking.id, booking.accessToken);
      const latest = latestRes.booking || latestRes;
      if (latest.status === "PENDING_HOST") {
        throw new Error("Payment is not available until the host accepts this reservation.");
      }
      if (latest.status !== "PAYMENT_PENDING") {
        throw new Error(`Cannot pay while booking is ${latest.status}.`);
      }
      const res = await api.initializePayment(booking.id, booking.accessToken);
      if (!res?.success) throw new Error(res?.error || "Failed to initialize payment.");
      if (res.authorizationUrl) {
        window.location.href = res.authorizationUrl;
        return;
      }
      if (res.reference) {
        await verifyAndRefresh(res.reference);
      }
    } catch (err: any) {
      setTripActionError(err.message || "Failed to initialize payment gateway.");
      await loadBookings();
    } finally {
      setActionBusyId(null);
    }
  };

  const handleOpenAccessModal = async (booking: BookingItem) => {
    setSelectedBookingForAccess(booking);
    setLoadingAccess(true);
    setAccessError(null);

    // If private details are already attached to the booking, load immediately
    if ((booking as any).privateDetails) {
      setAccessDetails((booking as any).privateDetails);
      setLoadingAccess(false);
      return;
    }

    setAccessDetails(null);

    try {
      const res = await api.getBookingContact(booking.id, booking.accessToken);
      setAccessDetails(res);
    } catch (err: any) {
      setAccessError(err.message || "Failed to load access details. Payment must be confirmed.");
    } finally {
      setLoadingAccess(false);
    }
  };

  if (isLoading || (loadingBookings && isAuthenticated)) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center ile-section-atmosphere">
        <div className="w-8 h-8 rounded-lg border-2 border-emerald border-t-transparent animate-spin" />
      </div>
    );
  }

  const todayStr = new Date().toISOString().split("T")[0];
  const upcomingBookings = bookings.filter(
    (b) => b.checkOutDate >= todayStr && b.status !== "CANCELLED"
  );
  const pastBookings = bookings.filter(
    (b) => b.checkOutDate < todayStr || b.status === "CANCELLED"
  );

  const renderBookingStatusBadge = (b: BookingItem) => {
    const outcome = guestReservationOutcome({
      status: b.status,
      cancellationReason: b.cancellationReason,
      hostResponse: b.hostResponse,
    });
    const status = b.status;
    switch (status) {
      case "PENDING_HOST":
        return (
          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-orange-100 text-orange-900">
            {guestStatusLabel("PENDING_HOST")}
          </span>
        );
      case "PAYMENT_PENDING":
        return (
          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
            {guestStatusLabel("PAYMENT_PENDING")}
          </span>
        );
      case "PENDING":
        return (
          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-stone-100 text-stone-800">
            {guestStatusLabel("PENDING")}
          </span>
        );
      case "CONFIRMED":
        return (
          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
            {GuestMessages.confirmed}
          </span>
        );
      case "CANCELLED":
      case "FAILED":
        return (
          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-rose-100 text-rose-800">
            {outcome.headline}
          </span>
        );
      case "COMPLETED":
        return (
          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-gray-100 text-gray-700">
            {GuestMessages.completed}
          </span>
        );
      default:
        return (
          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-stone-100 text-stone-800">
            {outcome.headline}
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Payment Verification Banner */}
        {paymentNotice && (
          <div
            className={`p-4 sm:p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm border animate-in fade-in ${
              paymentNotice.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                : paymentNotice.type === "pending"
                ? "bg-amber-50 border-amber-200 text-amber-950"
                : "bg-rose-50 border-rose-200 text-rose-950"
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  paymentNotice.type === "success"
                    ? "bg-emerald-100 text-emerald-700"
                    : paymentNotice.type === "pending"
                    ? "bg-amber-100 text-amber-700"
                    : "bg-rose-100 text-rose-700"
                }`}
              >
                {paymentNotice.type === "success" && <CheckCircle2 size={20} />}
                {paymentNotice.type === "pending" && <Loader2 size={20} className="animate-spin" />}
                {paymentNotice.type === "error" && <AlertCircle size={20} />}
              </div>
              <div className="space-y-1">
                <h4 className="font-bold text-sm tracking-tight">{paymentNotice.title}</h4>
                <p className="text-xs leading-relaxed opacity-90">{paymentNotice.message}</p>
                {paymentNotice.ref && (
                  <p className="text-[11px] font-mono opacity-75">Payment reference: {paymentNotice.ref}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
              {paymentNotice.type === "pending" && (
                <button
                  type="button"
                  disabled={reverifying}
                  onClick={() => verifyAndRefresh(paymentNotice.ref)}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50"
                >
                  {reverifying ? <Loader2 size={13} className="animate-spin" /> : null}
                  <span>Re-check Status</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPaymentNotice(null)}
                className="p-1 rounded-md opacity-70 hover:opacity-100 transition-opacity"
                aria-label="Dismiss notice"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}

        {tripActionError && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-sm" role="alert">
            {tripActionError}
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-6">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-wider text-primary-muted font-semibold">Guest</p>
            <h1 className="text-3xl font-display text-primary font-normal tracking-tight">My trips</h1>
            <p className="text-sm text-primary-secondary mt-1 max-w-xl">
              Track booking status, open arrival details when confirmed, and review your stay history.
            </p>
          </div>
          <Link
            href="/search"
            className="ile-btn-primary self-start sm:self-auto"
          >
            Explore stays
          </Link>
        </div>

        {/* Empty State with Fast Lookup */}
        {bookings.length === 0 ? (
          <div className="bg-white border border-[#E7E5E0] rounded-2xl p-8 sm:p-10 text-center max-w-lg mx-auto space-y-6 shadow-xs">
            <div className="w-16 h-16 rounded-2xl bg-[#EDF3F0] text-[#0B5D45] flex items-center justify-center mx-auto">
              <Calendar size={28} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#171717]">{GuestMessages.emptyTripsTitle}</h2>
              <p className="text-xs text-[#6B6B67] leading-relaxed mt-1">
                When you request a stay, it shows up here. Already booked? Enter your booking reference to open arrival details for a confirmed stay.
              </p>
            </div>

            <form onSubmit={handleLookupBooking} className="space-y-3 text-left">
              <div>
                <label className="block text-[11px] font-semibold text-[#171717] uppercase mb-1">
                  Booking Reference
                </label>
                <input
                  required
                  type="text"
                  placeholder="e.g. ILE-MVJLECF2-0A8D57"
                  value={lookupRef}
                  onChange={(e) => setLookupRef(e.target.value.trim().toUpperCase())}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D1D5DB] text-xs font-mono uppercase focus:border-[#0B5D45] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#171717] uppercase mb-1">
                  Guest Email (Optional)
                </label>
                <input
                  type="email"
                  placeholder="The email used during reservation"
                  value={lookupEmail}
                  onChange={(e) => setLookupEmail(e.target.value.trim())}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D1D5DB] text-xs focus:border-[#0B5D45] focus:outline-none"
                />
              </div>
              {lookupError && (
                <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-lg border border-rose-200">
                  {lookupError}
                </p>
              )}
              <button
                type="submit"
                disabled={lookupLoading || !lookupRef.trim()}
                className="w-full py-2.5 rounded-xl bg-[#0B5D45] text-white hover:bg-[#084936] text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {lookupLoading ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Locating Reservation...</span>
                  </>
                ) : (
                  <>
                    <KeyRound size={14} />
                    <span>View stay details</span>
                  </>
                )}
              </button>
            </form>

            <div className="pt-2 border-t border-[#F2F0EB]">
              <Link
                href="/search"
                className="text-xs font-semibold text-[#0B5D45] hover:underline"
              >
                Browse &amp; explore new stays →
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Upcoming Reservations */}
            <div>
              <h2 className="text-lg font-bold text-[#171717] mb-4 flex items-center gap-2">
                <span>Upcoming Stays</span>
                <span className="text-xs bg-[#0B5D45]/15 text-[#0B5D45] font-semibold px-2 py-0.5 rounded-full">
                  {upcomingBookings.length}
                </span>
              </h2>

              {upcomingBookings.length === 0 ? (
                <p className="text-sm text-[#8B8B86] italic bg-white p-6 rounded-xl border border-[#E7E5E0]">
                  You have no upcoming trips scheduled.
                </p>
              ) : (
                <div className="space-y-4">
                  {upcomingBookings.map((b) => (
                    <div
                      key={b.id}
                      className="bg-white border border-[#E7E5E0] rounded-2xl p-5 sm:p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
                    >
                      <div className="flex items-start gap-4 sm:gap-5">
                        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden bg-[#F0EFEB] relative flex-shrink-0">
                          {b.property?.coverImage ? (
                            <Image
                              src={b.property.coverImage}
                              alt={b.property.title || "Stay"}
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-[#8B8B86]">
                              Ilé Stay
                            </div>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            {renderBookingStatusBadge(b)}
                            <span className="text-xs font-mono text-[#8B8B86]">
                              #{b.referenceCode}
                            </span>
                          </div>

                          <h3 className="text-base sm:text-lg font-bold text-[#171717]">
                            {b.property?.title || "Reserved Property"}
                          </h3>

                          <p className="text-xs sm:text-sm text-[#6B6B67] flex items-center gap-1.5">
                            <MapPin size={14} className="text-[#0B5D45]" />
                            <span>
                              {b.property?.neighborhood ? `${b.property.neighborhood}, ` : ""}
                              {b.property?.city || "Nigeria"}
                            </span>
                          </p>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B6B67] pt-1">
                            <span className="flex items-center gap-1">
                              <Calendar size={13} />
                              <span>
                                {b.checkInDate} to {b.checkOutDate} ({b.numberOfNights} nights)
                              </span>
                            </span>
                            <span className="flex items-center gap-1">
                              <Users size={13} />
                              <span>{b.guestCount} guests</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Action CTA — backend statuses only */}
                      <div className="w-full md:w-auto flex flex-col sm:flex-row md:flex-col items-stretch md:items-end gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-[#F2F0EB]">
                        <p className="text-base font-bold text-[#171717] self-start md:self-end">
                          {formatNaira(b.totalAmount)}
                        </p>
                        {b.status === "PENDING_HOST" && (
                          <>
                            <p className="text-[11px] text-orange-800 max-w-[220px] text-right">
                              Host reviewing your request. Payment unlocks after accept.
                              {formatWindow(b.hostResponseDeadlineAt)
                                ? ` Host window ${formatWindow(b.hostResponseDeadlineAt)} (display only).`
                                : ""}
                            </p>
                            <button
                              type="button"
                              disabled={actionBusyId === b.id}
                              onClick={() => handleCancelUnpaid(b)}
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[#E7E5E0] text-[#171717] hover:bg-[#FAFAF8] text-xs font-semibold transition-colors min-h-[40px]"
                            >
                              {actionBusyId === b.id ? <Loader2 size={14} className="animate-spin" /> : null}
                              {guestCancelCtaLabel(b.status) || "Cancel request"}
                            </button>
                          </>
                        )}
                        {b.status === "PAYMENT_PENDING" && (
                          <>
                            {formatWindow(b.paymentDeadlineAt) && (
                              <p className="text-[11px] text-amber-800 max-w-[220px] text-right">
                                Pay window {formatWindow(b.paymentDeadlineAt)} (display only).
                              </p>
                            )}
                            <button
                              type="button"
                              disabled={actionBusyId === b.id}
                              onClick={() => handleCompletePayment(b)}
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-600 text-white hover:bg-amber-700 text-xs font-semibold transition-colors shadow-sm min-h-[40px]"
                            >
                              {actionBusyId === b.id ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <CreditCard size={14} />
                              )}
                              <span>Complete Payment</span>
                            </button>
                            <button
                              type="button"
                              disabled={actionBusyId === b.id}
                              onClick={() => handleCancelUnpaid(b)}
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[#E7E5E0] text-[#171717] hover:bg-[#FAFAF8] text-xs font-semibold transition-colors min-h-[40px]"
                            >
                              {guestCancelCtaLabel(b.status) || "Cancel request"}
                            </button>
                          </>
                        )}
                        {b.status === "CONFIRMED" && (
                          <>
                            {canConfirmCheckIn(b) ? (
                              <button
                                type="button"
                                disabled={actionBusyId === b.id}
                                onClick={() => handleConfirmCheckIn(b)}
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0B5D45] text-white hover:bg-[#084936] text-xs font-semibold transition-colors shadow-sm min-h-[44px]"
                                aria-label="Confirm I have checked in"
                              >
                                {actionBusyId === b.id ? (
                                  <Loader2 size={14} className="animate-spin" />
                                ) : (
                                  <CheckCircle2 size={14} />
                                )}
                                <span>Confirm I&apos;ve checked in</span>
                              </button>
                            ) : (b.guestCheckInConfirmedAt || b.guestCheckInConfirmed) ? (
                              <p className="text-xs text-emerald-800 font-medium flex items-center gap-1.5">
                                <CheckCircle2 size={14} aria-hidden />
                                Check-in confirmed
                              </p>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => handleOpenAccessModal(b)}
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0B5D45] text-white hover:bg-[#084936] text-xs font-semibold transition-colors shadow-sm min-h-[40px]"
                            >
                              <KeyRound size={14} />
                              <span>View arrival details</span>
                            </button>
                            <button
                              type="button"
                              disabled={actionBusyId === b.id}
                              onClick={() => handleRequestPaidRefund(b)}
                              className="w-full sm:w-auto text-[11px] text-[#6B6B67] hover:text-[#171717] underline underline-offset-2 text-right disabled:opacity-50"
                            >
                              {actionBusyId === b.id
                                ? "Submitting refund request…"
                                : guestCancelCtaLabel(b.status) ||
                                  "Cancel booking"}
                            </button>
                          </>
                        )}
                        {b.status !== "PENDING_HOST" &&
                          b.status !== "PAYMENT_PENDING" &&
                          b.status !== "CONFIRMED" && (
                            <button
                              type="button"
                              onClick={() => handleOpenAccessModal(b)}
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0B5D45] text-white hover:bg-[#084936] text-xs font-semibold transition-colors shadow-sm min-h-[40px]"
                            >
                              <KeyRound size={14} />
                              <span>View details</span>
                            </button>
                          )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Past Reservations */}
            {pastBookings.length > 0 && (
              <div>
                <h2 className="text-lg font-bold text-[#171717] mb-4">Past Stays</h2>
                <div className="space-y-3">
                  {pastBookings.map((b) => (
                    <div
                      key={b.id}
                      className="bg-white border border-[#E7E5E0] rounded-xl p-4 sm:p-5 flex flex-col gap-3 text-sm"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="font-semibold text-[#171717]">
                            {b.property?.title || `Stay #${b.referenceCode}`}
                          </p>
                          <p className="text-xs text-[#6B6B67]">
                            {b.checkInDate} — {b.checkOutDate} · {formatNaira(b.totalAmount)}
                          </p>
                        </div>
                        {renderBookingStatusBadge(b)}
                      </div>
                      <StayFollowUp booking={b} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Access Details Modal */}
        {selectedBookingForAccess && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 sm:p-8 shadow-2xl relative space-y-5 animate-in fade-in zoom-in-95 duration-150">
              <button
                type="button"
                onClick={() => setSelectedBookingForAccess(null)}
                className="absolute right-5 top-5 p-1 rounded-full text-[#8B8B86] hover:text-[#171717] hover:bg-neutral-100 transition-colors"
              >
                <X size={20} />
              </button>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EDF3F0] text-[#0B5D45] flex items-center justify-center">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#171717]">Arrival details &amp; check-in</h3>
                  <p className="text-xs font-mono text-[#6B6B67]">
                    Ref: #{selectedBookingForAccess.referenceCode}
                  </p>
                </div>
              </div>

              {loadingAccess ? (
                <div className="py-8 text-center text-sm text-[#8B8B86] flex flex-col items-center gap-2">
                  <div className="w-6 h-6 rounded-full border-2 border-[#0B5D45] border-t-transparent animate-spin" />
                  <span>Loading your arrival details…</span>
                </div>
              ) : accessError ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm space-y-1">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertCircle size={16} />
                    <span>Arrival details unavailable</span>
                  </div>
                  <p className="text-xs text-amber-800 leading-relaxed">{accessError}</p>
                </div>
              ) : accessDetails ? (
                <div className="space-y-4 text-sm divide-y divide-[#F2F0EB]">
                  <div className="pt-2 space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#8B8B86]">
                      Stay
                    </span>
                    <p className="text-base font-semibold text-[#171717]">
                      {accessDetails.propertyName || selectedBookingForAccess.property?.title || "Confirmed stay"}
                    </p>
                    <p className="text-xs text-[#6B6B67]">
                      {[accessDetails.neighborhood, accessDetails.city].filter(Boolean).join(", ") ||
                        [selectedBookingForAccess.property?.neighborhood, selectedBookingForAccess.property?.city]
                          .filter(Boolean)
                          .join(", ")}
                    </p>
                  </div>

                  <div className="pt-3 space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#8B8B86]">
                      Check-in / Check-out
                    </span>
                    <p className="text-sm text-[#171717]">
                      {accessDetails.checkIn?.date || selectedBookingForAccess.checkInDate}
                      {accessDetails.checkIn?.after ? ` after ${accessDetails.checkIn.after}` : ""}
                      {" → "}
                      {accessDetails.checkOut?.date || selectedBookingForAccess.checkOutDate}
                      {accessDetails.checkOut?.before ? ` before ${accessDetails.checkOut.before}` : ""}
                    </p>
                  </div>

                  {(accessDetails.checkInInstructions || accessDetails.arrivalNotes) && (
                    <div className="pt-3 space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#8B8B86]">
                        Arrival notes
                      </span>
                      <p className="text-xs text-[#4A4A45] leading-relaxed whitespace-pre-wrap">
                        {accessDetails.checkInInstructions || accessDetails.arrivalNotes}
                      </p>
                    </div>
                  )}
                </div>
              ) : null}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedBookingForAccess(null)}
                  className="w-full py-2.5 rounded-xl border border-[#E7E5E0] bg-[#F7F6F2] hover:bg-[#EFECE6] text-sm font-semibold text-[#171717] transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Paid cancel / refund — admin only (guests never execute refunds) */}
        {refundGuidanceBooking && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div
              className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
              role="dialog"
              aria-labelledby="refund-guidance-title"
            >
              <h3 id="refund-guidance-title" className="text-lg font-bold text-[#171717]">
                Refund pending admin review
              </h3>
              <p className="text-sm text-[#6B6B67] leading-relaxed">
                Booking{" "}
                <span className="font-mono font-semibold text-[#171717]">
                  #{refundGuidanceBooking.referenceCode}
                </span>{" "}
                stays confirmed until an Ilé admin reviews your refund request. Guests never trigger
                Paystack refunds. Amount follows paid minus the recorded Paystack fee.
              </p>
              <p className="text-xs text-[#8B8B86]">
                Email{" "}
                <a href="mailto:support@ilestays.ng" className="text-[#0B5D45] font-semibold underline">
                  support@ilestays.ng
                </a>{" "}
                with your reference.
              </p>
              <button
                type="button"
                onClick={() => setRefundGuidanceBooking(null)}
                className="w-full py-2.5 rounded-xl bg-[#171717] text-white text-sm font-semibold min-h-[44px]"
              >
                Understood
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TripsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] flex items-center justify-center ile-section-atmosphere">
          <div className="w-8 h-8 rounded-lg border-2 border-emerald border-t-transparent animate-spin" />
        </div>
      }
    >
      <TripsPageContent />
    </Suspense>
  );
}
