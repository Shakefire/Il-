/// Production KYC and onboarding field validation suite for Ilé.
///
/// Enforces strict Nigerian regulatory and banking rules:
/// - NIN: Exactly 11 numeric digits, leading zeros preserved, internal spaces rejected.
/// - NUBAN: Exactly 10 numeric digits, leading zeros preserved, internal spaces rejected.
/// - Nigerian Phone: Validated against Nigerian mobile networks, normalized to `+234...`.
/// - Residential Address: Human-readable address, coordinate strings rejected.
/// - Age: Verified host must be at least 18 years old.
abstract final class KycValidators {
  /// Validates a Nigerian National Identification Number (NIN).
  ///
  /// Returns null if valid, or a specific error message.
  static String? validateNin(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'NIN is required.';
    }

    // Check for internal whitespace
    final String trimmed = value.trim();
    if (trimmed.contains(RegExp(r'\s'))) {
      return 'NIN must contain exactly 11 digits.';
    }

    // Check for non-numeric characters
    if (!RegExp(r'^\d+$').hasMatch(trimmed)) {
      return 'NIN must contain exactly 11 digits.';
    }

    // Must be exactly 11 digits
    if (trimmed.length != 11) {
      return 'NIN must contain exactly 11 digits.';
    }

    return null;
  }

  /// Sanitizes NIN input: preserves leading zeros, removes surrounding whitespace.
  /// Does NOT silently truncate.
  static String sanitizeNin(String value) {
    return value.trim();
  }

  /// Validates a 10-digit Nigerian NUBAN bank account number.
  ///
  /// Returns null if valid, or a specific error message.
  static String? validateAccountNumber(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Enter a valid 10-digit bank account number.';
    }

    final String trimmed = value.trim();
    if (trimmed.contains(RegExp(r'\s'))) {
      return 'Enter a valid 10-digit bank account number.';
    }

    if (!RegExp(r'^\d+$').hasMatch(trimmed)) {
      return 'Enter a valid 10-digit bank account number.';
    }

    if (trimmed.length != 10) {
      return 'Enter a valid 10-digit bank account number.';
    }

    return null;
  }

  /// Sanitizes account number: preserves leading zeros, removes surrounding whitespace.
  static String sanitizeAccountNumber(String value) {
    return value.trim();
  }

  /// Validates a Nigerian mobile phone number.
  ///
  /// Supports:
  /// - `08031234567` (11 digits starting with 0)
  /// - `+2348031234567` (14 characters starting with +234)
  /// - `2348031234567` (13 digits starting with 234)
  ///
  /// Valid prefixes after country code: 70, 71, 80, 81, 90, 91.
  static String? validatePhoneNumber(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Enter a valid phone number.';
    }

    final String cleaned = value.replaceAll(RegExp(r'[\s\-\(\)]'), '');

    // Check for letters or invalid punctuation
    if (!RegExp(r'^\+?\d+$').hasMatch(cleaned)) {
      return 'Enter a valid phone number.';
    }

    // Standard Nigerian patterns:
    // 1) 070, 080, 081, 090, 091 + 8 digits = 11 digits total
    if (RegExp(r'^0[789][01]\d{8}$').hasMatch(cleaned)) {
      return null;
    }

    // 2) +234 + [789][01] + 8 digits = 14 chars
    if (RegExp(r'^\+234[789][01]\d{8}$').hasMatch(cleaned)) {
      return null;
    }

    // 3) 234 + [789][01] + 8 digits = 13 digits
    if (RegExp(r'^234[789][01]\d{8}$').hasMatch(cleaned)) {
      return null;
    }

    return 'Enter a valid phone number.';
  }

  /// Normalizes a valid Nigerian phone number to E.164 standard (+2348031234567).
  static String normalizePhoneNumber(String raw) {
    final String cleaned = raw.replaceAll(RegExp(r'[\s\-\(\)]'), '');
    if (cleaned.startsWith('+234')) {
      return cleaned;
    }
    if (cleaned.startsWith('234')) {
      return '+$cleaned';
    }
    if (cleaned.startsWith('0') && cleaned.length == 11) {
      return '+234${cleaned.substring(1)}';
    }
    return cleaned;
  }

  /// Validates residential address:
  /// - Must be at least 5 characters.
  /// - Must not be raw latitude and longitude coordinates.
  static String? validateResidentialAddress(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Residential address is required.';
    }

    final String trimmed = value.trim();
    if (trimmed.length < 5) {
      return 'Please enter a complete street address (at least 5 characters).';
    }

    // Reject raw coordinates (e.g. "9.0765, 7.3986" or "Current Location (9.0765, 7.3986)")
    final bool isRawCoords = RegExp(r'^-?\d{1,3}\.\d+[\s,]+-?\d{1,3}\.\d+$').hasMatch(trimmed) ||
        RegExp(r'Current Location\s*\(-?\d+\.\d+').hasMatch(trimmed) ||
        RegExp(r'^[-+]?([1-8]?\d(\.\d+)?|90(\.0+)?),\s*[-+]?(180(\.0+)?|((1[0-7]\d)|([1-9]?\d))(\.\d+)?)$').hasMatch(trimmed);

    if (isRawCoords) {
      return 'Please enter a readable street or building address, not coordinates.';
    }

    return null;
  }

  /// Validates host applicant name (first name or last name).
  static String? validateName(String? value, String fieldName) {
    if (value == null || value.trim().isEmpty) {
      return '$fieldName is required.';
    }

    final String trimmed = value.trim();
    if (trimmed.length < 2) {
      return '$fieldName must be at least 2 characters.';
    }

    if (!RegExp(r"^[a-zA-ZÀ-ÿ\s'\-]+$").hasMatch(trimmed)) {
      return '$fieldName can only contain letters, hyphens, and apostrophes.';
    }

    return null;
  }

  /// Validates date of birth:
  /// - Must be a valid date in `YYYY-MM-DD` format.
  /// - Applicant must be at least 18 years old.
  static String? validateDateOfBirth(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Date of birth is required.';
    }

    final DateTime? dob = DateTime.tryParse(value.trim());
    if (dob == null) {
      return 'Enter date in YYYY-MM-DD format.';
    }

    final DateTime now = DateTime.now();
    if (dob.isAfter(now)) {
      return 'Date of birth cannot be in the future.';
    }

    // Minimum 18 years calculation
    final DateTime adultThreshold = DateTime(now.year - 18, now.month, now.day);
    if (dob.isAfter(adultThreshold)) {
      return 'Host applicants must be at least 18 years old.';
    }

    return null;
  }

  /// Validates company name for company host type.
  static String? validateCompanyName(String? value, String hostType) {
    if (hostType != 'company') return null;
    if (value == null || value.trim().isEmpty) {
      return 'Registered company name is required.';
    }
    if (value.trim().length < 3) {
      return 'Company name must be at least 3 characters.';
    }
    return null;
  }

  /// Validates CAC registration number for company host type.
  static String? validateCompanyRegistration(String? value, String hostType) {
    if (hostType != 'company') return null;
    if (value == null || value.trim().isEmpty) {
      return 'CAC registration number is required (RC/BN number).';
    }
    return null;
  }
}
