import 'package:flutter_test/flutter_test.dart';
import 'package:ile_mobile/core/models/location_normalizer.dart';
import 'package:ile_mobile/core/models/location_result.dart';

void main() {
  test('rejects lat/lng pairs and Location near wrappers', () {
    expect(looksLikeCoordinates('9.0765, 7.3986'), isTrue);
    expect(
      looksLikeCoordinates('Location near 6.5244, 3.3792, Nigeria'),
      isTrue,
    );
    expect(looksLikeCoordinates('14 Mississippi Street, Maitama'), isFalse);
  });

  test('normalize never writes coords into displayName', () {
    final LocationResult loc = normalizeLocationResult(
      const LocationResult(
        displayName: 'Location near 9.0765, 7.3986, Nigeria',
        name: 'Current Location',
        city: 'Abuja',
        state: 'FCT',
        country: 'Nigeria',
        neighborhood: 'Maitama',
        latitude: 9.0765,
        longitude: 7.3986,
      ),
    );
    expect(looksLikeCoordinates(loc.displayName), isFalse);
    expect(loc.displayName.contains('9.0765'), isFalse);
    expect(loc.latitude, 9.0765);
    expect(loc.displayName.toLowerCase(), contains('maitama'));
  });
}
