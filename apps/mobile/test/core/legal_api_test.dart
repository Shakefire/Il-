import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:ile_mobile/core/api/api_client.dart';
import 'package:ile_mobile/core/api/ile_api.dart';
import 'package:ile_mobile/core/api/session_token_store.dart';
import 'package:ile_mobile/core/constants/app_routes.dart';

void main() {
  group('Mobile legal routes', () {
    test('all five complete policy routes are registered', () {
      expect(AppRoutes.terms, '/legal/terms');
      expect(AppRoutes.privacy, '/legal/privacy');
      expect(AppRoutes.hostPolicy, '/legal/host-policy');
      expect(AppRoutes.guestPolicy, '/legal/guest-policy');
      expect(AppRoutes.refundPolicy, '/legal/refund-policy');
    });
  });

  group('Backend legal API contract', () {
    test('retrieves a complete policy document and all subsection headings', () async {
      final MockClient mock = MockClient((http.Request request) async {
        expect(request.url.path, '/api/legal/policies/terms');
        return http.Response(
          jsonEncode(<String, dynamic>{
            'policy': <String, dynamic>{
              'id': 'terms',
              'slug': 'terms',
              'route': '/legal/terms',
              'title': 'Terms of Service',
              'documentHeading': 'ILÉ TERMS OF SERVICE',
              'version': '2026-12-15',
              'effectiveDate': '15 December 2026',
              'lastUpdated': '15 December 2026',
              'description': 'Platform terms',
              'preamble': <String>['Welcome to Ilé.'],
              'sections': <dynamic>[
                <String, dynamic>{
                  'id': 'section-1',
                  'number': '1',
                  'displayNumber': '01',
                  'title': 'Searching and Booking on Ilé',
                  'blocks': <dynamic>[
                    <String, dynamic>{
                      'type': 'subsection',
                      'id': 'section-1-1',
                      'number': '1.1',
                      'title': 'Searching for Accommodation',
                      'blocks': <dynamic>[
                        <String, dynamic>{
                          'type': 'paragraph',
                          'text': 'Ilé enables Guests to discover accommodation.',
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          }),
          200,
          headers: <String, String>{'content-type': 'application/json'},
        );
      });
      final IleApi api = IleApi(
        ApiClient(client: mock, tokenStore: MemorySessionTokenStore()),
      );

      final document = await api.getLegalPolicy('terms');
      expect(document.title, 'Terms of Service');
      expect(document.version, '2026-12-15');
      expect(document.sections.single.title, 'Searching and Booking on Ilé');
      expect(document.sections.single.blocks.single.number, '1.1');
      expect(document.sections.single.blocks.single.title,
          'Searching for Accommodation');
    });

    test('acceptance POST contains explicit policy and version', () async {
      final MockClient mock = MockClient((http.Request request) async {
        expect(request.url.path, '/api/legal/accept');
        expect(request.method, 'POST');
        final Map<String, dynamic> body =
            jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['channel'], 'mobile');
        expect(body['source'], 'mobile_reaccept');
        expect(body['acceptances'], <dynamic>[
          <String, String>{
            'policyId': 'terms',
            'policyVersion': '2026-12-15',
          },
        ]);
        return http.Response(
          jsonEncode(<String, dynamic>{'success': true}),
          200,
          headers: <String, String>{'content-type': 'application/json'},
        );
      });
      final IleApi api = IleApi(
        ApiClient(client: mock, tokenStore: MemorySessionTokenStore()),
      );

      await api.acceptLegalPolicies(
        acceptances: <Map<String, String>>[
          <String, String>{
            'policyId': 'terms',
            'policyVersion': '2026-12-15',
          },
        ],
        source: 'mobile_reaccept',
      );
    });

    test('API failure does not report acceptance success', () async {
      final MockClient mock = MockClient((http.Request request) async {
        return http.Response(
          jsonEncode(<String, dynamic>{'error': 'Session expired'}),
          401,
          headers: <String, String>{'content-type': 'application/json'},
        );
      });
      final IleApi api = IleApi(
        ApiClient(client: mock, tokenStore: MemorySessionTokenStore()),
      );

      await expectLater(
        api.acceptLegalPolicies(
          acceptances: <Map<String, String>>[
            <String, String>{'policyId': 'terms'},
          ],
          source: 'mobile_register',
        ),
        throwsA(isA<ApiException>()),
      );
    });
  });
}
