import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ile_mobile/core/api/api_client.dart';
import 'package:ile_mobile/core/api/ile_api.dart';
import 'package:ile_mobile/core/api/session_token_store.dart';
import 'package:ile_mobile/core/models/property.dart';
import 'package:ile_mobile/core/state/search_session.dart';

void main() {
  group('Marketplace feed resilience', () {
    test('skips malformed properties without failing the feed', () async {
      final MockClient mock = MockClient((http.Request request) async {
        expect(request.url.path, contains('/api/properties'));
        return http.Response(
          jsonEncode(<String, dynamic>{
            'properties': <dynamic>[
              <String, dynamic>{
                'id': 'prop_good',
                'slug': 'good-stay',
                'title': 'Maitama Flat',
                'maxGuests': 1,
                'pricePerNight': 45000,
                'city': 'Abuja',
                'neighborhood': 'Maitama',
                'thingsToKnow': <String, dynamic>{'petsAllowed': true},
              },
              <String, dynamic>{
                // Missing id — must not break the feed
                'title': 'Broken row',
                'amenities': 'not-a-list',
                'coordinates': true,
              },
              'totally-invalid-row',
            ],
            'total': 3,
          }),
          200,
          headers: <String, String>{'content-type': 'application/json'},
        );
      });

      final IleApi api = IleApi(
        ApiClient(client: mock, tokenStore: MemorySessionTokenStore()),
      );
      final List<IleProperty> list = await api.getPublishedProperties(limit: 40);
      expect(list, hasLength(1));
      expect(list.first.id, 'prop_good');
      expect(list.first.maxGuests, 1);
      expect(list.first.thingsToKnow.petsAllowed, isTrue);
    });

    test('thingsToKnow defaults stay empty instead of inventing amenities', () {
      final IleThingsToKnow ttk = IleThingsToKnow.fromJson(null);
      expect(ttk.checkInAfter, isEmpty);
      expect(ttk.customRules, isEmpty);
      expect(ttk.hasSolarInverter, isFalse);
      expect(ttk.hasExteriorCCTV, isFalse);
      expect(ttk.petsAllowed, isFalse);
    });
  });

  group('SearchSession occupancy', () {
    test('does not send guests until explicitly set', () {
      final SearchSession session = SearchSession();
      expect(session.guestsExplicitlySet, isFalse);
      expect(session.toQueryParameters().containsKey('guests'), isFalse);

      session.setGuests(2);
      expect(session.guestsExplicitlySet, isTrue);
      expect(session.toQueryParameters()['guests'], '2');

      session.clearGuestsFilter();
      expect(session.guestsExplicitlySet, isFalse);
      expect(session.toQueryParameters().containsKey('guests'), isFalse);
    });
  });
}
