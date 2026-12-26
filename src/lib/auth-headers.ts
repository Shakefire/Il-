/**
 * Shared browser auth headers for authenticated fetch calls.
 * Always pair with credentials: "include" so cookie + Bearer both travel.
 */
export const getAuthHeaders = (
  extra: Record<string, string> = {}
): Record<string, string> => {
  if (typeof window === "undefined") return { ...extra }
  const token = localStorage.getItem("ile_token")
  const headers: Record<string, string> = { ...extra }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  return headers
}

/**
 * Classify API auth failures so UI can distinguish login vs permission.
 */
export const classifyAuthError = (
  status: number,
  message?: string
): { code: "UNAUTHENTICATED" | "FORBIDDEN" | "OTHER"; message: string } => {
  if (status === 401) {
    return {
      code: "UNAUTHENTICATED",
      message:
        message && !/unauthorized/i.test(message)
          ? message
          : "Your session expired. Please sign in again to continue.",
    }
  }
  if (status === 403) {
    return {
      code: "FORBIDDEN",
      message:
        message ||
        "You do not have permission for this action. Complete host verification if required.",
    }
  }
  return {
    code: "OTHER",
    message: message || `Request failed (${status})`,
  }
}
