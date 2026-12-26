import 'package:flutter_test/flutter_test.dart';
import 'package:ile_mobile/core/validation/kyc_validators.dart';

void main() {
  group('KycValidators - NIN Validation', () {
    test('accepts valid 11-digit NIN', () {
      expect(KycValidators.validateNin('12345678901'), isNull);
    });

    test('accepts valid 11-digit NIN with preserved leading zeros', () {
      expect(KycValidators.validateNin('01234567890'), isNull);
      expect(KycValidators.validateNin('00012345678'), isNull);
    });

    test('rejects NIN with fewer than 11 digits', () {
      expect(
        KycValidators.validateNin('1234567890'),
        equals('NIN must contain exactly 11 digits.'),
      );
      expect(
        KycValidators.validateNin('123'),
        equals('NIN must contain exactly 11 digits.'),
      );
    });

    test('rejects NIN with more than 11 digits', () {
      expect(
        KycValidators.validateNin('123456789012'),
        equals('NIN must contain exactly 11 digits.'),
      );
    });

    test('rejects NIN containing letters, punctuation, or special characters', () {
      expect(
        KycValidators.validateNin('12345A78901'),
        equals('NIN must contain exactly 11 digits.'),
      );
      expect(
        KycValidators.validateNin('12345-78901'),
        equals('NIN must contain exactly 11 digits.'),
      );
    });

    test('rejects NIN containing internal spaces', () {
      expect(
        KycValidators.validateNin('123 456 789 01'),
        equals('NIN must contain exactly 11 digits.'),
      );
      expect(
        KycValidators.validateNin('1234567890 1'),
        equals('NIN must contain exactly 11 digits.'),
      );
    });

    test('trims accidental surrounding whitespace without altering valid 11 digits', () {
      expect(KycValidators.validateNin('  12345678901  '), isNull);
      expect(KycValidators.sanitizeNin('  01234567890  '), equals('01234567890'));
    });

    test('rejects empty or null NIN', () {
      expect(KycValidators.validateNin(null), equals('NIN is required.'));
      expect(KycValidators.validateNin(''), equals('NIN is required.'));
      expect(KycValidators.validateNin('   '), equals('NIN is required.'));
    });
  });

  group('KycValidators - NUBAN Account Number Validation', () {
    test('accepts valid 10-digit account number', () {
      expect(KycValidators.validateAccountNumber('0123456789'), isNull);
    });

    test('accepts account number with preserved leading zeros', () {
      expect(KycValidators.validateAccountNumber('0012345678'), isNull);
      expect(
        KycValidators.sanitizeAccountNumber(' 0012345678 '),
        equals('0012345678'),
      );
    });

    test('rejects account number with fewer or more than 10 digits', () {
      expect(
        KycValidators.validateAccountNumber('123456789'),
        equals('Enter a valid 10-digit bank account number.'),
      );
      expect(
        KycValidators.validateAccountNumber('12345678901'),
        equals('Enter a valid 10-digit bank account number.'),
      );
    });

    test('rejects account numbers with letters or special characters', () {
      expect(
        KycValidators.validateAccountNumber('012345678A'),
        equals('Enter a valid 10-digit bank account number.'),
      );
      expect(
        KycValidators.validateAccountNumber('0123-45678'),
        equals('Enter a valid 10-digit bank account number.'),
      );
    });

    test('rejects account numbers with internal spaces', () {
      expect(
        KycValidators.validateAccountNumber('0123 456789'),
        equals('Enter a valid 10-digit bank account number.'),
      );
    });
  });

  group('KycValidators - Nigerian Phone Number Validation', () {
    test('accepts valid local format (080..., 070..., 090..., 091...)', () {
      expect(KycValidators.validatePhoneNumber('08031234567'), isNull);
      expect(KycValidators.validatePhoneNumber('07011234567'), isNull);
      expect(KycValidators.validatePhoneNumber('09081234567'), isNull);
      expect(KycValidators.validatePhoneNumber('09121234567'), isNull);
    });

    test('accepts valid international format (+23480..., 23480...)', () {
      expect(KycValidators.validatePhoneNumber('+2348031234567'), isNull);
      expect(KycValidators.validatePhoneNumber('2348031234567'), isNull);
    });

    test('normalizes phone number consistently to E.164 (+234...) format', () {
      expect(
        KycValidators.normalizePhoneNumber('08031234567'),
        equals('+2348031234567'),
      );
      expect(
        KycValidators.normalizePhoneNumber('2348031234567'),
        equals('+2348031234567'),
      );
      expect(
        KycValidators.normalizePhoneNumber('+234 803 123 4567'),
        equals('+2348031234567'),
      );
    });

    test('rejects incomplete or invalid phone numbers', () {
      expect(
        KycValidators.validatePhoneNumber('0803123'),
        equals('Enter a valid phone number.'),
      );
      expect(
        KycValidators.validatePhoneNumber('0803123456789'),
        equals('Enter a valid phone number.'),
      );
      expect(
        KycValidators.validatePhoneNumber('not-a-number'),
        equals('Enter a valid phone number.'),
      );
    });
  });

  group('KycValidators - Residential Address Validation', () {
    test('accepts readable street and building addresses', () {
      expect(
        KycValidators.validateResidentialAddress('Plot 14, Aminu Kano Crescent, Wuse 2, Abuja'),
        isNull,
      );
      expect(
        KycValidators.validateResidentialAddress('12 Admiralty Way, Lekki Phase 1, Lagos'),
        isNull,
      );
    });

    test('rejects raw coordinates and GPS placeholders', () {
      expect(
        KycValidators.validateResidentialAddress('9.0765, 7.3986'),
        equals('Please enter a readable street or building address, not coordinates.'),
      );
      expect(
        KycValidators.validateResidentialAddress('Current Location (9.0765, 7.3986)'),
        equals('Please enter a readable street or building address, not coordinates.'),
      );
    });

    test('rejects empty or excessively short address', () {
      expect(
        KycValidators.validateResidentialAddress(''),
        equals('Residential address is required.'),
      );
      expect(
        KycValidators.validateResidentialAddress('Abj'),
        equals('Please enter a complete street address (at least 5 characters).'),
      );
    });
  });

  group('KycValidators - Date of Birth Validation', () {
    test('accepts applicant 18 years or older', () {
      expect(KycValidators.validateDateOfBirth('1990-05-15'), isNull);
      expect(KycValidators.validateDateOfBirth('2000-01-01'), isNull);
    });

    test('rejects applicant younger than 18 years', () {
      final int yearNow = DateTime.now().year;
      final String under18 = '${yearNow - 16}-01-01';
      expect(
        KycValidators.validateDateOfBirth(under18),
        equals('Host applicants must be at least 18 years old.'),
      );
    });

    test('rejects future date', () {
      expect(
        KycValidators.validateDateOfBirth('2099-01-01'),
        equals('Date of birth cannot be in the future.'),
      );
    });
  });
}
