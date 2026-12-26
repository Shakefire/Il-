import '../api/api_config.dart';

/// Resolve relative media paths against the API / app origin for CachedNetworkImage.
String resolveMediaUrl(String? url) {
  if (url == null) return '';
  final String trimmed = url.trim();
  if (trimmed.isEmpty) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('data:')) return trimmed;
  final String base = ApiConfig.baseUrl.replaceAll(RegExp(r'/+$'), '');
  if (trimmed.startsWith('/')) return '$base$trimmed';
  return '$base/$trimmed';
}
