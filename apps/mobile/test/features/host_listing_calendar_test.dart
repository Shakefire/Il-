import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ile_mobile/core/api/api_client.dart';
import 'package:ile_mobile/core/api/ile_api.dart';
import 'package:ile_mobile/core/api/session_token_store.dart';
import 'package:ile_mobile/core/utils/formatters.dart';
import 'package:ile_mobile/core/validation/kyc_validators.dart';

IleApi _createApi(MockClient mock) => IleApi(
      ApiClient(client: mock, tokenStore: MemorySessionTokenStore()),
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Host Listing Redesign - Custom Amenities & Rules Validation', () {
    test('Address validator strictly rejects raw coordinates and GPS placeholders', () {
      expect(KycValidators.validateResidentialAddress('9.0765, 7.3986'),
          contains('readable street or building address, not coordinates'));
      expect(
          KycValidators.validateResidentialAddress(
              'Current Location (9.0765, 7.3986)'),
          contains('readable street or building address, not coordinates'));
      expect(KycValidators.validateResidentialAddress('6.5244, 3.3792'),
          contains('readable street or building address, not coordinates'));

      // Valid addresses
      expect(
          KycValidators.validateResidentialAddress(
              '14 Mississippi Street, Maitama, Abuja'),
          isNull);
      expect(
          KycValidators.validateResidentialAddress(
              'Plot 12B Admiralty Way, Lekki Phase 1, Lagos'),
          isNull);
    });

    test('Pricing calculations maintain exact 10% platform fee parity', () {
      const int hostRate = 50000;
      final int fee = (hostRate * 0.10).round();
      final int guestPrice = hostRate + fee;

      expect(fee, 5000);
      expect(guestPrice, 55000);
      expect(IleFormatters.formatInteger(hostRate), '50,000');
      expect(IleFormatters.formatInteger(guestPrice), '55,000');
    });

    test('Custom amenities duplicate check is case-insensitive', () {
      final Set<String> existing = <String>{'WiFi', 'Air Conditioning', 'Swimming Pool'};

      bool isDuplicate(String newAmenity) {
        return existing.any((String a) => a.toLowerCase() == newAmenity.trim().toLowerCase());
      }

      expect(isDuplicate('wifi'), isTrue);
      expect(isDuplicate('SWIMMING POOL'), isTrue);
      expect(isDuplicate('Air conditioning'), isTrue);
      expect(isDuplicate('Snooker Board'), isFalse);
    });

    test('Custom house rules prevent duplicates and serialize cleanly into thingsToKnow', () {
      final List<String> customRules = <String>[
        'No outdoor shoes inside',
        'Turn off AC when leaving',
      ];

      bool hasRule(String rule) {
        return customRules.any((String r) => r.toLowerCase() == rule.trim().toLowerCase());
      }

      expect(hasRule('no outdoor shoes inside'), isTrue);
      expect(hasRule('Maximum 2 visitors at any time'), isFalse);

      final Map<String, dynamic> thingsToKnow = <String, dynamic>{
        'petsAllowed': false,
        'smokingAllowed': false,
        'partiesAllowed': false,
        'quietHours': '10:00 PM – 7:00 AM',
        'cautionFeeNgn': 25000,
        'cancellationPolicy': 'MODERATE',
        'customRules': customRules,
      };

      expect(thingsToKnow['customRules'], contains('No outdoor shoes inside'));
      expect(thingsToKnow['customRules'], contains('Turn off AC when leaving'));
      expect(thingsToKnow['cautionFeeNgn'], 25000);
    });
  });

  group('Host Calendar & Availability - Conflict & State Tests', () {
    test('State determination maps open, blocked, and booked days accurately', () {
      final List<Map<String, dynamic>> blocks = <Map<String, dynamic>>[
        <String, dynamic>{
          'id': 'block_1',
          'startDate': '2026-12-01',
          'endDate': '2026-12-05',
          'type': 'MANUAL_BLOCK',
        },
        <String, dynamic>{
          'id': 'block_2',
          'startDate': '2026-12-10',
          'endDate': '2026-12-15',
          'type': 'RESERVATION',
        },
      ];

      String stateFor(String dateYmd) {
        for (final Map<String, dynamic> b in blocks) {
          final String start = b['startDate'].toString();
          final String end = b['endDate'].toString();
          if (dateYmd.compareTo(start) >= 0 && dateYmd.compareTo(end) < 0) {
            final String type = (b['type']?.toString() ?? '').toUpperCase();
            if (type.contains('RESERV') || type.contains('BOOK') || type.contains('HOLD')) {
              return 'booked';
            }
            return 'blocked';
          }
        }
        return 'open';
      }

      // 2026-12-01 to 2026-12-04: manually blocked
      expect(stateFor('2026-12-01'), 'blocked');
      expect(stateFor('2026-12-03'), 'blocked');
      // 2026-12-05 is checkout day -> open
      expect(stateFor('2026-12-05'), 'open');
      expect(stateFor('2026-12-08'), 'open');
      // 2026-12-10 to 2026-12-14: booked by guest
      expect(stateFor('2026-12-10'), 'booked');
      expect(stateFor('2026-12-12'), 'booked');
      // 2026-12-15 is checkout day -> open
      expect(stateFor('2026-12-15'), 'open');
    });

    test('Calendar block handles 409 reservation conflict error cleanly', () async {
      final MockClient mock = MockClient((http.Request request) async {
        if (request.method == 'POST' && request.url.path.contains('/availability/block')) {
          return http.Response(
            jsonEncode(<String, dynamic>{
              'statusCode': 409,
              'code': 'ACTIVE_RESERVATION_CONFLICT',
              'error':
                  'Cannot block dates that contain active guest holds or confirmed reservations.',
            }),
            409,
            headers: <String, String>{'content-type': 'application/json'},
          );
        }
        return http.Response('Not Found', 404);
      });

      final IleApi api = _createApi(mock);

      expect(
        () => api.blockHostPropertyDates(
          propertyId: 'prop_test_1',
          startDate: '2026-12-10',
          endDate: '2026-12-15',
        ),
        throwsA(isA<ApiException>().having(
          (ApiException e) => e.message,
          'message',
          contains('active guest holds or confirmed reservations'),
        )),
      );
    });

    test('Calendar unblock sends DELETE request with correct blockId', () async {
      bool deleteCalled = false;
      final MockClient mock = MockClient((http.Request request) async {
        if (request.method == 'DELETE' &&
            request.url.path.contains('/availability/block/block_123')) {
          deleteCalled = true;
          return http.Response(
            jsonEncode(<String, dynamic>{'success': true}),
            200,
            headers: <String, String>{'content-type': 'application/json'},
          );
        }
        return http.Response('Not Found', 404);
      });

      final IleApi api = _createApi(mock);
      final Map<String, dynamic> res = await api.unblockHostPropertyDates(
        propertyId: 'prop_test_1',
        blockId: 'block_123',
      );

      expect(deleteCalled, isTrue);
      expect(res['success'], isTrue);
    });

    test('Media deletion calls DELETE /api/uploads with storageKey', () async {
      bool deleteUploadCalled = false;
      final MockClient mock = MockClient((http.Request request) async {
        if (request.method == 'DELETE' && request.url.path.contains('/api/uploads')) {
          deleteUploadCalled = true;
          final Map<String, dynamic> body = jsonDecode(request.body) as Map<String, dynamic>;
          expect(body['storageKey'], 'ilestays.ng/properties/prop_1/img_1.jpg');
          expect(body['propertyId'], 'prop_1');
          return http.Response(
            jsonEncode(<String, dynamic>{'success': true}),
            200,
            headers: <String, String>{'content-type': 'application/json'},
          );
        }
        return http.Response('Not Found', 404);
      });

      final IleApi api = _createApi(mock);
      final bool res = await api.deleteUploadImage(
        storageKey: 'ilestays.ng/properties/prop_1/img_1.jpg',
        propertyId: 'prop_1',
      );

      expect(deleteUploadCalled, isTrue);
      expect(res, isTrue);
    });
  });
}
