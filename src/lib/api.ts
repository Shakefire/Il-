// Unified Ilé Frontend API Client

import { getAuthHeaders } from "./auth-headers";

function getAuthHeader(): Record<string, string> {
  return getAuthHeaders();
}


export const api = {
  // Properties
  async getProperties() {
    const res = await fetch("/api/properties", { credentials: "include" });
    if (!res.ok) throw new Error("Failed to load properties");
    return res.json();
  },

  async getProperty(slug: string) {
    const res = await fetch(`/api/properties/${encodeURIComponent(slug)}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) {
      if (res.status === 404) return null;
      throw new Error("Failed to load property");
    }
    return res.json();
  },

  // Search
  async search(params: {
    location?: string;
    destination?: string;
    lat?: number | string;
    lng?: number | string;
    radius?: number | string;
    checkIn?: string;
    checkOut?: string;
    guests?: number | string;
    type?: string;
    bedrooms?: number | string;
    maxPrice?: number | string;
    minPrice?: number | string;
    powerType?: string;
    amenities?: string | string[];
    page?: number | string;
    limit?: number | string;
  }) {
    const query = new URLSearchParams();
    if (params.location) query.set("location", params.location);
    if (params.destination) query.set("destination", params.destination);
    if (params.lat) query.set("lat", String(params.lat));
    if (params.lng) query.set("lng", String(params.lng));
    if (params.radius) query.set("radius", String(params.radius));
    if (params.checkIn) query.set("checkIn", params.checkIn);
    if (params.checkOut) query.set("checkOut", params.checkOut);
    if (params.guests) query.set("guests", String(params.guests));
    if (params.type && params.type !== "All Types") query.set("type", params.type);
    if (params.bedrooms) query.set("bedrooms", String(params.bedrooms));
    if (params.maxPrice) query.set("maxPrice", String(params.maxPrice));
    if (params.minPrice) query.set("minPrice", String(params.minPrice));
    if (params.powerType) query.set("powerType", params.powerType);
    if (params.amenities) {
      const value = Array.isArray(params.amenities) ? params.amenities.join(",") : params.amenities;
      if (value) query.set("amenities", value);
    }
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));

    const res = await fetch(`/api/search?${query.toString()}`, { credentials: "include" });
    if (!res.ok) throw new Error("Search request failed");
    return res.json();
  },

  // Bookings
  async createBooking(data: {
    propertyId: string;
    guestFirstName: string;
    guestLastName: string;
    guestEmail: string;
    guestPhone: string;
    guestCount: number;
    checkInDate: string;
    checkOutDate: string;
    specialRequests?: string;
    clientSubmittedTotal?: number;
  }) {
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(data),
    });

    const body = await res.json();
    if (!res.ok) {
      const err: any = new Error(body.error || "Failed to create booking");
      err.code = body.code;
      err.status = res.status;
      throw err;
    }
    return body;
  },

  // DECOMMISSIONED (P0 Security Remediation)
  // Direct payment bypass is permanently removed. Use initializePayment + verifyPayment.
  async payBooking(
    _bookingId: string,
    _data: { paymentMethod?: string; paymentReference?: string },
    _accessToken?: string
  ): Promise<never> {
    throw new Error(
      "Direct booking payment bypass is disabled. Payments must be verified via Paystack gateway."
    );
  },

  async getBooking(bookingId: string, accessToken?: string) {
    const headers: Record<string, string> = { ...getAuthHeader() };
    if (accessToken) headers["X-Access-Token"] = accessToken;

    const res = await fetch(`/api/bookings/${bookingId}`, {
      headers,
      credentials: "include",
    });

    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to load booking details");
    return body;
  },

  /** Refresh booking status from backend SoT without recreating. */
  async refreshBookingStatus(bookingIdOrRef: string, accessToken?: string) {
    return this.getBooking(bookingIdOrRef, accessToken);
  },

  /** Similar stays after decline/expire — never auto-books. */
  async getSimilarProperties(bookingId: string, limit = 8) {
    const params = new URLSearchParams({ limit: String(limit) });
    const res = await fetch(`/api/bookings/${bookingId}/similar?${params.toString()}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to load similar properties");
    return body;
  },

  async getBookingContact(bookingId: string, accessToken?: string) {
    const headers: Record<string, string> = { ...getAuthHeader() };
    if (accessToken) headers["X-Access-Token"] = accessToken;
    const qs = accessToken ? `?accessToken=${encodeURIComponent(accessToken)}` : "";
    const res = await fetch(`/api/bookings/${bookingId}/contact${qs}`, {
      headers,
      credentials: "include",
    });

    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Sign in to view stay details.");
    return body;
  },

  async getGuestRefundEstimate(bookingId: string, accessToken?: string) {
    const headers: Record<string, string> = { ...getAuthHeader() };
    if (accessToken) headers["X-Access-Token"] = accessToken;
    const qs = accessToken ? `?accessToken=${encodeURIComponent(accessToken)}` : "";
    const res = await fetch(`/api/bookings/${bookingId}/refund-estimate${qs}`, {
      headers,
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not load refund estimate");
    return body;
  },

  async getMyReviews() {
    const res = await fetch("/api/reviews/mine", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not load your reviews");
    return body;
  },

  async respondToReview(reviewId: string, response: string) {
    const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify({ response }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not post response");
    return body;
  },

  async moderateReview(reviewId: string, status: "VISIBLE" | "HIDDEN", reason?: string) {
    const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}/moderate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify({ status, reason }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not moderate review");
    return body;
  },

  async createReview(payload: {
    bookingId: string;
    overallRating: number;
    cleanlinessRating?: number;
    accuracyRating?: number;
    locationRating?: number;
    valueRating?: number;
    communicationRating?: number;
    infrastructureRating?: number;
    title?: string;
    body?: string;
  }) {
    const res = await fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not submit review");
    return body;
  },

  async getPropertyReviews(propertyId: string) {
    const res = await fetch(`/api/reviews/property/${encodeURIComponent(propertyId)}`, {
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not load reviews");
    return body;
  },

  async createSupportCase(payload: { bookingId?: string; category: string; subject: string; message: string }) {
    const res = await fetch("/api/support/cases", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not open support case");
    return body;
  },

  async getSupportCases() {
    const res = await fetch("/api/support/cases", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not load support cases");
    return body;
  },

  async respondSupportCase(id: string, payload: { response: string; status?: string }) {
    const res = await fetch(`/api/support/cases/${id}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not reply");
    return body;
  },

  async getFavourites() {
    const res = await fetch("/api/favourites", { headers: getAuthHeader(), credentials: "include" });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not load saved stays");
    return body;
  },

  async addFavourite(propertyId: string) {
    const res = await fetch("/api/favourites", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify({ propertyId }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not save stay");
    return body;
  },

  async removeFavourite(propertyId: string) {
    const res = await fetch(`/api/favourites/${encodeURIComponent(propertyId)}`, {
      method: "DELETE",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not remove saved stay");
    return body;
  },

  async getUserBookings() {
    const res = await fetch("/api/bookings", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load user bookings");
    return res.json();
  },

  async checkAvailability(propertyId: string, checkIn: string, checkOut: string) {
    const params = new URLSearchParams({ propertyId, checkIn, checkOut });
    const res = await fetch(`/api/bookings/availability?${params.toString()}`);
    if (!res.ok) throw new Error("Failed to check property availability");
    return res.json();
  },

  async cancelBooking(bookingId: string, accessToken?: string, reason?: string) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...getAuthHeader(),
    };
    if (accessToken) headers["X-Access-Token"] = accessToken;

    const res = await fetch(`/api/bookings/${bookingId}/cancel`, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({ accessToken, reason }),
    });
    const body = await res.json();
    if (!res.ok) {
      const err: any = new Error(body.error || "Failed to cancel booking");
      err.code = body.code;
      err.statusCode = res.status;
      err.refund = body.refund;
      err.bookingStatus = body.bookingStatus;
      throw err;
    }
    return body;
  },

  /** Host accept PENDING_HOST → PAYMENT_PENDING (idempotent). */
  async acceptBooking(bookingId: string) {
    const res = await fetch(`/api/bookings/${bookingId}/accept`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify({}),
    });
    const body = await res.json();
    if (!res.ok) {
      const err: any = new Error(body.error || "Failed to accept booking");
      err.code = body.code;
      err.statusCode = res.status;
      throw err;
    }
    return body;
  },

  /** Host decline PENDING_HOST → CANCELLED. */
  async declineBooking(bookingId: string, reason?: string) {
    const res = await fetch(`/api/bookings/${bookingId}/decline`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify({ reason }),
    });
    const body = await res.json();
    if (!res.ok) {
      const err: any = new Error(body.error || "Failed to decline booking");
      err.code = body.code;
      err.statusCode = res.status;
      throw err;
    }
    return body;
  },

  /** Guest confirms check-in (Phase 7). Idempotent. */
  async confirmCheckIn(bookingId: string, accessToken?: string) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...getAuthHeader(),
    };
    if (accessToken) headers["X-Access-Token"] = accessToken;
    const res = await fetch(`/api/bookings/${bookingId}/confirm-check-in`, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({ accessToken }),
    });
    const body = await res.json();
    if (!res.ok) {
      const err: any = new Error(body.error || "Failed to confirm check-in");
      err.code = body.code;
      err.statusCode = res.status;
      throw err;
    }
    return body;
  },

  async getHostWallet() {
    const res = await fetch("/api/host/wallet", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || "Failed to load wallet");
    }
    return res.json();
  },

  async requestHostWithdrawal(amountNaira?: number) {
    const res = await fetch("/api/host/wallet/withdraw", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(
        amountNaira !== undefined ? { amountNaira } : {}
      ),
    });
    const body = await res.json();
    if (!res.ok) {
      const err: any = new Error(body.error || "Withdrawal failed");
      err.code = body.code;
      err.statusCode = res.status;
      throw err;
    }
    return body;
  },

  // Host API
  async getHostDashboard() {
    const res = await fetch("/api/host/dashboard", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load host dashboard");
    return res.json();
  },

  async getHostBookings() {
    const res = await fetch("/api/host/bookings", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load host bookings");
    return res.json();
  },

  async getHostPayouts() {
    const res = await fetch("/api/host/payouts", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load host payouts");
    return res.json();
  },

  async getHostPayoutAccount() {
    const res = await fetch("/api/host/payout-account", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load payout account");
    return res.json();
  },

  async updateHostPayoutAccount(data: { bankCode: string; accountNumber: string }) {
    const res = await fetch("/api/host/payout-account", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to update payout account");
    return body;
  },

  async getBanks() {
    const res = await fetch("/api/banks");
    if (!res.ok) throw new Error("Failed to load supported Nigerian banks");
    return res.json();
  },

  async resolveBankAccount(accountNumber: string, bankCode: string) {
    const res = await fetch("/api/bank-accounts/resolve", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ accountNumber, bankCode }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Could not resolve bank account details");
    return body;
  },

  async getHostProperties() {
    const res = await fetch("/api/host/properties", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load host properties");
    return res.json();
  },

  async createHostProperty(propertyData: any) {
    const res = await fetch("/api/host/properties", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(propertyData),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to create property listing");
    return body;
  },

  async submitPropertyForReview(propertyId: string) {
    const res = await fetch(`/api/host/properties/${propertyId}/submit`, {
      method: "POST",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) {
      const msg =
        body.missingFields && body.missingFields.length > 0
          ? `${body.error}\n\nMissing required details:\n• ${body.missingFields.join("\n• ")}`
          : body.error || "Failed to submit property for review";
      throw new Error(msg);
    }
    return body;
  },

  async relistHostProperty(propertyId: string) {
    const res = await fetch(`/api/host/properties/${propertyId}/relist`, {
      method: "POST",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to relist property");
    return body;
  },

  async updateHostProperty(propertyId: string, propertyData: any) {
    const res = await fetch(`/api/host/properties/${propertyId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(propertyData),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to update property listing");
    return body;
  },

  async deleteHostProperty(
    propertyId: string,
    confirmWithReservations = false,
    mode?: "archive" | "delete"
  ) {
    const params = new URLSearchParams();
    if (confirmWithReservations) params.set("confirm", "true");
    if (mode) params.set("mode", mode);
    const qs = params.toString();
    const res = await fetch(`/api/host/properties/${propertyId}${qs ? `?${qs}` : ""}`, {
      method: "DELETE",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) {
      const err: any = new Error(body.error || "Failed to archive or delete property listing");
      err.requiresConfirmation = body.requiresConfirmation;
      err.upcomingCount = body.upcomingCount;
      err.action = body.action;
      err.hasFinancialHistory = body.hasFinancialHistory;
      throw err;
    }
    return body;
  },

  async reorderPropertyMedia(
    propertyId: string,
    orderedImageIds: string[],
    coverImageId?: string
  ) {
    const res = await fetch(`/api/host/properties/${propertyId}/media-order`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify({ orderedImageIds, coverImageId }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to reorder media");
    return body;
  },

  async getHostProfile() {
    const res = await fetch("/api/host/profile", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load host profile");
    return res.json();
  },

  async getHostOnboardingStatus() {
    const res = await fetch("/api/host/onboarding/status", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load onboarding status");
    return res.json();
  },

  async updateHostOnboardingProfile(profileData: any) {
    const res = await fetch("/api/host/onboarding/profile", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(profileData),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to update profile");
    return body;
  },

  async updateHostOnboardingIdentity(identityData: any) {
    const res = await fetch("/api/host/onboarding/identity", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(identityData),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to submit identity documents");
    return body;
  },

  async updateHostOnboardingAuthority(authorityData: any) {
    const res = await fetch("/api/host/onboarding/authority", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(authorityData),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to save ownership and payout details");
    return body;
  },

  async saveHostPropertyDraft(draftData: any) {
    const res = await fetch("/api/host/onboarding/property-draft", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(draftData),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to save property draft");
    return body;
  },

  async submitHostOnboarding(payload?: any) {
    const res = await fetch("/api/host/onboarding/submit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to submit application");
    return body;
  },

  async uploadImage(image: string, folder: string = "kyc") {
    const res = await fetch("/api/uploads", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify({ image, folder }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to upload image");
    return body;
  },

  async updateHostProfile(profileData: any) {
    const res = await fetch("/api/host/profile", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(profileData),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to update host profile");
    return body;
  },

  async getHostPropertyAvailability(propertyId: string) {
    const res = await fetch(`/api/host/properties/${propertyId}/availability`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load property availability");
    return res.json();
  },

  async blockHostPropertyDates(propertyId: string, data: { startDate: string; endDate: string; notes?: string }) {
    const res = await fetch(`/api/host/properties/${propertyId}/availability/block`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to block property dates");
    return body;
  },

  async unblockHostPropertyDates(propertyId: string, blockId: string) {
    const res = await fetch(`/api/host/properties/${propertyId}/availability/block/${blockId}`, {
      method: "DELETE",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to unblock property dates");
    return body;
  },

  async listHostPromotions(propertyId: string) {
    const res = await fetch(`/api/host/properties/${propertyId}/promotions`, {
      headers: getAuthHeader(),
      credentials: "include",
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || "Failed to load discounts")
    return body
  },

  async createHostPromotion(propertyId: string, data: Record<string, unknown>) {
    const res = await fetch(`/api/host/properties/${propertyId}/promotions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify(data),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || "Failed to create discount")
    return body
  },

  async updateHostPromotion(
    propertyId: string,
    promotionId: string,
    data: Record<string, unknown>
  ) {
    const res = await fetch(`/api/host/properties/${propertyId}/promotions/${promotionId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify(data),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || "Failed to update discount")
    return body
  },

  async pauseHostPromotion(propertyId: string, promotionId: string) {
    const res = await fetch(
      `/api/host/properties/${propertyId}/promotions/${promotionId}/pause`,
      { method: "POST", headers: getAuthHeader(), credentials: "include" }
    )
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || "Failed to pause discount")
    return body
  },

  async resumeHostPromotion(propertyId: string, promotionId: string) {
    const res = await fetch(
      `/api/host/properties/${propertyId}/promotions/${promotionId}/resume`,
      { method: "POST", headers: getAuthHeader(), credentials: "include" }
    )
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || "Failed to resume discount")
    return body
  },

  async deleteHostPromotion(propertyId: string, promotionId: string) {
    const res = await fetch(`/api/host/properties/${propertyId}/promotions/${promotionId}`, {
      method: "DELETE",
      headers: getAuthHeader(),
      credentials: "include",
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || "Failed to delete discount")
    return body
  },

  async previewHostPromotion(
    propertyId: string,
    data: {
      checkInDate: string
      checkOutDate: string
      promotionId?: string
      draft?: Record<string, unknown>
    }
  ) {
    const res = await fetch(`/api/host/properties/${propertyId}/promotions/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify(data),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || "Failed to preview discount")
    return body
  },

  async quoteStay(params: {
    propertyId: string
    checkIn: string
    checkOut: string
    guestCount?: number
  }) {
    const q = new URLSearchParams({
      propertyId: params.propertyId,
      checkIn: params.checkIn,
      checkOut: params.checkOut,
    })
    if (params.guestCount != null) q.set("guestCount", String(params.guestCount))
    const res = await fetch(`/api/bookings/quote?${q.toString()}`)
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || "Failed to load stay quote")
    return body
  },

  // Admin API
  async getAdminStats() {
    const res = await fetch("/api/admin/stats", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load admin stats");
    return res.json();
  },

  async getAdminProperties(status?: string) {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    params.set("limit", "100");
    const res = await fetch(`/api/admin/properties?${params.toString()}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load admin properties");
    return res.json();
  },

  async approveProperty(propertyId: string) {
    const res = await fetch(`/api/admin/properties/${propertyId}/approve`, {
      method: "POST",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to approve property");
    return body;
  },

  async rejectProperty(propertyId: string, reason?: string) {
    const res = await fetch(`/api/admin/properties/${propertyId}/reject`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify({ reason }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to reject property");
    return body;
  },

  async suspendProperty(propertyId: string, reason?: string) {
    const res = await fetch(`/api/admin/properties/${propertyId}/suspend`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      credentials: "include",
      body: JSON.stringify(reason ? { reason } : {}),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to suspend property");
    return body;
  },

  async getAdminNewsletter(page = 1, limit = 50) {
    const res = await fetch(`/api/admin/newsletter?page=${page}&limit=${limit}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to load newsletter subscribers");
    return body;
  },

  async getAdminPropertyPromotions(propertyId: string) {
    const res = await fetch(`/api/admin/properties/${encodeURIComponent(propertyId)}/promotions`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to load property promotions");
    return body;
  },

  async restoreProperty(propertyId: string) {
    const res = await fetch(`/api/admin/properties/${propertyId}/approve`, {
      method: "POST",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to restore property");
    return body;
  },

  async deleteAdminProperty(propertyId: string) {
    const res = await fetch(`/api/admin/properties/${propertyId}`, {
      method: "DELETE",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to delete property");
    return body;
  },

  async getAdminBookings() {
    const res = await fetch("/api/admin/bookings", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load admin bookings");
    return res.json();
  },

  async getAdminAuditLogs() {
    const res = await fetch("/api/admin/audit-logs", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load audit logs");
    return res.json();
  },

  // Host Applications / KYC Verification (Admin)
  async getAdminHosts(status?: string) {
    const query = status ? `?status=${encodeURIComponent(status)}` : "";
    const res = await fetch(`/api/admin/hosts${query}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load host applications");
    return res.json();
  },

  async getAdminHost(id: string) {
    const res = await fetch(`/api/admin/hosts/${id}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load host dossier");
    return res.json();
  },

  async approveAdminHost(id: string) {
    const res = await fetch(`/api/admin/hosts/${id}/approve`, {
      method: "POST",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to approve host");
    return body;
  },

  async rejectAdminHost(id: string, reason?: string) {
    const res = await fetch(`/api/admin/hosts/${id}/reject`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify({ reason }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to reject host");
    return body;
  },

  async requestAdminHostInfo(id: string, instructions: string) {
    const res = await fetch(`/api/admin/hosts/${id}/request-info`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify({ instructions }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to request additional info");
    return body;
  },

  async suspendAdminHost(id: string, reason?: string) {
    const res = await fetch(`/api/admin/hosts/${id}/suspend`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify({ reason }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to suspend host");
    return body;
  },

  async reinstateAdminHost(id: string, reason?: string) {
    const res = await fetch(`/api/admin/hosts/${id}/reinstate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify({ reason }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to reinstate host");
    return body;
  },

  async deleteAdminHost(id: string) {
    const res = await fetch(`/api/admin/hosts/${id}`, {
      method: "DELETE",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to delete host");
    return body;
  },

  async deleteAdminKyc(id: string) {
    const res = await fetch(`/api/admin/hosts/${id}/kyc`, {
      method: "DELETE",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to delete KYC record");
    return body;
  },

  async deleteAdminBooking(id: string) {
    const res = await fetch(`/api/admin/bookings/${id}`, {
      method: "DELETE",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to delete booking");
    return body;
  },

  async deleteAdminTransaction(id: string) {
    const res = await fetch(`/api/admin/finance/transactions/${id}`, {
      method: "DELETE",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to delete transaction");
    return body;
  },

  async updateAdminPayoutBank(
    payoutId: string,
    data: { bankName: string; accountNumber: string; accountName: string; bankCode?: string; updateHostDefaultProfile?: boolean }
  ) {
    const res = await fetch(`/api/admin/finance/payouts/${payoutId}/bank-account`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to update payout bank details");
    return body;
  },

  async unpublishProperty(id: string) {
    const res = await fetch(`/api/host/properties/${id}/unpublish`, {
      method: "POST",
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to unpublish property");
    return body;
  },

  // Payments API (Paystack Integration)
  async initializePayment(bookingIdOrRef: string, accessToken?: string) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...getAuthHeader(),
    };
    if (accessToken) {
      headers["X-Access-Token"] = accessToken;
    }

    const res = await fetch("/api/payments/initialize", {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({ bookingId: bookingIdOrRef, accessToken }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to initialize payment");
    return body;
  },

  async verifyPayment(reference: string) {
    const res = await fetch(`/api/payments/verify/${encodeURIComponent(reference)}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Payment verification failed");
    return body;
  },

  // Health API
  async getSystemHealth() {
    const res = await fetch("/api/health/detailed");
    if (!res.ok) throw new Error("Health check failed");
    return res.json();
  },

  async sendTestEmail(to?: string) {
    const res = await fetch("/api/health/test-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify({ to }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to send test email");
    return body;
  },

  // ── Admin Financial Center & Ledger ──
  async getAdminFinancialSummary() {
    const res = await fetch("/api/admin/finance/summary", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load financial summary");
    return res.json();
  },

  async getAdminTrialBalance() {
    const res = await fetch("/api/admin/finance/trial-balance", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load trial balance");
    return res.json();
  },

  async getAdminPayoutQueue(status?: string) {
    const query = status ? `?status=${encodeURIComponent(status)}` : "";
    const res = await fetch(`/api/admin/finance/payouts${query}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load payouts queue");
    return res.json();
  },

  async disburseAdminPayout(payoutId: string, data: { transferRef?: string; receiptUrl?: string; notes?: string }) {
    const res = await fetch(`/api/admin/finance/payouts/${payoutId}/disburse`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to disburse payout");
    return body;
  },

  async getAdminRefundPreview(
    bookingId: string,
    opts?: {
      method?: "A" | "B" | "C";
      percent?: number;
      amountNaira?: number;
      manualAdjustment?: boolean;
    }
  ) {
    const params = new URLSearchParams({ bookingId });
    if (opts?.method) params.set("method", opts.method);
    if (opts?.percent != null) params.set("percent", String(opts.percent));
    if (opts?.amountNaira != null) params.set("amountNaira", String(opts.amountNaira));
    if (opts?.manualAdjustment) params.set("manualAdjustment", "1");
    const res = await fetch(`/api/admin/finance/refunds/preview?${params.toString()}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to load refund preview");
    return body.preview;
  },

  async getAdminRefundQueue(status?: string) {
    const query = status ? `?status=${encodeURIComponent(status)}` : "";
    const res = await fetch(`/api/admin/finance/refunds${query}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load refunds");
    return res.json();
  },

  async processAdminRefund(data: {
    bookingId: string;
    reason?: string;
    adminNotes?: string;
    paystackRefundId?: string;
    amountNaira?: number;
    refundMethod?: "A" | "B" | "C";
    refundPercent?: number;
    calculationSnapshotToken?: string;
    manualAdjustment?: boolean;
  }) {
    const res = await fetch("/api/admin/finance/refunds", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
      body: JSON.stringify(data),
    });
    const body = await res.json();
    if (!res.ok) {
      const shortfall =
        typeof body.shortfall === "number"
          ? ` Shortfall ₦${Number(body.shortfall).toLocaleString()}. Commission available ₦${Number(body.commissionAvailable || 0).toLocaleString()}.`
          : "";
      throw new Error((body.error || "Failed to process refund") + shortfall);
    }
    return body;
  },

  async getAdminJournals(limit = 50) {
    const res = await fetch(`/api/admin/finance/journals?limit=${limit}`, {
      headers: getAuthHeader(),
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to load journals");
    return res.json();
  },

  async getAdminTransferBalance() {
    const res = await fetch("/api/admin/finance/transfers/balance", {
      headers: getAuthHeader(),
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to load Paystack transfer balance");
    return body;
  },

  async processDueSettlements() {
    const res = await fetch("/api/admin/finance/settlements/process-due", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      credentials: "include",
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Failed to process due settlements");
    return body;
  },
};
