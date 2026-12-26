/// Canonical Nigerian accommodation types — mirrors backend apartment-types.
class ApartmentTypeMeta {
  const ApartmentTypeMeta({
    required this.code,
    required this.label,
    required this.description,
  });

  final String code;
  final String label;
  final String description;
}

const List<ApartmentTypeMeta> kApartmentTypes = <ApartmentTypeMeta>[
  ApartmentTypeMeta(
    code: 'SELF_CONTAIN',
    label: 'Self Contain (Studio)',
    description:
        'Single-room self-contained unit with private bathroom and kitchenette — often called a studio.',
  ),
  ApartmentTypeMeta(
    code: 'MINI_FLAT',
    label: 'Mini Flat',
    description:
        'Compact flat with a separate bedroom plus living area — common 1-bedroom Nigerian layout.',
  ),
  ApartmentTypeMeta(
    code: 'STANDARD_FLAT',
    label: 'Standard Flat',
    description:
        'Full flat typically with 2–4 bedrooms. Set bedroom count separately on the listing.',
  ),
  ApartmentTypeMeta(
    code: 'SHARED_APARTMENT',
    label: 'Shared Apartment',
    description:
        'Guest books a private bedroom in a shared flat with common areas.',
  ),
  ApartmentTypeMeta(
    code: 'SHARED_ROOM',
    label: 'Shared Room',
    description:
        'Guest shares a bedroom with others — lowest privacy; price accordingly.',
  ),
];

const Map<String, String> _legacyApartmentTypeMap = <String, String>{
  'apartment': 'STANDARD_FLAT',
  'serviced apartment': 'STANDARD_FLAT',
  'standard flat': 'STANDARD_FLAT',
  'flat': 'STANDARD_FLAT',
  'house': 'STANDARD_FLAT',
  'villa': 'STANDARD_FLAT',
  'duplex': 'STANDARD_FLAT',
  'bungalow': 'STANDARD_FLAT',
  'penthouse': 'STANDARD_FLAT',
  'short let': 'STANDARD_FLAT',
  'short-let': 'STANDARD_FLAT',
  'studio': 'SELF_CONTAIN',
  'self contain': 'SELF_CONTAIN',
  'self-contain': 'SELF_CONTAIN',
  'self_contain': 'SELF_CONTAIN',
  'mini flat': 'MINI_FLAT',
  'mini-flat': 'MINI_FLAT',
  'mini_flat': 'MINI_FLAT',
  'shared apartment': 'SHARED_APARTMENT',
  'shared room': 'SHARED_ROOM',
  'room': 'SHARED_ROOM',
};

String resolveApartmentTypeCode(String? raw, {String fallback = 'STANDARD_FLAT'}) {
  if (raw == null || raw.trim().isEmpty) return fallback;
  final String trimmed = raw.trim();
  if (kApartmentTypes.any((ApartmentTypeMeta t) => t.code == trimmed)) {
    return trimmed;
  }
  return _legacyApartmentTypeMap[trimmed.toLowerCase()] ?? fallback;
}

String apartmentTypeLabel(String code) {
  for (final ApartmentTypeMeta t in kApartmentTypes) {
    if (t.code == code) return t.label;
  }
  return code;
}
