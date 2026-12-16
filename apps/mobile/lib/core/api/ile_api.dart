import 'dart:convert';
import 'package:http/http.dart' as http;

import '../models/booking.dart';
import '../models/location_result.dart';
import '../models/property.dart';
import '../models/search_response.dart';
import '../../features/profile/legal_models.dart';
import 'api_client.dart';

/// Marketplace API surface — mirrors web `src/lib/api.ts` guest endpoints.
class IleApi {
  IleApi(this._client);

  final ApiClient _client;

  Future<LegalPolicyBundle> listLegalPolicies() async {
    final dynamic body = await _client.get('/api/legal/policies');
    if (body is! Map) {
      throw ApiException(
        message: 'The legal policy directory is unavailable.',
        statusCode: 500,
      );
    }
    return LegalPolicyBundle.fromJson(Map<String, dynamic>.from(body));
  }

  Future<LegalDocument> getLegalPolicy(String slug) async {
    final dynamic body = await _client.get('/api/legal/policies/$slug');
    if (body is! Map || body['policy'] is! Map) {
      throw ApiException(
        message: 'The requested legal policy is unavailable.',
        statusCode: 404,
      );
    }
    return LegalDocument.fromJson(
      Map<String, dynamic>.from(body['policy'] as Map),
    );
  }

  Future<LegalAcceptanceStatus> getLegalAcceptanceStatus() async {
    final dynamic body = await _client.get('/api/legal/acceptances');
    if (body is! Map) {
      throw ApiException(
        message: 'Could not load policy acceptance status.',
        statusCode: 500,
      );
    }
    return LegalAcceptanceStatus.fromJson(Map<String, dynamic>.from(body));
  }

  Future<void> acceptLegalPolicies({
    required List<Map<String, String>> acceptances,
    required String source,
  }) async {
    final dynamic body = await _client.post(
      '/api/legal/accept',
      body: <String, dynamic>{
        'acceptances': acceptances,
        'source': source,
        'channel': 'mobile',
      },
    );
    if (body is! Map || body['success'] != true) {
      throw ApiException(
        message: body is Map
            ? (body['error']?.toString() ??
                'Could not record policy acceptance.')
            : 'Could not record policy acceptance.',
        statusCode: 400,
        body: body,
      );
    }
  }

  Future<List<LocationResult>> searchLocations(String query) async {
    final dynamic body = await _client.get(
      '/api/locations/search',
      query: <String, String>{'q': query},
    );
    if (body is! Map || body['success'] != true) {
      return const <LocationResult>[];
    }
    final List<dynamic> data = (body['data'] as List<dynamic>?) ?? <dynamic>[];
    return data
        .whereType<Map>()
        .map((Map e) => LocationResult.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// Reverse geocodes coordinates to a human-readable Nigerian street address.
  Future<LocationResult> reverseGeocode({
    required double latitude,
    required double longitude,
  }) async {
    final dynamic body = await _client.get(
      '/api/locations/reverse',
      query: <String, String>{
        'lat': latitude.toString(),
        'lon': longitude.toString(),
      },
    );
    if (body is Map && body['success'] == true && body['data'] is Map) {
      return LocationResult.fromJson(
        Map<String, dynamic>.from(body['data'] as Map),
      );
    }
    throw ApiException(
      message: body is Map && body['error'] != null
          ? body['error'].toString()
          : 'Could not resolve physical address from location coordinates.',
      statusCode: 400,
    );
  }

  Future<SearchResponse> search({
    String? location,
    double? lat,
    double? lng,
    double? radius,
    String? checkIn,
    String? checkOut,
    int? guests,
    String? type,
    int? bedrooms,
    int? bathrooms,
    int? minPrice,
    int? maxPrice,
    String? powerType,
    String? amenities,
    String sort = 'relevance',
    int page = 1,
    int limit = 20,
  }) async {
    final Map<String, String> query = <String, String>{
      'page': '$page',
      'limit': '$limit',
    };
    if (location != null && location.isNotEmpty) {
      query['location'] = location;
    }
    if (lat != null) query['lat'] = '$lat';
    if (lng != null) query['lng'] = '$lng';
    if (radius != null) query['radius'] = '$radius';
    if (checkIn != null && checkIn.isNotEmpty) query['checkIn'] = checkIn;
    if (checkOut != null && checkOut.isNotEmpty) query['checkOut'] = checkOut;
    if (guests != null) query['guests'] = '$guests';
    if (type != null && type.isNotEmpty && type != 'All Types') {
      query['type'] = type;
    }
    if (bedrooms != null) query['bedrooms'] = '$bedrooms';
    if (minPrice != null) query['minPrice'] = '$minPrice';
    if (maxPrice != null) query['maxPrice'] = '$maxPrice';
    if (powerType != null && powerType.isNotEmpty) {
      query['powerType'] = powerType;
    }
    if (amenities != null && amenities.isNotEmpty) {
      query['amenities'] = amenities;
    }
    // sort is applied client-side when backend lacks a sort param
    final dynamic body = await _client.get('/api/search', query: query);
    final SearchResponse response = SearchResponse.fromJson(
      body as Map<String, dynamic>,
    );
    return SearchResponse(
      properties: _sortProperties(response.properties, sort),
      pagination: response.pagination,
      location: response.location,
      resolvedDisplay: response.resolvedDisplay,
    );
  }

  List<IleProperty> _sortProperties(List<IleProperty> input, String sort) {
    final List<IleProperty> copy = List<IleProperty>.from(input);
    switch (sort) {
      case 'price_asc':
        copy.sort(
          (IleProperty a, IleProperty b) =>
              a.pricePerNight.compareTo(b.pricePerNight),
        );
      case 'price_desc':
        copy.sort(
          (IleProperty a, IleProperty b) =>
              b.pricePerNight.compareTo(a.pricePerNight),
        );
      case 'rating':
        copy.sort(
          (IleProperty a, IleProperty b) => b.rating.compareTo(a.rating),
        );
      default:
        break;
    }
    return copy;
  }

  Future<List<IleProperty>> getPublishedProperties({
    int page = 1,
    int limit = 20,
  }) async {
    final int offset = (page - 1) * limit;
    final dynamic body = await _client.get(
      '/api/properties',
      query: <String, String>{
        'limit': '$limit',
        'offset': '$offset',
        'page': '$page',
      },
    );
    final List<dynamic> raw =
        (body is Map ? body['properties'] as List<dynamic>? : null) ??
        <dynamic>[];
    // Skip malformed rows so one bad listing cannot empty the whole feed.
    final List<IleProperty> parsed = <IleProperty>[];
    for (final dynamic item in raw) {
      if (item is! Map) continue;
      try {
        final IleProperty property =
            IleProperty.fromJson(Map<String, dynamic>.from(item));
        if (property.id.isEmpty) continue;
        parsed.add(property);
      } catch (_) {
        continue;
      }
    }
    return parsed;
  }

  Future<IleProperty?> getProperty(String slug) async {
    try {
      final dynamic body = await _client.get('/api/properties/$slug');
      if (body is Map && body['property'] is Map) {
        return IleProperty.fromJson(Map<String, dynamic>.from(body['property'] as Map));
      }
      return null;
    } on ApiException catch (err) {
      if (err.statusCode == 404) return null;
      rethrow;
    }
  }

  Future<Map<String, dynamic>> checkAvailability({
    required String propertyId,
    required String checkIn,
    required String checkOut,
  }) async {
    final dynamic body = await _client.get(
      '/api/bookings/availability',
      query: <String, String>{
        'propertyId': propertyId,
        'checkIn': checkIn,
        'checkOut': checkOut,
      },
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'available': false};
  }

  Future<IleBooking> createBooking({
    required String propertyId,
    required String guestFirstName,
    required String guestLastName,
    required String guestEmail,
    required String guestPhone,
    required int guestCount,
    required String checkInDate,
    required String checkOutDate,
    int? clientSubmittedTotal,
  }) async {
    final dynamic body = await _client.post(
      '/api/bookings',
      body: <String, dynamic>{
        'propertyId': propertyId,
        'guestFirstName': guestFirstName,
        'guestLastName': guestLastName,
        'guestEmail': guestEmail,
        'guestPhone': guestPhone,
        'guestCount': guestCount,
        'checkInDate': checkInDate,
        'checkOutDate': checkOutDate,
        'clientSubmittedTotal': ?clientSubmittedTotal,
      },
    );
    return _bookingFromEnvelope(body);
  }

  Future<List<IleBooking>> getUserBookings() async {
    final dynamic body = await _client.get('/api/bookings');
    final List<dynamic> raw = body is Map
        ? (body['bookings'] as List<dynamic>? ??
              body['data'] as List<dynamic>? ??
              <dynamic>[])
        : <dynamic>[];
    return raw
        .whereType<Map>()
        .map((Map e) => IleBooking.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<Map<String, dynamic>> getStayDetails(
    String bookingId, {
    String? accessToken,
  }) async {
    final dynamic body = await _client.get(
      '/api/bookings/$bookingId/contact',
      accessToken: accessToken,
    );
    if (body is Map<String, dynamic>) return body;
    if (body is Map) return Map<String, dynamic>.from(body);
    return <String, dynamic>{};
  }

  Future<void> createReview({
    required String bookingId,
    required int overallRating,
    String? body,
  }) async {
    await _client.post(
      '/api/reviews',
      body: <String, dynamic>{
        'bookingId': bookingId,
        'overallRating': overallRating,
        if (body != null && body.isNotEmpty) 'body': body,
      },
    );
  }

  Future<void> createSupportCase({
    required String category,
    required String subject,
    required String message,
    String? bookingId,
  }) async {
    await _client.post(
      '/api/support/cases',
      body: <String, dynamic>{
        'category': category,
        'subject': subject,
        'message': message,
        'bookingId': ?bookingId,
      },
    );
  }

  Future<List<IleProperty>> listFavourites() async {
    final dynamic body = await _client.get('/api/favourites');
    final List<dynamic> raw = body is Map
        ? (body['favourites'] as List<dynamic>? ?? <dynamic>[])
        : <dynamic>[];
    return raw
        .whereType<Map>()
        .map((Map item) => IleProperty.fromJson(Map<String, dynamic>.from(item)))
        .toList();
  }

  Future<void> addFavourite(String propertyId) async {
    await _client.post(
      '/api/favourites',
      body: <String, dynamic>{'propertyId': propertyId},
    );
  }

  Future<void> removeFavourite(String propertyId) async {
    await _client.delete('/api/favourites/$propertyId');
  }

  Future<IleBooking> getBooking(String id, {String? accessToken}) async {
    final dynamic body = await _client.get(
      '/api/bookings/$id',
      accessToken: accessToken,
    );
    return _bookingFromEnvelope(body, fallbackAccessToken: accessToken);
  }

  /// Refresh status from backend SoT — never recreates a booking.
  Future<IleBooking> refreshBookingStatus(String id, {String? accessToken}) =>
      getBooking(id, accessToken: accessToken);

  /// Guest confirms arrival (Phase 7). Idempotent.
  Future<IleBooking> confirmCheckIn({
    required String bookingId,
    String? accessToken,
  }) async {
    final dynamic body = await _client.post(
      '/api/bookings/$bookingId/confirm-check-in',
      body: <String, dynamic>{
        if (accessToken != null && accessToken.isNotEmpty)
          'accessToken': accessToken,
      },
      accessToken: accessToken,
    );
    return _bookingFromEnvelope(body, fallbackAccessToken: accessToken);
  }

  /// Host wallet projection from payouts (no separate balance table).
  Future<Map<String, dynamic>> getHostWallet() async {
    final dynamic body = await _client.get('/api/host/wallet');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> requestHostWithdrawal({int? amountNaira}) async {
    final dynamic body = await _client.post(
      '/api/host/wallet/withdraw',
      body: <String, dynamic>{
        'amountNaira': ?amountNaira,
      },
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> getHostDashboard() async {
    final dynamic body = await _client.get('/api/host/dashboard');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> getHostProfile() async {
    final dynamic body = await _client.get('/api/host/profile');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> getHostOnboardingStatus() async {
    final dynamic body = await _client.get('/api/host/onboarding/status');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateHostOnboardingProfile(
    Map<String, dynamic> data,
  ) async {
    final dynamic body =
        await _client.put('/api/host/onboarding/profile', body: data);
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateHostOnboardingIdentity(
    Map<String, dynamic> data,
  ) async {
    final dynamic body =
        await _client.put('/api/host/onboarding/identity', body: data);
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateHostOnboardingAuthority(
    Map<String, dynamic> data,
  ) async {
    final dynamic body =
        await _client.put('/api/host/onboarding/authority', body: data);
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> saveHostOnboardingPropertyDraft(
    Map<String, dynamic> data,
  ) async {
    final dynamic body =
        await _client.put('/api/host/onboarding/property-draft', body: data);
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> submitHostOnboarding([
    Map<String, dynamic>? data,
  ]) async {
    final dynamic body = await _client.post(
      '/api/host/onboarding/submit',
      body: data ?? <String, dynamic>{},
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateHostProfile(Map<String, dynamic> data) async {
    final dynamic body = await _client.put('/api/host/profile', body: data);
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<List<Map<String, dynamic>>> getHostProperties() async {
    final dynamic body = await _client.get('/api/host/properties');
    if (body is List) {
      return body.whereType<Map>().map((Map e) => Map<String, dynamic>.from(e)).toList();
    }
    if (body is Map && body['properties'] is List) {
      return (body['properties'] as List)
          .whereType<Map>()
          .map((Map e) => Map<String, dynamic>.from(e))
          .toList();
    }
    return <Map<String, dynamic>>[];
  }

  Future<Map<String, dynamic>> getHostProperty(String id) async {
    final dynamic body = await _client.get('/api/host/properties/$id');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> createHostProperty(Map<String, dynamic> data) async {
    final dynamic body = await _client.post('/api/host/properties', body: data);
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateHostProperty(
    String id,
    Map<String, dynamic> data,
  ) async {
    final dynamic body = await _client.put('/api/host/properties/$id', body: data);
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> publishHostProperty(String id) async {
    final dynamic body = await _client.post('/api/host/properties/$id/publish');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> submitHostProperty(String id) async {
    final dynamic body = await _client.post('/api/host/properties/$id/submit');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> unpublishHostProperty(String id) async {
    final dynamic body = await _client.post('/api/host/properties/$id/unpublish');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> relistHostProperty(String id) async {
    final dynamic body = await _client.post('/api/host/properties/$id/relist');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  /// Upload base64 image via Fastify uploads (R2 or local). Returns `{ url, storageKey }`.
  ///
  /// Uses [ApiConfig.uploadBaseUrl] (Railway) for large payloads, then falls
  /// back to the edge `/api/uploads` path when binary is unavailable.
  Future<Map<String, dynamic>> uploadImage({
    required String base64DataUriOrRaw,
    String folder = 'listings',
    String? propertyId,
    String? mimeType,
  }) async {
    String raw = base64DataUriOrRaw;
    String resolvedMime = mimeType ?? 'image/jpeg';
    final Match? dataUri = RegExp(r'^data:([^;]+);base64,(.+)$').firstMatch(raw);
    if (dataUri != null) {
      resolvedMime = dataUri.group(1) ?? resolvedMime;
      raw = dataUri.group(2) ?? raw;
    }
    try {
      final dynamic body = await _client.postUpload(
        '/api/uploads/binary',
        body: <String, dynamic>{
          'data': raw,
          'folder': folder,
          'mimeType': resolvedMime,
          'propertyId': ?propertyId,
        },
      );
      if (body is Map<String, dynamic>) return body;
    } on ApiException catch (err) {
      final bool missingRoute = err.statusCode == 404 ||
          err.message.toLowerCase().contains('not found');
      if (!missingRoute) rethrow;
    }
    try {
      final dynamic railwayFallback = await _client.postUpload(
        '/api/uploads',
        body: <String, dynamic>{
          'image': 'data:$resolvedMime;base64,$raw',
          'folder': folder,
          'propertyId': ?propertyId,
          'mimeType': resolvedMime,
        },
      );
      if (railwayFallback is Map<String, dynamic>) return railwayFallback;
    } on ApiException catch (err) {
      final bool missingRoute = err.statusCode == 404 ||
          err.message.toLowerCase().contains('not found');
      if (!missingRoute) rethrow;
    }
    final dynamic edgeFallback = await _client.post(
      '/api/uploads',
      body: <String, dynamic>{
        'image': 'data:$resolvedMime;base64,$raw',
        'folder': folder,
        'propertyId': ?propertyId,
        'mimeType': resolvedMime,
      },
    );
    if (edgeFallback is Map<String, dynamic>) return edgeFallback;
    return <String, dynamic>{};
  }

  /// Delete uploaded image from R2 / local storage.
  Future<bool> deleteUploadImage({
    required String storageKey,
    String? propertyId,
  }) async {
    try {
      final dynamic body = await _client.delete(
        '/api/uploads',
        body: <String, dynamic>{
          'storageKey': storageKey,
          'propertyId': ?propertyId,
        },
      );
      if (body is Map && body['success'] == true) return true;
      return false;
    } catch (_) {
      return false;
    }
  }

  Future<List<Map<String, dynamic>>> getNigerianBanks() async {
    final dynamic body = await _client.get('/api/banks');
    final List<dynamic> raw = body is Map
        ? (body['banks'] as List<dynamic>? ?? <dynamic>[])
        : <dynamic>[];
    return raw
        .whereType<Map>()
        .map((Map e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<Map<String, dynamic>> resolveBankAccount({
    required String bankCode,
    required String accountNumber,
  }) async {
    final Map<String, dynamic> reqBody = <String, dynamic>{
      'bankCode': bankCode,
      'accountNumber': accountNumber,
      'bank_code': bankCode,
      'account_number': accountNumber,
    };

    // 1. Primary endpoint: /api/bank-accounts/resolve
    try {
      final dynamic body = await _client.post(
        '/api/bank-accounts/resolve',
        body: reqBody,
      );
      if (body is Map<String, dynamic> && body.containsKey('resolved')) {
        return body;
      }
    } on ApiException catch (err) {
      if (err.body is Map<String, dynamic> &&
          (err.body as Map<String, dynamic>).containsKey('resolved')) {
        return err.body as Map<String, dynamic>;
      }
      if (err.body is Map && (err.body as Map).containsKey('resolved')) {
        return Map<String, dynamic>.from(err.body as Map);
      }
    } catch (_) {
      // Fall through to alternative endpoints
    }

    // 2. Alternative endpoint: /api/banks/resolve (POST)
    try {
      final dynamic body = await _client.post(
        '/api/banks/resolve',
        body: reqBody,
      );
      if (body is Map<String, dynamic> && body.containsKey('resolved')) {
        return body;
      }
    } catch (_) {}

    // 3. Alternative endpoint: /api/banks/resolve (GET)
    try {
      final dynamic body = await _client.get(
        '/api/banks/resolve',
        query: <String, String>{
          'account_number': accountNumber,
          'bank_code': bankCode,
        },
      );
      if (body is Map<String, dynamic> && body.containsKey('resolved')) {
        return body;
      }
    } catch (_) {}

    // 4. Production edge fallback (https://ilestays.ng) if current origin returned 404
    try {
      final Uri edgeUri = Uri.parse('https://ilestays.ng/api/bank-accounts/resolve');
      final http.Response res = await http.post(
        edgeUri,
        headers: <String, String>{'Content-Type': 'application/json'},
        body: jsonEncode(reqBody),
      ).timeout(const Duration(seconds: 15));
      if (res.statusCode == 200 || res.statusCode == 422) {
        final dynamic decoded = jsonDecode(res.body);
        if (decoded is Map<String, dynamic>) return decoded;
      }
    } catch (_) {}

    return <String, dynamic>{
      'resolved': false,
      'error': 'Could not verify bank account. Please check your bank and account number.',
    };
  }

  Future<List<Map<String, dynamic>>> getHostPayouts() async {
    final dynamic body = await _client.get('/api/host/payouts');
    final List<dynamic> raw = body is Map
        ? (body['payouts'] as List<dynamic>? ?? <dynamic>[])
        : <dynamic>[];
    return raw
        .whereType<Map>()
        .map((Map e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<Map<String, dynamic>> archiveHostProperty(
    String id, {
    bool confirm = false,
  }) async {
    return deleteHostProperty(id, confirm: confirm, mode: 'archive');
  }

  Future<Map<String, dynamic>> deleteHostProperty(
    String id, {
    bool confirm = false,
    String mode = 'delete',
  }) async {
    final String qs = confirm ? '?confirm=true&mode=$mode' : '?mode=$mode';
    final dynamic body = await _client.delete('/api/host/properties/$id$qs');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> reorderHostPropertyMedia({
    required String propertyId,
    required List<String> orderedImageIds,
    String? coverImageId,
  }) async {
    final dynamic body = await _client.put(
      '/api/host/properties/$propertyId/media-order',
      body: <String, dynamic>{
        'orderedImageIds': orderedImageIds,
        'coverImageId': ?coverImageId,
      },
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<List<Map<String, dynamic>>> getHostBookings() async {
    final dynamic body = await _client.get('/api/host/bookings');
    if (body is Map && body['bookings'] is List) {
      return (body['bookings'] as List)
          .whereType<Map>()
          .map((Map e) => Map<String, dynamic>.from(e))
          .toList();
    }
    return <Map<String, dynamic>>[];
  }

  Future<Map<String, dynamic>> acceptHostBooking(String bookingId) async {
    final dynamic body = await _client.post('/api/bookings/$bookingId/accept');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> declineHostBooking(String bookingId) async {
    final dynamic body = await _client.post('/api/bookings/$bookingId/decline');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> getHostPropertyAvailability(String propertyId) async {
    final dynamic body =
        await _client.get('/api/host/properties/$propertyId/availability');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> blockHostPropertyDates({
    required String propertyId,
    required String startDate,
    required String endDate,
    String? notes,
  }) async {
    final dynamic body = await _client.post(
      '/api/host/properties/$propertyId/availability/block',
      body: <String, dynamic>{
        'startDate': startDate,
        'endDate': endDate,
        'notes': ?notes,
      },
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> unblockHostPropertyDates({
    required String propertyId,
    required String blockId,
  }) async {
    final dynamic body = await _client.delete(
      '/api/host/properties/$propertyId/availability/block/$blockId',
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> listHostPromotions(String propertyId) async {
    final dynamic body =
        await _client.get('/api/host/properties/$propertyId/promotions');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> createHostPromotion({
    required String propertyId,
    required Map<String, dynamic> data,
  }) async {
    final dynamic body = await _client.post(
      '/api/host/properties/$propertyId/promotions',
      body: data,
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateHostPromotion({
    required String propertyId,
    required String promotionId,
    required Map<String, dynamic> data,
  }) async {
    final dynamic body = await _client.put(
      '/api/host/properties/$propertyId/promotions/$promotionId',
      body: data,
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> pauseHostPromotion({
    required String propertyId,
    required String promotionId,
  }) async {
    final dynamic body = await _client.post(
      '/api/host/properties/$propertyId/promotions/$promotionId/pause',
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> resumeHostPromotion({
    required String propertyId,
    required String promotionId,
  }) async {
    final dynamic body = await _client.post(
      '/api/host/properties/$propertyId/promotions/$promotionId/resume',
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> deleteHostPromotion({
    required String propertyId,
    required String promotionId,
  }) async {
    final dynamic body = await _client.delete(
      '/api/host/properties/$propertyId/promotions/$promotionId',
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> previewHostPromotion({
    required String propertyId,
    required Map<String, dynamic> data,
  }) async {
    final dynamic body = await _client.post(
      '/api/host/properties/$propertyId/promotions/preview',
      body: data,
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> quoteStay({
    required String propertyId,
    required String checkIn,
    required String checkOut,
    int? guestCount,
  }) async {
    final Map<String, String> q = <String, String>{
      'propertyId': propertyId,
      'checkIn': checkIn,
      'checkOut': checkOut,
    };
    if (guestCount != null) q['guestCount'] = '$guestCount';
    final String qs = q.entries
        .map((MapEntry<String, String> e) =>
            '${Uri.encodeQueryComponent(e.key)}=${Uri.encodeQueryComponent(e.value)}')
        .join('&');
    final dynamic body = await _client.get('/api/bookings/quote?$qs');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> getHostPayoutAccount() async {
    final dynamic body = await _client.get('/api/host/payout-account');
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateHostPayoutAccount({
    required String bankCode,
    required String accountNumber,
  }) async {
    final dynamic body = await _client.put(
      '/api/host/payout-account',
      body: <String, dynamic>{
        'bankCode': bankCode,
        'accountNumber': accountNumber,
      },
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  /// Authoritative guest refund estimate from backend (REF-C). Not a completed refund.
  Future<Map<String, dynamic>> getRefundEstimate({
    required String bookingId,
    String? accessToken,
  }) async {
    final String q = (accessToken != null && accessToken.isNotEmpty)
        ? '?accessToken=${Uri.encodeQueryComponent(accessToken)}'
        : '';
    final dynamic body = await _client.get(
      '/api/bookings/$bookingId/refund-estimate$q',
      accessToken: accessToken,
    );
    if (body is Map && body['estimate'] is Map) {
      return Map<String, dynamic>.from(body['estimate'] as Map);
    }
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  /// Guest cancel unpaid holds — CONFIRMED → REFUND_REQUIRED (admin only).
  Future<IleBooking> cancelBooking({
    required String bookingId,
    String? accessToken,
    String? reason,
  }) async {
    final dynamic body = await _client.post(
      '/api/bookings/$bookingId/cancel',
      body: <String, dynamic>{
        if (accessToken != null && accessToken.isNotEmpty)
          'accessToken': accessToken,
        if (reason != null && reason.isNotEmpty) 'reason': reason,
      },
      accessToken: accessToken,
    );
    return _bookingFromEnvelope(body, fallbackAccessToken: accessToken);
  }

  /// Similar stays after decline/expire. Never auto-books or charges.
  Future<Map<String, dynamic>> getSimilarProperties(
    String bookingId, {
    int limit = 8,
  }) async {
    final dynamic body = await _client.get(
      '/api/bookings/$bookingId/similar?limit=$limit',
    );
    if (body is Map) return Map<String, dynamic>.from(body);
    return <String, dynamic>{'properties': <dynamic>[], 'autoBook': false};
  }

  Future<Map<String, dynamic>?> getCurrentUser() async {
    final String? token = await _client.getToken();
    if (token == null || token.isEmpty) {
      return null;
    }
    try {
      final dynamic body = await _client.get('/api/auth/me');
      if (body is Map && body['user'] is Map<String, dynamic>) {
        return body['user'] as Map<String, dynamic>;
      }
      if (body is Map && body['user'] is Map) {
        return Map<String, dynamic>.from(body['user'] as Map);
      }
      return null;
    } on ApiException catch (err) {
      if (err.statusCode == 401) {
        // Only clear token after ApiClient's single-flight refresh already failed
        await _client.setToken(null);
        return null;
      }
      rethrow;
    }
  }

  Future<Map<String, dynamic>> registerGuest({
    required String firstName,
    required String lastName,
    required String email,
    required String password,
    String? phone,
    bool acceptedTerms = false,
    List<Map<String, String>>? acceptedPolicies,
  }) async {
    final dynamic body = await _client.post(
      '/api/auth/register',
      body: <String, dynamic>{
        'firstName': firstName,
        'lastName': lastName,
        'email': email,
        'password': password,
        if (phone != null && phone.isNotEmpty) 'phone': phone,
        'acceptedTerms': acceptedTerms,
        ...acceptedPolicies == null
            ? const <String, dynamic>{}
            : <String, dynamic>{'acceptedPolicies': acceptedPolicies},
        'acceptanceSource': 'mobile_register',
        'acceptanceChannel': 'mobile',
      },
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<Map<String, dynamic>> registerOwner({
    required String firstName,
    required String lastName,
    required String email,
    required String password,
    String? phone,
    String? hostType,
    String? companyName,
    String? operatingCity,
    bool acceptedTerms = false,
    List<Map<String, String>>? acceptedPolicies,
  }) async {
    final dynamic body = await _client.post(
      '/api/auth/register-owner',
      body: <String, dynamic>{
        'firstName': firstName,
        'lastName': lastName,
        'email': email,
        'password': password,
        if (phone != null && phone.isNotEmpty) 'phone': phone,
        if (hostType != null && hostType.isNotEmpty) 'hostType': hostType,
        if (companyName != null && companyName.isNotEmpty)
          'companyName': companyName,
        if (operatingCity != null && operatingCity.isNotEmpty)
          'operatingCity': operatingCity,
        'acceptedTerms': acceptedTerms,
        ...acceptedPolicies == null
            ? const <String, dynamic>{}
            : <String, dynamic>{'acceptedPolicies': acceptedPolicies},
        'acceptanceSource': 'mobile_register',
        'acceptanceChannel': 'mobile',
      },
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<Map<String, dynamic>> login({
    required String email,
    required String password,
  }) async {
    final dynamic body = await _client.post(
      '/api/auth/login',
      body: <String, dynamic>{'email': email, 'password': password},
    );
    if (body is Map && body['token'] is String) {
      await _client.setToken(body['token'] as String);
    }
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<Map<String, dynamic>> verifyEmail({
    required String email,
    required String code,
  }) async {
    final dynamic body = await _client.post(
      '/api/auth/verify-email',
      body: <String, dynamic>{'email': email, 'code': code},
    );
    if (body is Map && body['token'] is String) {
      await _client.setToken(body['token'] as String);
    }
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<Map<String, dynamic>> resendEmailOtp({required String email}) async {
    final dynamic body = await _client.post(
      '/api/auth/resend-email-otp',
      body: <String, dynamic>{'email': email},
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<Map<String, dynamic>> forgotPassword({required String email}) async {
    final dynamic body = await _client.post(
      '/api/auth/forgot-password',
      body: <String, dynamic>{'email': email},
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<Map<String, dynamic>> resetPassword({
    required String token,
    required String password,
  }) async {
    final dynamic body = await _client.post(
      '/api/auth/reset-password',
      body: <String, dynamic>{'token': token, 'password': password},
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<Map<String, dynamic>> updateProfile({
    String? firstName,
    String? lastName,
    String? phone,
  }) async {
    final dynamic body = await _client.patch(
      '/api/auth/profile',
      body: <String, dynamic>{
        'firstName': ?firstName,
        'lastName': ?lastName,
        'phone': ?phone,
      },
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<void> logout() async {
    try {
      await _client.post('/api/auth/logout');
    } catch (_) {
      // Local session clear still proceeds.
    }
    await _client.setToken(null);
  }

  Future<Map<String, dynamic>> getNotifications({
    int limit = 30,
    bool unreadOnly = false,
    String? category,
  }) async {
    final dynamic body = await _client.get(
      '/api/notifications',
      query: <String, String>{
        'limit': '$limit',
        if (unreadOnly) 'unreadOnly': 'true',
        if (category != null && category.isNotEmpty && category != 'all')
          'category': category,
      },
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{
            'notifications': <dynamic>[],
            'unreadCount': 0,
          };
  }

  Future<void> markNotificationRead(String id) async {
    await _client.post('/api/notifications/$id/read');
  }

  Future<void> markAllNotificationsRead() async {
    await _client.post('/api/notifications/read-all');
  }

  Future<void> registerDeviceToken({
    required String token,
    required String platform,
    String provider = 'fcm',
    String? appVersion,
  }) async {
    await _client.post(
      '/api/notifications/devices',
      body: <String, dynamic>{
        'token': token,
        'platform': platform,
        'provider': provider,
        'appVersion': ?appVersion,
      },
    );
  }

  Future<void> revokeDeviceToken(String token) async {
    await _client.delete(
      '/api/notifications/devices',
      body: <String, dynamic>{'token': token},
    );
  }

  Future<Map<String, dynamic>> getNotificationPreferences() async {
    final dynamic body = await _client.get('/api/notifications/preferences');
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'preferences': <dynamic>[]};
  }

  Future<Map<String, dynamic>> updateNotificationPreference({
    required String category,
    bool? emailEnabled,
    bool? smsEnabled,
    bool? pushEnabled,
    bool? inboxEnabled,
  }) async {
    final dynamic body = await _client.patch(
      '/api/notifications/preferences',
      body: <String, dynamic>{
        'category': category,
        'emailEnabled': ?emailEnabled,
        'smsEnabled': ?smsEnabled,
        'pushEnabled': ?pushEnabled,
        'inboxEnabled': ?inboxEnabled,
      },
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<Map<String, dynamic>> updateNotificationSettings(
    Map<String, dynamic> patch,
  ) async {
    final dynamic body = await _client.patch(
      '/api/notifications/settings',
      body: patch,
    );
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'success': true};
  }

  Future<Map<String, dynamic>> listNotificationDevices() async {
    final dynamic body = await _client.get('/api/notifications/devices');
    return body is Map<String, dynamic>
        ? body
        : <String, dynamic>{'devices': <dynamic>[]};
  }

  /// Paystack init — only valid when booking status is PAYMENT_PENDING.
  Future<Map<String, dynamic>> initializePayment({
    required String bookingId,
    String? accessToken,
  }) async {
    final dynamic body = await _client.post(
      '/api/payments/initialize',
      body: <String, dynamic>{
        'bookingId': bookingId,
        if (accessToken != null && accessToken.isNotEmpty)
          'accessToken': accessToken,
      },
      accessToken: accessToken,
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{'error': 'Unexpected payment response'};
  }

  /// Authoritative verify — never trust client callback alone.
  Future<Map<String, dynamic>> verifyPayment(String reference) async {
    final dynamic body = await _client.get(
      '/api/payments/verify/${Uri.encodeComponent(reference)}',
    );
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{
      'verified': false,
      'error': 'Unexpected verify response',
    };
  }

  IleBooking _bookingFromEnvelope(dynamic body, {String? fallbackAccessToken}) {
    if (body is! Map) {
      return IleBooking.fromJson(<String, dynamic>{});
    }
    final Map<String, dynamic> root = Map<String, dynamic>.from(body);
    final Map<String, dynamic> bookingJson = root['booking'] is Map
        ? Map<String, dynamic>.from(root['booking'] as Map)
        : Map<String, dynamic>.from(root);
    if (root['timers'] is Map && bookingJson['timers'] == null) {
      bookingJson['timers'] = root['timers'];
    }
    if (root['recovery'] is Map) {
      final Map<String, dynamic> recovery =
          Map<String, dynamic>.from(root['recovery'] as Map);
      bookingJson['recovery'] = recovery;
      if (recovery['canConfirmCheckIn'] is bool) {
        bookingJson['canConfirmCheckIn'] = recovery['canConfirmCheckIn'];
      }
      if (recovery['guestCheckInConfirmedAt'] != null) {
        bookingJson['guestCheckInConfirmedAt'] =
            recovery['guestCheckInConfirmedAt'];
      }
    }
    if (root['guestCheckInConfirmedAt'] != null) {
      bookingJson['guestCheckInConfirmedAt'] = root['guestCheckInConfirmedAt'];
    }
    if (root['property'] is Map) {
      bookingJson['property'] = root['property'];
    }
    if (root['accessToken'] is String &&
        (bookingJson['accessToken'] == null ||
            (bookingJson['accessToken'] as String).isEmpty)) {
      bookingJson['accessToken'] = root['accessToken'];
    }
    if (fallbackAccessToken != null &&
        fallbackAccessToken.isNotEmpty &&
        (bookingJson['accessToken'] == null ||
            (bookingJson['accessToken'] as String).isEmpty)) {
      bookingJson['accessToken'] = fallbackAccessToken;
    }
    return IleBooking.fromJson(bookingJson);
  }
}
