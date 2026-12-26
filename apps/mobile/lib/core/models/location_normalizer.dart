import 'location_result.dart';

final RegExp _coordOnly = RegExp(
  r'^\s*-?\d{1,3}([.,]\d+)?\s*[,/\s]\s*-?\d{1,3}([.,]\d+)?\s*$',
);

final RegExp _embeddedCoord = RegExp(
  r'(?:^|[^\d-])(-?\d{1,3}\.\d+)\s*[,/\s]\s*(-?\d{1,3}\.\d+)(?:$|[^\d])',
);

bool looksLikeCoordinates(String? value) {
  if (value == null) return false;
  final String trimmed = value.trim();
  if (trimmed.isEmpty) return false;
  if (_coordOnly.hasMatch(trimmed)) return true;
  if (RegExp(r'^-?\d+\.\d+$').hasMatch(trimmed) && trimmed.length < 16) {
    return true;
  }
  if (RegExp(r'lat(?:itude)?\s*[:=]', caseSensitive: false).hasMatch(trimmed) &&
      RegExp(r'lng|lon(?:gitude)?', caseSensitive: false).hasMatch(trimmed)) {
    return true;
  }
  if (RegExp(r'location\s+near', caseSensitive: false).hasMatch(trimmed) &&
      _embeddedCoord.hasMatch(' $trimmed ')) {
    return true;
  }
  return false;
}

String stripCoordinateFragments(String value) {
  String next = value.trim();
  next = next.replaceAll(
    RegExp(r'lat(?:itude)?\s*[:=]\s*-?\d+(\.\d+)?', caseSensitive: false),
    '',
  );
  next = next.replaceAll(
    RegExp(r'lng|lon(?:gitude)?\s*[:=]\s*-?\d+(\.\d+)?', caseSensitive: false),
    '',
  );
  next = next.replaceAll(
    RegExp(
      r'location\s+near\s*-?\d+(\.\d+)?\s*[,/\s]\s*-?\d+(\.\d+)?',
      caseSensitive: false,
    ),
    '',
  );
  next = next.replaceAll(
    RegExp(r'-?\d{1,3}\.\d{3,}\s*[,/\s]\s*-?\d{1,3}\.\d{3,}'),
    '',
  );
  next = next.replaceAll(RegExp(r'[,\s]{2,}'), ', ');
  next = next.replaceAll(RegExp(r'^,\s*|,\s*$'), '');
  return next.trim();
}

String _clean(String? value) {
  if (value == null) return '';
  final String stripped = stripCoordinateFragments(value);
  if (stripped.isEmpty || looksLikeCoordinates(stripped) || looksLikeCoordinates(value)) {
    return '';
  }
  return stripped;
}

/// Ensures UI never treats lat/lng as a street address.
LocationResult normalizeLocationResult(LocationResult input) {
  final String city = _clean(input.city).isEmpty ? 'Nigeria' : _clean(input.city);
  final String state = _clean(input.state);
  final String country =
      _clean(input.country).isEmpty ? 'Nigeria' : _clean(input.country);
  final String neighborhood = _clean(input.neighborhood);
  final String name = _clean(input.name).isNotEmpty
      ? _clean(input.name)
      : (neighborhood.isNotEmpty ? neighborhood : city);

  String display = _clean(input.displayName);
  if (display.isEmpty || looksLikeCoordinates(display)) {
    display = <String>[
      if (name.isNotEmpty) name,
      if (neighborhood.isNotEmpty && neighborhood != name) neighborhood,
      city,
      if (state.isNotEmpty) state,
      country,
    ].where((String p) => p.isNotEmpty).join(', ');
  }

  return LocationResult(
    displayName: display,
    name: name,
    city: city,
    state: state.isEmpty ? city : state,
    country: country,
    neighborhood: neighborhood.isEmpty ? city : neighborhood,
    latitude: input.latitude,
    longitude: input.longitude,
  );
}
