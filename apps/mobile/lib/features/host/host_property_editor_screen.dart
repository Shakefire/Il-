import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/models/apartment_types.dart';
import '../../core/models/location_normalizer.dart';
import '../../core/constants/app_routes.dart';
import '../../core/host_messages.dart';
import '../../core/models/location_result.dart';
import '../../core/uploads/durable_upload_queue.dart';
import '../../core/utils/formatters.dart';
import '../../core/utils/media_url.dart';
import '../../core/validation/kyc_validators.dart';
import '../../shared/widgets/ile_button.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import '../../shared/widgets/location_autocomplete_sheet.dart';
import 'host_chrome.dart';

/// Guided 8-step create / edit listing wizard with validation,
/// custom amenities, custom house rules, media management, and draft saving.
class HostPropertyEditorScreen extends StatefulWidget {
  const HostPropertyEditorScreen({
    super.key,
    this.propertyId,
  });

  final String? propertyId;

  @override
  State<HostPropertyEditorScreen> createState() =>
      _HostPropertyEditorScreenState();
}

class _HostPropertyEditorScreenState extends State<HostPropertyEditorScreen> {
  bool _loading = false;
  bool _loadFailed = false;
  bool _saving = false;
  String? _error;
  String? _notice;
  int _step = 0;
  String? _createdId;
  VoidCallback? _queueListener;
  DurableUploadQueue? _boundQueue;
  final Set<String> _deletedUrls = <String>{};

  // KYC status check
  bool _kycChecked = false;
  bool _isKycApproved = true;
  String _kycStatus = 'PENDING';

  // Step 0: Basic info
  final TextEditingController _titleCtrl = TextEditingController();
  final TextEditingController _descriptionCtrl = TextEditingController();
  final TextEditingController _taglineCtrl = TextEditingController();
  String _propertyType = 'STANDARD_FLAT';
  String _spaceType = 'Entire place';

  // Step 1: Location
  final TextEditingController _addressCtrl = TextEditingController();
  final TextEditingController _unitCtrl = TextEditingController();
  final TextEditingController _cityCtrl = TextEditingController(text: 'Abuja');
  final TextEditingController _neighborhoodCtrl = TextEditingController();
  final TextEditingController _stateCtrl = TextEditingController(text: 'FCT');
  final String _country = 'Nigeria';
  double? _latitude;
  double? _longitude;
  String? _addressValidationError;

  // Step 2: Details & specs
  int _bedrooms = 1;
  double _bathrooms = 1.0;
  int _beds = 1;
  int _maxGuests = 2;
  String _powerType = 'Solar + Inverter';
  final TextEditingController _powerDescriptionCtrl = TextEditingController();

  // Step 3: Amenities
  final Set<String> _amenities = <String>{};
  final List<String> _customAmenities = <String>[];
  final TextEditingController _customAmenityCtrl = TextEditingController();

  // Step 4: House rules & arrival
  bool _petsAllowed = false;
  bool _smokingAllowed = false;
  bool _partiesAllowed = false;
  String _quietHours = '10:00 PM – 7:00 AM';
  String _checkInTime = '2:00 PM';
  String _checkOutTime = '11:00 AM';
  final TextEditingController _cautionFeeCtrl = TextEditingController(text: '0');
  final TextEditingController _checkInInstructionsCtrl = TextEditingController();
  final List<String> _customRules = <String>[];
  final TextEditingController _customRuleCtrl = TextEditingController();

  // Step 5: Pricing & availability
  final TextEditingController _priceCtrl = TextEditingController(text: '50000');
  int _minNights = 1;
  String _cancellationPolicy = 'MODERATE';

  // Step 6: Photos & videos
  List<Map<String, dynamic>> _media = <Map<String, dynamic>>[];
  List<String> _imageUrls = <String>[];
  String? _coverUrl;
  bool _uploadingMedia = false;
  String? _uploadError;

  // Listing state
  String _status = 'DRAFT';

  static const int _totalSteps = 8;
  static const List<String> _stepTitles = <String>[
    'Basic info',
    'Location',
    'Details & specs',
    'Amenities',
    'House rules',
    'Pricing',
    'Photos & video',
    'Review & save',
  ];

  static const List<String> _spaceTypes = <String>[
    'Entire place',
    'Private room',
    'Shared room',
  ];

  static const List<String> _powerTypes = <String>[
    'Solar + Inverter',
    '24/7 Dedicated Generator',
    'Inverter Only',
    'Central Estate Generator',
    'Grid / NEPA Only',
  ];

  String get _safePropertyType => resolveApartmentTypeCode(_propertyType);

  String get _safeSpaceType =>
      _spaceTypes.contains(_spaceType) ? _spaceType : _spaceTypes.first;

  String get _safePowerType =>
      _powerTypes.contains(_powerType) ? _powerType : _powerTypes.first;

  String get _safeCancellationPolicy {
    final String upper = _cancellationPolicy.toUpperCase();
    if (upper == 'FLEXIBLE' || upper == 'FLEXIBLE_48H') return 'FLEXIBLE_48H';
    if (upper == 'MODERATE' || upper == 'MODERATE_5D') return 'MODERATE_5D';
    if (upper == 'STRICT' || upper == 'FIRM') return 'STRICT';
    return 'FLEXIBLE_48H';
  }

  static const Map<String, List<String>> _standardAmenitiesByCategory =
      <String, List<String>>{
    'Power & Utilities': <String>[
      'Backup Generator',
      'Solar Power',
      'Inverter Power',
      '24/7 Electricity',
      'Water Heater',
      'Borehole Water',
    ],
    'Comfort & Living': <String>[
      'Air Conditioning',
      'High-Speed WiFi',
      'Dedicated Workspace',
      'Smart TV / DSTV',
      'Fully Equipped Kitchen',
      'Washing Machine',
    ],
    'Safety & Security': <String>[
      'Gated Estate / Security',
      'CCTV on Premises',
      'Smoke Alarm',
      'Fire Extinguisher',
      'First Aid Kit',
      'Free Parking on Premises',
    ],
  };

  bool get _isEdit =>
      (widget.propertyId != null && widget.propertyId!.isNotEmpty) ||
      (_createdId != null && _createdId!.isNotEmpty);

  String? get _effectiveId => widget.propertyId?.isNotEmpty == true
      ? widget.propertyId
      : _createdId;

  @override
  void initState() {
    super.initState();
    _checkKycAndLoad();
  }

  @override
  void dispose() {
    if (_queueListener != null && _boundQueue != null) {
      _boundQueue!.removeListener(_queueListener!);
    }
    _titleCtrl.dispose();
    _descriptionCtrl.dispose();
    _taglineCtrl.dispose();
    _addressCtrl.dispose();
    _unitCtrl.dispose();
    _cityCtrl.dispose();
    _neighborhoodCtrl.dispose();
    _stateCtrl.dispose();
    _powerDescriptionCtrl.dispose();
    _customAmenityCtrl.dispose();
    _cautionFeeCtrl.dispose();
    _checkInInstructionsCtrl.dispose();
    _customRuleCtrl.dispose();
    _priceCtrl.dispose();
    super.dispose();
  }

  Future<void> _checkKycAndLoad() async {
    setState(() {
      _loading = true;
      _loadFailed = false;
      _error = null;
    });

    final IleApi api = context.read<IleApi>();

    try {
      // 1. Check KYC verification status
      final Map<String, dynamic> kyc = await api.getHostOnboardingStatus();
      final String vStatus =
          (kyc['verificationStatus'] ?? 'PENDING').toString().toUpperCase();
      final bool approved =
          vStatus == 'APPROVED' || kyc['isVerified'] == true;

      _kycStatus = vStatus;
      _isKycApproved = approved;
      _kycChecked = true;

      // If this is an existing listing, load it regardless of current KYC (to allow viewing/editing drafts)
      if (widget.propertyId != null && widget.propertyId!.isNotEmpty) {
        await _loadProperty(widget.propertyId!);
      }
    } on ApiException catch (err) {
      if (mounted) {
        setState(() {
          _error = err.message;
          _loadFailed = widget.propertyId != null && widget.propertyId!.isNotEmpty;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'We couldn\'t load this listing right now. Please try again.';
          _loadFailed = widget.propertyId != null && widget.propertyId!.isNotEmpty;
        });
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _loadProperty(String propId) async {
    try {
      final Map<String, dynamic> res =
          await context.read<IleApi>().getHostProperty(propId);
      final Map<String, dynamic> prop = res['property'] is Map
          ? Map<String, dynamic>.from(res['property'] as Map)
          : res;

      if (!mounted) return;

      // Basics
      _titleCtrl.text = prop['title']?.toString() ?? '';
      _descriptionCtrl.text = prop['description']?.toString() ?? '';
      _propertyType = resolveApartmentTypeCode(prop['propertyType']?.toString());
      _spaceType = prop['spaceType']?.toString() ?? 'Entire place';
      _status = prop['status']?.toString() ?? 'DRAFT';

      // Location
      _cityCtrl.text = prop['city']?.toString() ?? 'Abuja';
      _neighborhoodCtrl.text = prop['neighborhood']?.toString() ?? '';
      _stateCtrl.text = prop['state']?.toString() ?? 'FCT';
      _latitude = (prop['latitude'] as num?)?.toDouble();
      _longitude = (prop['longitude'] as num?)?.toDouble();

      final dynamic private = prop['privateDetails'] ?? prop['private'];
      if (private is Map) {
        _addressCtrl.text =
            private['exactAddress']?.toString() ?? _addressCtrl.text;
        _unitCtrl.text = private['unitNumber']?.toString() ?? '';
        _checkInInstructionsCtrl.text =
            private['checkInInstructions']?.toString() ?? '';
      } else {
        _addressCtrl.text = prop['exactAddress']?.toString() ?? '';
        _unitCtrl.text = prop['unitNumber']?.toString() ?? '';
        _checkInInstructionsCtrl.text =
            prop['checkInInstructions']?.toString() ?? '';
      }

      // Specs
      _bedrooms = ((prop['bedrooms'] as num?) ?? 1).toInt();
      _bathrooms = ((prop['bathrooms'] as num?) ?? 1.0).toDouble();
      _beds = ((prop['beds'] as num?) ?? 1).toInt();
      _maxGuests = ((prop['maxGuests'] as num?) ?? 2).toInt();
      _minNights = ((prop['minimumNights'] as num?) ?? 1).toInt();
      _powerType = prop['powerType']?.toString() ?? 'Solar + Inverter';
      _powerDescriptionCtrl.text =
          prop['powerDescription']?.toString() ?? '';

      // Amenities
      final List<dynamic> amenityRaw =
          (prop['amenities'] as List<dynamic>?) ?? <dynamic>[];
      final Set<String> allStandard = _standardAmenitiesByCategory.values
          .expand((List<String> list) => list)
          .toSet();

      _amenities.clear();
      _customAmenities.clear();

      for (final dynamic item in amenityRaw) {
        final String name = item is Map
            ? (item['name']?.toString() ?? '')
            : item.toString();
        if (name.isEmpty) continue;
        _amenities.add(name);
        if (!allStandard.contains(name)) {
          _customAmenities.add(name);
        }
      }

      // Rules & things to know
      final dynamic things = prop['thingsToKnow'];
      if (things is Map) {
        _petsAllowed = things['petsAllowed'] == true;
        _smokingAllowed = things['smokingAllowed'] == true;
        _partiesAllowed = things['partiesAllowed'] == true;
        _quietHours =
            things['quietHours']?.toString() ?? '10:00 PM – 7:00 AM';
        _checkInTime = things['checkInAfter']?.toString() ?? '2:00 PM';
        _checkOutTime = things['checkOutBefore']?.toString() ?? '11:00 AM';
        _cautionFeeCtrl.text =
            ((things['cautionFeeNgn'] as num?) ?? 0).toInt().toString();
        _cancellationPolicy =
            things['cancellationPolicy']?.toString() ?? 'MODERATE';

        final dynamic customR = things['customRules'];
        if (customR is List) {
          _customRules.clear();
          for (final dynamic r in customR) {
            if (r != null && r.toString().trim().isNotEmpty) {
              _customRules.add(r.toString().trim());
            }
          }
        }
      }

      // Pricing
      _priceCtrl.text = ((prop['hostBasePrice'] as num?) ??
              (prop['pricePerNight'] as num?) ??
              50000)
          .toInt()
          .toString();

      // Media
      _coverUrl = (prop['coverImage'] ?? res['coverImage'])?.toString();
      final List<dynamic> mediaRaw = (res['media'] as List<dynamic>?) ??
          (prop['media'] as List<dynamic>?) ??
          <dynamic>[];
      final List<dynamic> urlsRaw = (res['images'] as List<dynamic>?) ??
          (prop['images'] as List<dynamic>?) ??
          <dynamic>[];

      _media = mediaRaw
          .whereType<Map>()
          .map((Map e) => Map<String, dynamic>.from(e))
          .toList();
      _imageUrls = urlsRaw.map((dynamic e) => e.toString()).toList();
      if (_imageUrls.isEmpty && _media.isNotEmpty) {
        _imageUrls = _media
            .map((Map<String, dynamic> m) => m['url']?.toString() ?? '')
            .where((String u) => u.isNotEmpty)
            .toList();
      }
      if ((_coverUrl == null ||
              _coverUrl!.isEmpty ||
              _coverUrl!.contains('placeholder')) &&
          _imageUrls.isNotEmpty) {
        _coverUrl = _imageUrls.first;
      }
    } on ApiException catch (err) {
      if (mounted) {
        setState(() {
          _error = err.message;
          _loadFailed = true;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'We couldn\'t load this listing right now. Please try again.';
          _loadFailed = true;
        });
      }
    }
  }

  Map<String, dynamic> _buildPayload() {
    final int hostRate = int.tryParse(_priceCtrl.text.trim()) ?? 50000;
    final int cautionFee =
        int.tryParse(_cautionFeeCtrl.text.trim()) ?? 0;

    final Map<String, dynamic> thingsToKnow = <String, dynamic>{
      'petsAllowed': _petsAllowed,
      'smokingAllowed': _smokingAllowed,
      'partiesAllowed': _partiesAllowed,
      'quietHours': _quietHours,
      'checkInAfter': _checkInTime,
      'checkOutBefore': _checkOutTime,
      'cautionFeeNgn': cautionFee,
      'cancellationPolicy': _cancellationPolicy,
      'customRules': _customRules,
    };

    final List<String> effectiveImages = _imageUrls.isNotEmpty
        ? _imageUrls
        : _media
            .map((Map<String, dynamic> m) => m['url']?.toString() ?? '')
            .where((String u) => u.isNotEmpty)
            .toList();

    return <String, dynamic>{
      'title': _titleCtrl.text.trim().isEmpty
          ? 'Untitled Listing'
          : _titleCtrl.text.trim(),
      'description': _descriptionCtrl.text.trim(),
      'propertyType': _propertyType,
      'spaceType': _spaceType,
      'city': _cityCtrl.text.trim().isEmpty ? 'Abuja' : _cityCtrl.text.trim(),
      'neighborhood': _neighborhoodCtrl.text.trim(),
      'state': _stateCtrl.text.trim().isEmpty ? 'FCT' : _stateCtrl.text.trim(),
      'exactAddress': _addressCtrl.text.trim(),
      if (_unitCtrl.text.trim().isNotEmpty)
        'unitNumber': _unitCtrl.text.trim(),
      if (_latitude != null && _longitude != null) ...<String, dynamic>{
        'latitude': _latitude,
        'longitude': _longitude,
      },
      'bedrooms': _bedrooms,
      'bathrooms': _bathrooms,
      'beds': _beds,
      'maxGuests': _maxGuests,
      'minimumNights': _minNights,
      'powerType': _powerType,
      if (_powerDescriptionCtrl.text.trim().isNotEmpty)
        'powerDescription': _powerDescriptionCtrl.text.trim(),
      'hostBasePrice': hostRate,
      'pricePerNight': (hostRate * 1.10).round(),
      'amenities': _amenities.toList(),
      'checkInInstructions': _checkInInstructionsCtrl.text.trim(),
      'checkInTime': _checkInTime,
      'checkOutTime': _checkOutTime,
      'thingsToKnow': thingsToKnow,
      if (effectiveImages.isNotEmpty) 'images': effectiveImages,
      if (_coverUrl != null && _coverUrl!.isNotEmpty)
        'coverImage': _coverUrl,
    };
  }

  /// Saves the current form data as a draft.
  /// If [advance] is true, moves to the next step.
  Future<bool> _saveDraft({bool advance = true}) async {
    setState(() {
      _saving = true;
      _notice = null;
      _error = null;
    });

    try {
      final IleApi api = context.read<IleApi>();
      final Map<String, dynamic> payload = _buildPayload();

      if (_isEdit && _effectiveId != null) {
        await api.updateHostProperty(_effectiveId!, payload);
        setState(() {
          _notice = 'Draft updated successfully.';
        });
      } else {
        final Map<String, dynamic> created =
            await api.createHostProperty(payload);
        final String? id = created['id']?.toString() ??
            (created['property'] is Map
                ? created['property']['id']?.toString()
                : null);
        setState(() {
          _createdId = id;
          _status = 'DRAFT';
          _notice = 'Draft created.';
        });
      }

      if (advance && _step < _totalSteps - 1) {
        setState(() => _step += 1);
      }
      return true;
    } on ApiException catch (err) {
      if (err.isForbidden) {
        setState(() => _error = err.message);
      } else if (err.isAuthRequired) {
        setState(() => _error =
            'Your session expired while saving. Stay on this screen, sign in again if asked, then tap Save draft — your form data is still here.');
      } else {
        setState(() => _error = err.message);
      }
      return false;
    } catch (err) {
      setState(() => _error = err.toString());
      return false;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  /// Client-side validation before publication (aligned with backend publish checks).
  List<String> _validateForPublish() {
    final List<String> issues = <String>[];

    final String title = _titleCtrl.text.trim();
    if (title.length < 3 || title == 'Untitled Listing') {
      issues.add('Property title (at least 3 characters).');
    }

    final String desc = _descriptionCtrl.text.trim();
    if (desc.length < 15) {
      issues.add('Property description (at least 15 characters).');
    }

    if (_propertyType.trim().isEmpty) {
      issues.add('Property type is required.');
    }

    final String address = _addressCtrl.text.trim();
    if (address.length < 5 || looksLikeCoordinates(address)) {
      issues.add('Exact private address (for confirmed guests).');
    } else {
      final String? addrErr = KycValidators.validateResidentialAddress(address);
      if (addrErr != null) {
        issues.add('Address: $addrErr');
      }
    }

    if (_cityCtrl.text.trim().isEmpty || _neighborhoodCtrl.text.trim().isEmpty) {
      issues.add('City and neighborhood location.');
    }
    if (_unitCtrl.text.trim().isEmpty) {
      issues.add('Unit / flat number is required.');
    }
    if (_latitude == null || _longitude == null) {
      issues.add('Geographic coordinates — pick an address from search.');
    }
    if (_checkInTime.trim().isEmpty) {
      issues.add('Check-in time is required.');
    }
    if (_checkOutTime.trim().isEmpty) {
      issues.add('Check-out time is required.');
    }

    final int rate = int.tryParse(_priceCtrl.text.trim()) ?? 0;
    if (rate <= 0) {
      issues.add('Price per night (must be greater than ₦0).');
    }

    if (_media.isEmpty && _imageUrls.isEmpty) {
      issues.add('At least one property photo.');
    }

    final String? propId = _effectiveId;
    if (propId != null) {
      final DurableUploadQueue queue = context.read<DurableUploadQueue>();
      final String? uploadBlock = queue.publishBlockReason(propId);
      if (uploadBlock != null) {
        issues.add(uploadBlock);
      }
    }

    return issues;
  }

  Future<void> _publishListing() async {
    final List<String> clientErrors = _validateForPublish();
    if (clientErrors.isNotEmpty) {
      setState(() {
        _error = 'Please resolve the following before publishing:\n• ${clientErrors.join('\n• ')}';
      });
      return;
    }

    // Save latest changes first
    final bool saved = await _saveDraft(advance: false);
    if (!saved || _effectiveId == null) return;
    if (!mounted) return;

    setState(() {
      _saving = true;
      _error = null;
      _notice = null;
    });

    try {
      final IleApi api = context.read<IleApi>();
      await api.publishHostProperty(_effectiveId!);

      if (!mounted) return;
      setState(() {
        _status = 'PUBLISHED';
        _notice = 'Listing successfully published to Ilé.';
      });

      _showPublishSuccessDialog();
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() => _error = err.message);
    } catch (err) {
      if (!mounted) return;
      setState(() => _error = err.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _showPublishSuccessDialog() {
    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (BuildContext ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Row(
          children: const <Widget>[
            Icon(Icons.check_circle_rounded, color: AppColors.emerald, size: 28),
            SizedBox(width: 8),
            Text('Listing Live!'),
          ],
        ),
        content: Text(
          'Your property "${_titleCtrl.text.trim()}" is now published and bookable by guests on the Ilé marketplace.',
          style: AppTypography.body,
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () {
              Navigator.of(ctx).pop();
              context.pop();
            },
            child: const Text('Back to properties'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.brandPrimary,
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(8),
              ),
            ),
            onPressed: () {
              Navigator.of(ctx).pop();
              if (_effectiveId != null) {
                context.push(AppRoutes.propertyDetailsPath(_effectiveId!));
              }
            },
            child: const Text('View public listing'),
          ),
        ],
      ),
    );
  }

  // ── Media Upload & Management ─────────────────────────────────────────────

  Future<void> _uploadPhotos() async {
    final String? id = _effectiveId;
    if (id == null) {
      final bool created = await _saveDraft(advance: false);
      if (!created || _effectiveId == null) {
        setState(() => _error =
            'Please fill in basic info and save draft first before uploading photos.');
        return;
      }
    }

    if (!mounted) return;

    final ImagePicker picker = ImagePicker();
    final String? source = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (BuildContext ctx) => SafeArea(
        child: Wrap(
          children: <Widget>[
            ListTile(
              leading: const Icon(Icons.camera_alt_outlined, color: AppColors.brandPrimary),
              title: const Text('Take a photo with camera'),
              onTap: () => Navigator.of(ctx).pop('camera'),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined, color: AppColors.brandPrimary),
              title: const Text('Select photos from gallery (multi-select)'),
              onTap: () => Navigator.of(ctx).pop('gallery'),
            ),
          ],
        ),
      ),
    );

    if (source == null) return;

    List<XFile> pickedFiles = <XFile>[];
    if (source == 'camera') {
      final XFile? photo = await picker.pickImage(
        source: ImageSource.camera,
        imageQuality: 85,
        maxWidth: 2400,
      );
      if (photo != null) pickedFiles.add(photo);
    } else {
      pickedFiles = await picker.pickMultiImage(
        imageQuality: 85,
        maxWidth: 2400,
      );
    }

    if (pickedFiles.isEmpty) return;

    await _processAndUploadFiles(pickedFiles);
  }

  Future<void> _uploadVideo() async {
    final String? id = _effectiveId;
    if (id == null) {
      final bool created = await _saveDraft(advance: false);
      if (!created || _effectiveId == null) {
        setState(() => _error =
            'Please fill in basic info and save draft first before uploading video.');
        return;
      }
    }

    final ImagePicker picker = ImagePicker();
    final XFile? video = await picker.pickVideo(
      source: ImageSource.gallery,
      maxDuration: const Duration(seconds: 60),
    );

    if (video == null) return;

    await _processAndUploadFiles(<XFile>[video]);
  }

  Future<void> _processAndUploadFiles(List<XFile> files) async {
    final String propId = _effectiveId!;
    setState(() {
      _uploadingMedia = true;
      _uploadError = null;
      _notice = null;
    });

    final DurableUploadQueue queue = context.read<DurableUploadQueue>();
    final IleApi api = context.read<IleApi>();
    final List<({Uint8List bytes, String mimeType, String fileName})> payloads =
        <({Uint8List bytes, String mimeType, String fileName})>[];

    for (final XFile file in files) {
      try {
        final Uint8List bytes = await file.readAsBytes();
        final String mime = file.mimeType ??
            (file.name.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg');
        payloads.add((
          bytes: bytes,
          mimeType: mime,
          fileName: file.name.isNotEmpty ? file.name : 'media.bin',
        ));
      } catch (_) {
        // Skip unreadable picks; queue reports failures separately.
      }
    }

    if (payloads.isEmpty) {
      if (mounted) {
        setState(() {
          _uploadingMedia = false;
          _uploadError = 'Could not read selected media files.';
        });
      }
      return;
    }

    await queue.enqueueBytes(propertyId: propId, files: payloads);
    if (!mounted) return;

    void handleQueueTick() {
      if (!mounted) return;
      final List<DurableUploadTask> rows = queue.tasksForProperty(propId);
      final bool busy = rows.any(
        (DurableUploadTask t) =>
            t.status == UploadTaskStatus.queued ||
            t.status == UploadTaskStatus.uploading,
      );
      final List<String> completedUrls = rows
          .where((DurableUploadTask t) =>
              t.status == UploadTaskStatus.completed &&
              (t.remoteUrl?.isNotEmpty ?? false) &&
              !_deletedUrls.contains(t.remoteUrl))
          .map((DurableUploadTask t) => t.remoteUrl!)
          .toList();
      final List<DurableUploadTask> failedTasks = rows
          .where((DurableUploadTask t) => t.status == UploadTaskStatus.failed)
          .toList();
      final int failed = failedTasks.length;

      setState(() {
        _uploadingMedia = busy;
        if (completedUrls.isNotEmpty) {
          final List<String> merged = <String>{
            ..._imageUrls,
            ...completedUrls,
          }.toList();
          _imageUrls = merged;
          _coverUrl ??= completedUrls.first;
        }
        if (!busy) {
          if (failed > 0 && completedUrls.isEmpty) {
            _uploadError = failedTasks.first.error?.isNotEmpty == true
                ? failedTasks.first.error!
                : 'Upload failed. Check your connection and file size (max 15MB).';
          } else if (failed > 0) {
            _notice =
                'Uploaded ${completedUrls.length} file(s). $failed failed — tap Retry below.';
          } else if (completedUrls.isNotEmpty) {
            _notice = 'Successfully uploaded ${completedUrls.length} file(s).';
          }
        }
      });

      if (!busy && failed == 0) {
        queue.removeListener(handleQueueTick);
        _queueListener = null;
        if (completedUrls.isNotEmpty) {
          unawaited(() async {
            try {
              await api.updateHostProperty(propId, <String, dynamic>{
                'images': <String>{..._imageUrls, ...completedUrls}.toList(),
                if ((_coverUrl == null || _coverUrl!.isEmpty) &&
                    completedUrls.isNotEmpty)
                  'coverImage': completedUrls.first,
              });
              await _reloadMedia(propId);
            } catch (_) {
              // Property sync is best-effort; media remains on server.
            }
          }());
        }
      }
    }

    if (_queueListener != null && _boundQueue != null) {
      _boundQueue!.removeListener(_queueListener!);
    }
    _boundQueue = queue;
    _queueListener = handleQueueTick;
    queue.addListener(handleQueueTick);
    handleQueueTick();
  }

  Future<void> _reloadMedia(String propId) async {
    try {
      final Map<String, dynamic> res =
          await context.read<IleApi>().getHostProperty(propId);
      final Map<String, dynamic> prop = res['property'] is Map
          ? Map<String, dynamic>.from(res['property'] as Map)
          : res;

      final List<dynamic> mediaRaw = (res['media'] as List<dynamic>?) ??
          (prop['media'] as List<dynamic>?) ??
          <dynamic>[];
      final List<dynamic> urlsRaw = (res['images'] as List<dynamic>?) ??
          (prop['images'] as List<dynamic>?) ??
          <dynamic>[];

      if (!mounted) return;
      setState(() {
        _media = mediaRaw
            .whereType<Map>()
            .map((Map e) => Map<String, dynamic>.from(e))
            .toList();
        _imageUrls = urlsRaw.map((dynamic e) => e.toString()).toList();
        if (_imageUrls.isEmpty && _media.isNotEmpty) {
          _imageUrls = _media
              .map((Map<String, dynamic> m) => m['url']?.toString() ?? '')
              .where((String u) => u.isNotEmpty)
              .toList();
        }
        final String? newCover = (prop['coverImage'] ?? res['coverImage'])?.toString();
        if (newCover != null && newCover.isNotEmpty && !newCover.contains('placeholder')) {
          _coverUrl = newCover;
        } else if (_imageUrls.isNotEmpty) {
          _coverUrl ??= _imageUrls.first;
        }
      });
    } catch (_) {}
  }

  Future<void> _setAsCover(String imageId, String url) async {
    final String? id = _effectiveId;
    if (id == null) return;

    try {
      final IleApi api = context.read<IleApi>();
      // 1. Direct property cover update
      await api.updateHostProperty(id, <String, dynamic>{'coverImage': url});

      // 2. If gallery media rows exist, reorder coverId as well
      if (_media.isNotEmpty) {
        final List<String> ordered =
            _media.map((Map<String, dynamic> m) => m['id'].toString()).toList();
        final String effectiveCoverId = imageId.isNotEmpty
            ? imageId
            : (_media.firstWhere(
                (Map<String, dynamic> m) => m['url'] == url,
                orElse: () => _media.first,
              )['id']?.toString() ?? '');
        if (effectiveCoverId.isNotEmpty && ordered.contains(effectiveCoverId)) {
          await api.reorderHostPropertyMedia(
            propertyId: id,
            orderedImageIds: ordered,
            coverImageId: effectiveCoverId,
          );
        }
      }

      setState(() {
        _coverUrl = url;
        _notice = 'Cover photo updated.';
      });
    } on ApiException catch (err) {
      setState(() => _error = err.message);
    }
  }

  Future<void> _moveMedia(int index, int delta) async {
    final String? id = _effectiveId;
    if (id == null || _media.isEmpty) return;
    final int next = index + delta;
    if (next < 0 || next >= _media.length) return;

    final List<Map<String, dynamic>> copy =
        List<Map<String, dynamic>>.from(_media);
    final Map<String, dynamic> item = copy.removeAt(index);
    copy.insert(next, item);

    final List<String> ordered =
        copy.map((Map<String, dynamic> m) => m['id'].toString()).toList();

    try {
      await context.read<IleApi>().reorderHostPropertyMedia(
            propertyId: id,
            orderedImageIds: ordered,
          );
      setState(() {
        _media = copy;
        _notice = 'Photo order saved.';
      });
    } on ApiException catch (err) {
      setState(() => _error = err.message);
    }
  }

  Future<void> _deleteMedia(int index) async {
    final String? id = _effectiveId;
    if (id == null) return;

    final bool? confirm = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        title: const Text('Delete photo?'),
        content: const Text(
          'This photo will be permanently removed from your listing gallery.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: TextButton.styleFrom(foregroundColor: AppColors.criticalText),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirm != true) return;
    if (!mounted) return;

    setState(() => _uploadingMedia = true);

    try {
      final IleApi api = context.read<IleApi>();
      final bool hasMediaRow = index < _media.length;
      final String? storageKey =
          hasMediaRow ? _media[index]['storageKey']?.toString() : null;
      final String itemUrl = hasMediaRow
          ? (_media[index]['url']?.toString() ?? '')
          : (index < _imageUrls.length ? _imageUrls[index] : '');
      if (itemUrl.isNotEmpty) {
        _deletedUrls.add(itemUrl);
      }

      // 1. Clean up storage if storageKey is available
      if (storageKey != null && storageKey.isNotEmpty) {
        try {
          await api.deleteUploadImage(
            storageKey: storageKey,
            propertyId: id,
          );
        } catch (_) {}
      }

      // 2. Remove from media & imageUrls lists safely
      final List<Map<String, dynamic>> updatedMedia =
          List<Map<String, dynamic>>.from(_media);
      if (hasMediaRow) {
        updatedMedia.removeAt(index);
      }

      final List<String> remainingUrls = updatedMedia.isNotEmpty
          ? updatedMedia
              .map((Map<String, dynamic> m) => m['url']?.toString() ?? '')
              .where((String u) => u.isNotEmpty)
              .toList()
          : List<String>.from(_imageUrls)..removeWhere((String u) => u == itemUrl);

      String? nextCover = _coverUrl;
      if (_coverUrl == itemUrl) {
        nextCover = remainingUrls.isNotEmpty ? remainingUrls.first : null;
      }

      await api.updateHostProperty(id, <String, dynamic>{
        'images': remainingUrls,
        // ignore: use_null_aware_elements
        if (nextCover != null) 'coverImage': nextCover,
      });

      if (!mounted) return;
      setState(() {
        _media = updatedMedia;
        _imageUrls = remainingUrls;
        _coverUrl = nextCover;
        _notice = 'Photo removed.';
      });
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not remove photo. Please try again.');
    } finally {
      if (mounted) setState(() => _uploadingMedia = false);
    }
  }

  String _formatTimeOfDay(TimeOfDay t) {
    final int hour12 = t.hourOfPeriod == 0 ? 12 : t.hourOfPeriod;
    final String minute = t.minute.toString().padLeft(2, '0');
    final String period = t.period == DayPeriod.am ? 'AM' : 'PM';
    return '$hour12:$minute $period';
  }

  TimeOfDay _parseDisplayTime(String raw) {
    final RegExp match = RegExp(
      r'^(\d{1,2}):(\d{2})\s*(AM|PM)$',
      caseSensitive: false,
    );
    final Match? m = match.firstMatch(raw.trim());
    if (m == null) return const TimeOfDay(hour: 14, minute: 0);
    int hour = int.tryParse(m.group(1)!) ?? 14;
    final int minute = int.tryParse(m.group(2)!) ?? 0;
    final String period = (m.group(3) ?? 'PM').toUpperCase();
    if (period == 'PM' && hour < 12) hour += 12;
    if (period == 'AM' && hour == 12) hour = 0;
    return TimeOfDay(hour: hour.clamp(0, 23), minute: minute.clamp(0, 59));
  }

  Future<void> _pickCheckTime({required bool isCheckIn}) async {
    final TimeOfDay initial = _parseDisplayTime(
      isCheckIn ? _checkInTime : _checkOutTime,
    );
    final TimeOfDay? picked = await showTimePicker(
      context: context,
      initialTime: initial,
      helpText: isCheckIn ? 'Check-in after' : 'Check-out before',
    );
    if (picked == null || !mounted) return;
    setState(() {
      if (isCheckIn) {
        _checkInTime = _formatTimeOfDay(picked);
      } else {
        _checkOutTime = _formatTimeOfDay(picked);
      }
    });
  }

  // ── Address Autocomplete ──────────────────────────────────────────────────

  Future<void> _lookupAddress() async {
    final String query = _addressCtrl.text.isNotEmpty
        ? _addressCtrl.text
        : (_neighborhoodCtrl.text.isNotEmpty
            ? '${_neighborhoodCtrl.text}, ${_cityCtrl.text}'
            : _cityCtrl.text);

    final LocationResult? loc = await LocationAutocompleteSheet.show(
      context,
      initialQuery: query,
      title: 'Find Property Address / GPS',
    );

    if (loc == null || !mounted) return;

        final LocationResult selected = normalizeLocationResult(loc);
    setState(() {
      _addressCtrl.text = selected.displayName.isNotEmpty
          ? selected.displayName
          : selected.shortLabel;
      if (selected.city.isNotEmpty) _cityCtrl.text = selected.city;
      if (selected.neighborhood.isNotEmpty) {
        _neighborhoodCtrl.text = selected.neighborhood;
      }
      if (selected.state.isNotEmpty) _stateCtrl.text = selected.state;
      _latitude = selected.latitude;
      _longitude = selected.longitude;
      _addressValidationError = null;
      _notice = 'Location auto-filled: ${selected.shortLabel}';
    });
  }

  // ── UI Build ──────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Scaffold(
        backgroundColor: AppColors.background,
        appBar: HostChromeAppBar(title: 'Listing Editor', showBack: true),
        body: Center(child: IleLoadingIndicator()),
      );
    }

    if (_loadFailed) {
      return Scaffold(
        backgroundColor: AppColors.background,
        appBar: const HostChromeAppBar(title: 'Edit listing', showBack: true),
        body: IleErrorState(
          title: 'Could not load listing',
          message: _error ?? 'Please check your connection and try again.',
          onRetry: _checkKycAndLoad,
        ),
      );
    }

    // KYC Enforcement Check:
    // If not verified and trying to create a new listing (not an edit of existing draft)
    if (_kycChecked && !_isKycApproved && !_isEdit) {
      return _buildKycRestrictedView();
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: HostChromeAppBar(
        title: _isEdit ? 'Edit listing' : 'Create listing',
        showBack: true,
        showProfile: false,
        statusPill: _isEdit
            ? HostStatusChip(
                label: _status,
                kind: HostStatusChipKind.listing,
                tone: toneForPropertyStatus(_status),
              )
            : null,
      ),
      body: Column(
        children: <Widget>[
          // Progress indicator header
          _buildProgressHeader(),

          // Main Step Body
          Expanded(
            child: ListView(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.screenHorizontal,
                vertical: AppSpacing.md,
              ),
              children: <Widget>[
                // Step title & subtitle
                Text(
                  _stepTitles[_step],
                  style: AppTypography.screenTitle.copyWith(fontSize: 22),
                ),
                const SizedBox(height: 4),
                Text(
                  'Step ${_step + 1} of $_totalSteps · Keep your details accurate for guests.',
                  style: AppTypography.supporting,
                ),
                const SizedBox(height: AppSpacing.lg),

                // Error and notice banners at top for immediate visibility
                if (_error != null) ...[
                  _buildErrorBanner(_error!),
                  const SizedBox(height: AppSpacing.md),
                ],
                if (_notice != null) ...[
                  _buildNoticeBanner(_notice!),
                  const SizedBox(height: AppSpacing.md),
                ],

                // Step content
                if (_step == 0) ..._buildStep0Basics(),
                if (_step == 1) ..._buildStep1Location(),
                if (_step == 2) ..._buildStep2Specs(),
                if (_step == 3) ..._buildStep3Amenities(),
                if (_step == 4) ..._buildStep4Rules(),
                if (_step == 5) ..._buildStep5Pricing(),
                if (_step == 6) ..._buildStep6Media(),
                if (_step == 7) ..._buildStep7Review(),

                const SizedBox(height: AppSpacing.xl),
              ],
            ),
          ),

          // Bottom Action Bar
          _buildBottomBar(),
        ],
      ),
    );
  }

  // ── KYC Restricted View ───────────────────────────────────────────────────

  String _kycRestrictedBody() {
    switch (_kycStatus) {
      case 'UNDER_REVIEW':
      case 'PENDING':
      case 'IDENTITY_PENDING':
        return 'Your identity verification is awaiting approval. You can browse the marketplace, but listing creation stays locked until Ilé marks you verified.';
      case 'REJECTED':
      case 'NEEDS_MORE_INFO':
        return 'Your verification needs more information. Resubmit your documents from Host verification — you will not be asked to sign in again.';
      default:
        return '${HostMessages.shellGateBody} Status: ${HostMessages.verificationLabel(_kycStatus)}.';
    }
  }

  String _kycRestrictedCtaLabel() {
    switch (_kycStatus) {
      case 'UNDER_REVIEW':
      case 'PENDING':
      case 'IDENTITY_PENDING':
        return 'Check verification status';
      case 'REJECTED':
      case 'NEEDS_MORE_INFO':
        return 'Resubmit verification';
      default:
        return 'Complete verification';
    }
  }

  Widget _buildKycRestrictedView() {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: const HostChromeAppBar(title: 'Create listing', showBack: true),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                Container(
                  width: 80,
                  height: 80,
                  decoration: BoxDecoration(
                    color: AppColors.emeraldLight,
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.verified_user_outlined,
                    size: 40,
                    color: AppColors.brandPrimary,
                  ),
                ),
                const SizedBox(height: AppSpacing.lg),
                Text(
                  HostMessages.shellGateTitle,
                  textAlign: TextAlign.center,
                  style: AppTypography.screenTitle,
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  _kycRestrictedBody(),
                  textAlign: TextAlign.center,
                  style: AppTypography.body.copyWith(color: AppColors.textMuted),
                ),
                const SizedBox(height: AppSpacing.xl),

                // Button 1: Explore Marketplace
                IleButton(
                  label: 'Explore Marketplace',
                  leading: const Icon(Icons.explore_outlined, size: 18),
                  onPressed: () => context.go(AppRoutes.explore),
                  variant: IleButtonVariant.secondary,
                  isExpanded: true,
                ),
                const SizedBox(height: AppSpacing.sm),

                // Button 2: Check or complete verification (not a login redirect)
                IleButton(
                  label: _kycRestrictedCtaLabel(),
                  leading: const Icon(Icons.shield_outlined, size: 18),
                  onPressed: () => context.push(AppRoutes.hostOnboarding),
                  isExpanded: true,
                ),
                const SizedBox(height: AppSpacing.md),
                TextButton(
                  onPressed: () => context.pop(),
                  child: const Text('Return to host dashboard'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ── Progress Header ───────────────────────────────────────────────────────

  Widget _buildProgressHeader() {
    return Container(
      color: AppColors.surface,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              Text(
                'Step ${_step + 1} of $_totalSteps',
                style: AppTypography.caption.copyWith(
                  fontWeight: FontWeight.w700,
                  color: AppColors.brandPrimary,
                ),
              ),
              Text(
                _stepTitles[_step],
                style: AppTypography.caption.copyWith(color: AppColors.textMuted),
              ),
            ],
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: (_step + 1) / _totalSteps,
              backgroundColor: AppColors.surfaceMuted,
              valueColor: const AlwaysStoppedAnimation<Color>(AppColors.brandPrimary),
              minHeight: 5,
            ),
          ),
        ],
      ),
    );
  }

  // ── STEP 0: Basics ────────────────────────────────────────────────────────

  List<Widget> _buildStep0Basics() {
    return <Widget>[
      _buildSectionCard(
        title: 'Listing title *',
        subtitle: 'Catch guest attention with a clear, descriptive title (min 3 characters).',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            TextField(
              controller: _titleCtrl,
              maxLength: 100,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(
                hintText: 'e.g. Modern 2-Bedroom Luxury Suite in Maitama',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      _buildSectionCard(
        title: 'Property & space type',
        subtitle: 'Define what type of accommodation you are offering.',
        child: Column(
          children: <Widget>[
            DropdownButtonFormField<String>(
              key: ValueKey<String>('propertyType_$_safePropertyType'),
              initialValue: _safePropertyType,
              items: kApartmentTypes
                  .map(
                    (ApartmentTypeMeta t) => DropdownMenuItem<String>(
                      value: t.code,
                      child: Text(t.label),
                    ),
                  )
                  .toList(),
              onChanged: (String? v) {
                if (v != null) setState(() => _propertyType = v);
              },
              decoration: const InputDecoration(
                labelText: 'Accommodation type *',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              kApartmentTypes
                  .firstWhere(
                    (ApartmentTypeMeta t) => t.code == _safePropertyType,
                    orElse: () => kApartmentTypes[2],
                  )
                  .description,
              style: AppTypography.supporting,
            ),
            const SizedBox(height: AppSpacing.sm),
            DropdownButtonFormField<String>(
              key: ValueKey<String>('spaceType_$_safeSpaceType'),
              initialValue: _safeSpaceType,
              items: _spaceTypes
                  .map((String s) => DropdownMenuItem<String>(value: s, child: Text(s)))
                  .toList(),
              onChanged: (String? v) {
                if (v != null) setState(() => _spaceType = v);
              },
              decoration: const InputDecoration(
                labelText: 'Space privacy *',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      _buildSectionCard(
        title: 'Description *',
        subtitle: 'Describe the atmosphere, standout features, and comfort (min 15 characters).',
        child: TextField(
          controller: _descriptionCtrl,
          maxLines: 5,
          textCapitalization: TextCapitalization.sentences,
          decoration: const InputDecoration(
            hintText: 'Tell guests what makes your home unique, peaceful, or ideal for work and leisure…',
            border: OutlineInputBorder(),
          ),
        ),
      ),
    ];
  }

  // ── STEP 1: Location ──────────────────────────────────────────────────────

  List<Widget> _buildStep1Location() {
    return <Widget>[
      OutlinedButton.icon(
        onPressed: _lookupAddress,
        icon: const Icon(Icons.location_searching, size: 20),
        label: const Text('Search address / auto-fill with GPS'),
        style: OutlinedButton.styleFrom(
          foregroundColor: AppColors.brandPrimary,
          padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 16),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      _buildSectionCard(
        title: 'Street Address *',
        subtitle: 'Human-readable physical address. Never enter raw coordinates.',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            TextField(
              controller: _addressCtrl,
              onChanged: (String v) {
                setState(() {
                  if (looksLikeCoordinates(v)) {
                    _addressValidationError =
                        'Enter a street address — coordinates belong in map fields only.';
                  } else {
                    _addressValidationError =
                        KycValidators.validateResidentialAddress(v);
                  }
                });
              },
              decoration: InputDecoration(
                labelText: 'Full street address *',
                hintText: 'e.g. 14 Mississippi Street, Maitama',
                border: const OutlineInputBorder(),
                errorText: _addressValidationError,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            TextField(
              controller: _unitCtrl,
              decoration: const InputDecoration(
                labelText: 'Unit / Flat / Suite number *',
                hintText: 'e.g. Apt 3B, Penthouse West',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      _buildSectionCard(
        title: 'Area & City *',
        subtitle: 'Used for marketplace discovery and guest location filters.',
        child: Column(
          children: <Widget>[
            TextField(
              controller: _neighborhoodCtrl,
              decoration: const InputDecoration(
                labelText: 'Neighbourhood / District',
                hintText: 'e.g. Maitama, Wuse 2, Lekki Phase 1',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Row(
              children: <Widget>[
                Expanded(
                  child: TextField(
                    controller: _cityCtrl,
                    decoration: const InputDecoration(
                      labelText: 'City',
                      hintText: 'e.g. Abuja',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: TextField(
                    controller: _stateCtrl,
                    decoration: const InputDecoration(
                      labelText: 'State',
                      hintText: 'e.g. FCT, Lagos',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            TextField(
              readOnly: true,
              controller: TextEditingController(text: _country),
              decoration: const InputDecoration(
                labelText: 'Country',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
      ),
    ];
  }

  // ── STEP 2: Specs ─────────────────────────────────────────────────────────

  List<Widget> _buildStep2Specs() {
    return <Widget>[
      _buildSectionCard(
        title: 'Rooms & capacity',
        subtitle: 'Provide accurate numbers so guests have sufficient space.',
        child: Column(
          children: <Widget>[
            _buildStepperRow(
              label: 'Bedrooms',
              valueText: '$_bedrooms',
              onDecrement: _bedrooms > 1
                  ? () => setState(() => _bedrooms -= 1)
                  : null,
              onIncrement: () => setState(() => _bedrooms += 1),
            ),
            const Divider(),
            _buildStepperRow(
              label: 'Bathrooms',
              valueText: _bathrooms.toStringAsFixed(1),
              onDecrement: _bathrooms > 0.5
                  ? () => setState(() => _bathrooms -= 0.5)
                  : null,
              onIncrement: () => setState(() => _bathrooms += 0.5),
            ),
            const Divider(),
            _buildStepperRow(
              label: 'Beds',
              valueText: '$_beds',
              onDecrement: _beds > 1 ? () => setState(() => _beds -= 1) : null,
              onIncrement: () => setState(() => _beds += 1),
            ),
            const Divider(),
            _buildStepperRow(
              label: 'Max guests',
              valueText: '$_maxGuests',
              onDecrement: _maxGuests > 1
                  ? () => setState(() => _maxGuests -= 1)
                  : null,
              onIncrement: () => setState(() => _maxGuests += 1),
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      _buildSectionCard(
        title: 'Power & infrastructure',
        subtitle: 'Critical for Nigerian guests. Accurately disclose your backup system.',
        child: Column(
          children: <Widget>[
            DropdownButtonFormField<String>(
              key: ValueKey<String>('powerType_$_safePowerType'),
              initialValue: _safePowerType,
              items: _powerTypes
                  .map((String p) => DropdownMenuItem<String>(value: p, child: Text(p)))
                  .toList(),
              onChanged: (String? v) {
                if (v != null) setState(() => _powerType = v);
              },
              decoration: const InputDecoration(
                labelText: 'Primary backup system',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            TextField(
              controller: _powerDescriptionCtrl,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Power schedule / notes (optional)',
                hintText: 'e.g. 24/7 power guaranteed via 10kVA solar inverter and estate generator.',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
      ),
    ];
  }

  // ── STEP 3: Amenities ─────────────────────────────────────────────────────

  List<Widget> _buildStep3Amenities() {
    return <Widget>[
      ..._standardAmenitiesByCategory.entries.map((MapEntry<String, List<String>> entry) {
        return Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.md),
          child: _buildSectionCard(
            title: entry.key,
            subtitle: 'Select amenities verified and available at the property.',
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: entry.value.map((String a) {
                final bool sel = _amenities.contains(a);
                return FilterChip(
                  label: Text(a),
                  selected: sel,
                  onSelected: (bool v) {
                    setState(() {
                      if (v) {
                        _amenities.add(a);
                      } else {
                        _amenities.remove(a);
                      }
                    });
                  },
                  selectedColor: AppColors.emeraldLight,
                  checkmarkColor: AppColors.brandPrimary,
                  labelStyle: TextStyle(
                    color: sel ? AppColors.brandPrimary : AppColors.foreground,
                    fontWeight: sel ? FontWeight.w600 : FontWeight.normal,
                  ),
                );
              }).toList(),
            ),
          ),
        );
      }),

      // Custom amenities section
      _buildSectionCard(
        title: 'Custom amenities',
        subtitle: 'Add unique amenities specific to your listing (e.g. Snooker board, Private pool, PS5).',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              children: <Widget>[
                Expanded(
                  child: TextField(
                    controller: _customAmenityCtrl,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(
                      hintText: 'Enter custom amenity…',
                      border: OutlineInputBorder(),
                      contentPadding:
                          EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                    ),
                    onSubmitted: (_) => _addCustomAmenity(),
                  ),
                ),
                const SizedBox(width: 8),
                ElevatedButton.icon(
                  onPressed: _addCustomAmenity,
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Add'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.brandPrimary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(
                        vertical: 14, horizontal: 16),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                ),
              ],
            ),
            if (_customAmenities.isNotEmpty) ...[
              const SizedBox(height: AppSpacing.md),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: _customAmenities.map((String ca) {
                  return Chip(
                    label: Text(ca),
                    backgroundColor: AppColors.emeraldLight,
                    labelStyle: const TextStyle(
                      color: AppColors.brandPrimary,
                      fontWeight: FontWeight.w600,
                    ),
                    deleteIcon: const Icon(Icons.close, size: 16),
                    deleteIconColor: AppColors.brandPrimary,
                    onDeleted: () => _removeCustomAmenity(ca),
                  );
                }).toList(),
              ),
            ],
          ],
        ),
      ),
    ];
  }

  void _addCustomAmenity() {
    final String val = _customAmenityCtrl.text.trim();
    if (val.isEmpty) return;

    // Check duplicates case-insensitively
    final bool exists = _amenities.any(
      (String a) => a.toLowerCase() == val.toLowerCase(),
    );

    if (exists) {
      setState(() => _notice = '"$val" is already added to amenities.');
      return;
    }

    setState(() {
      _amenities.add(val);
      _customAmenities.add(val);
      _customAmenityCtrl.clear();
      _notice = null;
    });
  }

  void _removeCustomAmenity(String name) {
    setState(() {
      _amenities.remove(name);
      _customAmenities.remove(name);
    });
  }

  // ── STEP 4: House Rules ───────────────────────────────────────────────────

  List<Widget> _buildStep4Rules() {
    return <Widget>[
      _buildSectionCard(
        title: 'Standard house rules',
        subtitle: 'Toggle guest permissions.',
        child: Column(
          children: <Widget>[
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Pets allowed', style: AppTypography.body),
              value: _petsAllowed,
              activeThumbColor: AppColors.brandPrimary,
              onChanged: (bool v) => setState(() => _petsAllowed = v),
            ),
            const Divider(),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Smoking allowed inside', style: AppTypography.body),
              value: _smokingAllowed,
              activeThumbColor: AppColors.brandPrimary,
              onChanged: (bool v) => setState(() => _smokingAllowed = v),
            ),
            const Divider(),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Parties & events allowed', style: AppTypography.body),
              value: _partiesAllowed,
              activeThumbColor: AppColors.brandPrimary,
              onChanged: (bool v) => setState(() => _partiesAllowed = v),
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      _buildSectionCard(
        title: 'Times & fees',
        subtitle: 'Arrival schedule and caution deposit.',
        child: Column(
          children: <Widget>[
            Row(
              children: <Widget>[
                Expanded(
                  child: InkWell(
                    onTap: () => _pickCheckTime(isCheckIn: true),
                    borderRadius: BorderRadius.circular(8),
                    child: InputDecorator(
                      decoration: const InputDecoration(
                        labelText: 'Check-in after *',
                        border: OutlineInputBorder(),
                        suffixIcon: Icon(Icons.schedule_outlined),
                      ),
                      child: Text(_checkInTime, style: AppTypography.body),
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: InkWell(
                    onTap: () => _pickCheckTime(isCheckIn: false),
                    borderRadius: BorderRadius.circular(8),
                    child: InputDecorator(
                      decoration: const InputDecoration(
                        labelText: 'Check-out before *',
                        border: OutlineInputBorder(),
                        suffixIcon: Icon(Icons.schedule_outlined),
                      ),
                      child: Text(_checkOutTime, style: AppTypography.body),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            TextField(
              controller: _cautionFeeCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Caution / Security deposit (NGN)',
                hintText: 'e.g. 20000',
                border: OutlineInputBorder(),
                helperText: 'Refundable to guest after stay if no property damage occurs.',
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      _buildSectionCard(
        title: 'Custom house rules',
        subtitle: 'Add specific house guidelines (e.g. No outdoor shoes inside, Turn off AC when leaving).',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              children: <Widget>[
                Expanded(
                  child: TextField(
                    controller: _customRuleCtrl,
                    textCapitalization: TextCapitalization.sentences,
                    decoration: const InputDecoration(
                      hintText: 'Enter custom rule…',
                      border: OutlineInputBorder(),
                      contentPadding:
                          EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                    ),
                    onSubmitted: (_) => _addCustomRule(),
                  ),
                ),
                const SizedBox(width: 8),
                ElevatedButton.icon(
                  onPressed: _addCustomRule,
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Add Rule'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.brandPrimary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(
                        vertical: 14, horizontal: 16),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                ),
              ],
            ),
            if (_customRules.isNotEmpty) ...[
              const SizedBox(height: AppSpacing.md),
              ListView.separated(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: _customRules.length,
                separatorBuilder: (BuildContext context, int index) =>
                    const Divider(height: 12),
                itemBuilder: (BuildContext context, int i) {
                  return Row(
                    children: <Widget>[
                      const Icon(Icons.circle, size: 8, color: AppColors.brandPrimary),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(_customRules[i], style: AppTypography.body),
                      ),
                      IconButton(
                        icon: const Icon(Icons.delete_outline,
                            size: 20, color: AppColors.criticalText),
                        onPressed: () {
                          setState(() => _customRules.removeAt(i));
                        },
                      ),
                    ],
                  );
                },
              ),
            ],
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      _buildSectionCard(
        title: 'Arrival instructions',
        subtitle: 'Private directions, gate pass details, or access instructions shared only after confirmed booking.',
        child: TextField(
          controller: _checkInInstructionsCtrl,
          maxLines: 3,
          decoration: const InputDecoration(
            hintText: 'e.g. Ring flat 3B buzzer, tell security you are visiting Mr. Adebayo…',
            border: OutlineInputBorder(),
          ),
        ),
      ),
    ];
  }

  void _addCustomRule() {
    final String val = _customRuleCtrl.text.trim();
    if (val.isEmpty) return;

    if (_customRules.any((String r) => r.toLowerCase() == val.toLowerCase())) {
      setState(() => _notice = 'This rule is already in your list.');
      return;
    }

    setState(() {
      _customRules.add(val);
      _customRuleCtrl.clear();
      _notice = null;
    });
  }

  // ── STEP 5: Pricing ───────────────────────────────────────────────────────

  List<Widget> _buildStep5Pricing() {
    final int hostRate = int.tryParse(_priceCtrl.text.trim()) ?? 50000;
    final int fee = (hostRate * 0.10).round();
    final int guestPrice = hostRate + fee;

    return <Widget>[
      _buildSectionCard(
        title: 'Nightly host earnings *',
        subtitle: 'The net amount you receive per booked night.',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            TextField(
              controller: _priceCtrl,
              keyboardType: TextInputType.number,
              onChanged: (_) => setState(() {}),
              decoration: const InputDecoration(
                prefixText: '₦ ',
                labelText: 'Host rate / night (NGN) *',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: AppSpacing.md),

            // Live pricing breakdown card
            Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: AppColors.surfaceMuted,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                children: <Widget>[
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: <Widget>[
                      Text('Your nightly payout:', style: AppTypography.supporting),
                      Text(
                        '₦${IleFormatters.formatInteger(hostRate)}',
                        style: AppTypography.bodyMedium
                            .copyWith(color: AppColors.brandPrimary),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: <Widget>[
                      Text('Ilé guest fee (10%):', style: AppTypography.supporting),
                      Text(
                        '+₦${IleFormatters.formatInteger(fee)}',
                        style: AppTypography.supporting,
                      ),
                    ],
                  ),
                  const Divider(height: 16),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: <Widget>[
                      Text(
                        'Public guest list price:',
                        style: AppTypography.bodyMedium
                            .copyWith(fontWeight: FontWeight.w700),
                      ),
                      Text(
                        '₦${IleFormatters.formatInteger(guestPrice)} / night',
                        style: AppTypography.sectionHeading
                            .copyWith(color: AppColors.foreground),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      _buildSectionCard(
        title: 'Stay settings',
        subtitle: 'Minimum nights and cancellation flexibility.',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            _buildStepperRow(
              label: 'Minimum stay (nights)',
              valueText: '$_minNights night${_minNights > 1 ? 's' : ''}',
              onDecrement: _minNights > 1
                  ? () => setState(() => _minNights -= 1)
                  : null,
              onIncrement: () => setState(() => _minNights += 1),
            ),
            const SizedBox(height: AppSpacing.md),
            const Text(
              'Cancellation policy',
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppColors.foreground,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Choose how flexible you want to be with guest cancellations.',
              style: AppTypography.caption.copyWith(color: AppColors.textMuted),
            ),
            const SizedBox(height: AppSpacing.sm),
            _buildCancellationPolicyOption(
              policyKey: 'FLEXIBLE_48H',
              title: 'Flexible (48 hours)',
              subtitle: 'Full refund for cancellations made at least 48 hours before check-in.',
              selected: _safeCancellationPolicy == 'FLEXIBLE_48H',
            ),
            const SizedBox(height: 8),
            _buildCancellationPolicyOption(
              policyKey: 'MODERATE_5D',
              title: 'Moderate (5 days)',
              subtitle: 'Full refund for cancellations made at least 5 days before check-in.',
              selected: _safeCancellationPolicy == 'MODERATE_5D',
            ),
            const SizedBox(height: 8),
            _buildCancellationPolicyOption(
              policyKey: 'STRICT',
              title: 'Strict (7 days)',
              subtitle: '50% refund for cancellations made at least 7 days before check-in.',
              selected: _safeCancellationPolicy == 'STRICT',
            ),
          ],
        ),
      ),
      const SizedBox(height: AppSpacing.md),
      Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: AppColors.infoBg,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: AppColors.infoBorder),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            const Icon(Icons.calendar_month, color: AppColors.infoText, size: 22),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                'Need to block specific dates or set blackout periods? Manage your live calendar anytime from the Calendar tab after saving.',
                style: AppTypography.caption.copyWith(color: AppColors.infoText),
              ),
            ),
          ],
        ),
      ),
    ];
  }

  void _previewImage(String url) {
    showDialog<void>(
      context: context,
      builder: (BuildContext ctx) => Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.all(16),
        child: Stack(
          alignment: Alignment.topRight,
          children: <Widget>[
            Center(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: InteractiveViewer(
                  maxScale: 4.0,
                  child: Image.network(
                    resolveMediaUrl(url),
                    fit: BoxFit.contain,
                    errorBuilder: (BuildContext ctx, Object err,
                            StackTrace? stack) =>
                        Container(
                      width: 300,
                      height: 300,
                      color: AppColors.surfaceMuted,
                      child: const Center(
                        child: Icon(Icons.broken_image_outlined, size: 48, color: AppColors.textMuted),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Positioned(
              top: 8,
              right: 8,
              child: IconButton(
                icon: const CircleAvatar(
                  backgroundColor: Colors.black54,
                  radius: 18,
                  child: Icon(Icons.close, color: Colors.white, size: 20),
                ),
                onPressed: () => Navigator.of(ctx).pop(),
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ── STEP 6: Photos & Video ────────────────────────────────────────────────

  List<Widget> _buildStep6Media() {
    return <Widget>[
      Row(
        children: <Widget>[
          Expanded(
            child: IleButton(
              label: _uploadingMedia ? 'Uploading…' : 'Add Photos',
              leading: const Icon(Icons.add_photo_alternate_outlined, size: 18),
              onPressed: _uploadingMedia ? null : _uploadPhotos,
              isLoading: _uploadingMedia,
              variant: IleButtonVariant.secondary,
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: IleButton(
              label: 'Add Video Clip',
              leading: const Icon(Icons.videocam_outlined, size: 18),
              onPressed: _uploadingMedia ? null : _uploadVideo,
              variant: IleButtonVariant.secondary,
            ),
          ),
        ],
      ),
      if (_uploadError != null) ...[
        const SizedBox(height: AppSpacing.sm),
        _buildErrorBanner(_uploadError!),
      ],
      if (_effectiveId != null)
        Consumer<DurableUploadQueue>(
          builder: (BuildContext context, DurableUploadQueue queue, _) {
            final List<DurableUploadTask> rows =
                queue.tasksForProperty(_effectiveId!);
            final List<DurableUploadTask> active = rows
                .where((DurableUploadTask t) =>
                    t.status == UploadTaskStatus.queued ||
                    t.status == UploadTaskStatus.uploading ||
                    t.status == UploadTaskStatus.failed)
                .toList();
            if (active.isEmpty) return const SizedBox.shrink();
            final double progress = queue.propertyProgress(_effectiveId!);
            return Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    'Background uploads · ${(progress * 100).round()}%',
                    style: AppTypography.caption,
                  ),
                  const SizedBox(height: 6),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(999),
                    child: LinearProgressIndicator(
                      value: progress.clamp(0.0, 1.0),
                      minHeight: 6,
                      backgroundColor: AppColors.surfaceMuted,
                      color: AppColors.brandPrimary,
                    ),
                  ),
                  ...active.take(3).map((DurableUploadTask t) {
                    return Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Row(
                        children: <Widget>[
                          Expanded(
                            child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(
                              '${t.fileName} · ${t.status.name}',
                              style: AppTypography.caption,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            if (t.status == UploadTaskStatus.failed &&
                                (t.error?.isNotEmpty ?? false))
                              Text(
                                t.error!,
                                style: AppTypography.caption.copyWith(
                                  color: AppColors.criticalText,
                                ),
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                          ],
                        ),
                          ),
                          if (t.status == UploadTaskStatus.failed)
                            TextButton(
                              onPressed: () => queue.retry(t.id),
                              child: const Text('Retry'),
                            ),
                          if (t.status != UploadTaskStatus.uploading)
                            TextButton(
                              onPressed: () => queue.cancel(t.id),
                              child: const Text('Cancel'),
                            ),
                        ],
                      ),
                    );
                  }),
                ],
              ),
            );
          },
        ),
      const SizedBox(height: AppSpacing.md),
      if (_media.isEmpty && _imageUrls.isEmpty)
        Container(
          padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 20),
          decoration: BoxDecoration(
            color: AppColors.surfaceMuted,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppColors.border, style: BorderStyle.solid),
          ),
          child: Column(
            children: const <Widget>[
              Icon(Icons.photo_library_outlined, size: 48, color: AppColors.textMuted),
              SizedBox(height: 12),
              Text('No photos uploaded yet', style: AppTypography.bodyMedium),
              SizedBox(height: 4),
              Text(
                'Listings with 5+ high quality photos receive 3x more bookings.',
                textAlign: TextAlign.center,
                style: AppTypography.caption,
              ),
            ],
          ),
        )
      else
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: _media.isNotEmpty ? _media.length : _imageUrls.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 0.85,
          ),
          itemBuilder: (BuildContext context, int index) {
            final String url = _media.isNotEmpty
                ? (_media[index]['url']?.toString() ?? '')
                : _imageUrls[index];
            final String mid = _media.isNotEmpty
                ? (_media[index]['id']?.toString() ?? '')
                : '';
            final bool isCover = url == _coverUrl;
            final bool isVideo = url.toLowerCase().contains('.mp4') ||
                url.toLowerCase().contains('.webm') ||
                url.toLowerCase().contains('video');

            return Container(
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: isCover ? AppColors.brandPrimary : AppColors.border,
                  width: isCover ? 2 : 1,
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Expanded(
                    child: GestureDetector(
                      onTap: () => _previewImage(url),
                      child: Stack(
                        fit: StackFit.expand,
                        children: <Widget>[
                          ClipRRect(
                            borderRadius: const BorderRadius.vertical(
                                top: Radius.circular(8)),
                            child: Image.network(
                              resolveMediaUrl(url),
                              fit: BoxFit.cover,
                              errorBuilder: (BuildContext ctx, Object err,
                                      StackTrace? stack) =>
                                  Container(
                                color: AppColors.surfaceMuted,
                                child: const Icon(
                                  Icons.broken_image_outlined,
                                  color: AppColors.textMuted,
                                ),
                              ),
                            ),
                          ),
                          if (isVideo)
                            Center(
                              child: Container(
                                padding: const EdgeInsets.all(8),
                                decoration: const BoxDecoration(
                                  color: Colors.black54,
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(
                                  Icons.play_arrow_rounded,
                                  color: Colors.white,
                                  size: 28,
                                ),
                              ),
                            ),
                          if (isCover)
                            Positioned(
                              top: 6,
                              left: 6,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: AppColors.brandPrimary,
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: const Text(
                                  'COVER',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 4, vertical: 2),
                    color: AppColors.surface,
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: <Widget>[
                        IconButton(
                          icon: const Icon(Icons.arrow_back, size: 18),
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(),
                          tooltip: 'Move left',
                          onPressed: index > 0
                              ? () => _moveMedia(index, -1)
                              : null,
                        ),
                        IconButton(
                          icon: Icon(
                            isCover ? Icons.star : Icons.star_border,
                            size: 18,
                            color: isCover ? AppColors.brandPrimary : null,
                          ),
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(),
                          tooltip: isCover ? 'Cover photo' : 'Set as cover',
                          onPressed: () => _setAsCover(mid, url),
                        ),
                        IconButton(
                          icon: const Icon(Icons.arrow_forward, size: 18),
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(),
                          tooltip: 'Move right',
                          onPressed: _media.isNotEmpty && index < _media.length - 1
                              ? () => _moveMedia(index, 1)
                              : null,
                        ),
                        IconButton(
                          icon: const Icon(Icons.delete_outline,
                              size: 18, color: AppColors.criticalText),
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(),
                          tooltip: 'Delete',
                          onPressed: () => _deleteMedia(index),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        ),
    ];
  }

  // ── STEP 7: Review & Save ─────────────────────────────────────────────────

  List<Widget> _buildStep7Review() {
    final int hostRate = int.tryParse(_priceCtrl.text.trim()) ?? 50000;
    final int fee = (hostRate * 0.10).round();
    final int guestPrice = hostRate + fee;

    return <Widget>[
      _buildSummaryCard(
        stepNumber: 0,
        title: 'Basic info',
        content:
            '${_titleCtrl.text.trim().isEmpty ? "No title set" : _titleCtrl.text.trim()}\n${apartmentTypeLabel(_safePropertyType)} · $_spaceType',
        onEdit: () => setState(() => _step = 0),
      ),
      const SizedBox(height: AppSpacing.sm),
      _buildSummaryCard(
        stepNumber: 1,
        title: 'Location',
        content: '${_addressCtrl.text.trim().isEmpty ? "No address set" : _addressCtrl.text.trim()}\n${_neighborhoodCtrl.text}, ${_cityCtrl.text}, ${_stateCtrl.text}',
        onEdit: () => setState(() => _step = 1),
      ),
      const SizedBox(height: AppSpacing.sm),
      _buildSummaryCard(
        stepNumber: 2,
        title: 'Details & specs',
        content: '$_bedrooms bedrooms · $_bathrooms bathrooms · $_beds beds · max $_maxGuests guests\nPower: $_powerType',
        onEdit: () => setState(() => _step = 2),
      ),
      const SizedBox(height: AppSpacing.sm),
      _buildSummaryCard(
        stepNumber: 3,
        title: 'Amenities',
        content: '${_amenities.length} amenities selected (${_customAmenities.length} custom)',
        onEdit: () => setState(() => _step = 3),
      ),
      const SizedBox(height: AppSpacing.sm),
      _buildSummaryCard(
        stepNumber: 4,
        title: 'House rules',
        content: 'Pets: ${_petsAllowed ? "Yes" : "No"} · Smoking: ${_smokingAllowed ? "Yes" : "No"} · Parties: ${_partiesAllowed ? "Yes" : "No"}\n${_customRules.length} custom rules configured',
        onEdit: () => setState(() => _step = 4),
      ),
      const SizedBox(height: AppSpacing.sm),
      _buildSummaryCard(
        stepNumber: 5,
        title: 'Pricing',
        content: 'Host payout: ₦${IleFormatters.formatInteger(hostRate)} / night\nPublic list price: ₦${IleFormatters.formatInteger(guestPrice)} / night',
        onEdit: () => setState(() => _step = 5),
      ),
      const SizedBox(height: AppSpacing.sm),
      _buildSummaryCard(
        stepNumber: 6,
        title: 'Photos',
        content: '${_media.isNotEmpty ? _media.length : _imageUrls.length} photos uploaded',
        onEdit: () => setState(() => _step = 6),
      ),
      const SizedBox(height: AppSpacing.md),
      Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: AppColors.border),
        ),
        child: Row(
          children: <Widget>[
            const Text('Status: ', style: AppTypography.bodyMedium),
            HostStatusChip(
              label: _status,
              kind: HostStatusChipKind.listing,
              tone: toneForPropertyStatus(_status),
            ),
          ],
        ),
      ),
    ];
  }

  // ── Bottom Action Bar ─────────────────────────────────────────────────────

  Widget _buildBottomBar() {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.screenHorizontal,
        vertical: 12,
      ),
      decoration: BoxDecoration(
        color: AppColors.surface,
        border: const Border(top: BorderSide(color: AppColors.border)),
        boxShadow: <BoxShadow>[
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 8,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            if (_step < _totalSteps - 1) ...[
              Row(
                children: <Widget>[
                  if (_step > 0) ...[
                    OutlinedButton(
                      onPressed: _saving ? null : () => setState(() => _step -= 1),
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 20, vertical: 14),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                      child: const Text('Back'),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                  ],
                  Expanded(
                    child: IleButton(
                      label: _saving ? 'Saving…' : 'Save & continue',
                      onPressed: _saving ? null : () => _saveDraft(),
                      isLoading: _saving,
                      isExpanded: true,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              TextButton(
                onPressed: _saving
                    ? null
                    : () async {
                        final bool saved = await _saveDraft(advance: false);
                        if (saved && mounted) context.pop(true);
                      },
                child: const Text('Save draft & exit'),
              ),
            ] else ...[
              // Final Step 7 actions
              Row(
                children: <Widget>[
                  Expanded(
                    child: IleButton(
                      label: _saving ? 'Saving…' : 'Save Draft',
                      variant: IleButtonVariant.secondary,
                      onPressed: _saving ? null : () => _saveDraft(advance: false),
                      isLoading: _saving,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: IleButton(
                      label: _saving ? 'Publishing…' : 'Publish Listing',
                      onPressed: _saving ? null : _publishListing,
                      isLoading: _saving,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              TextButton(
                onPressed: _saving ? null : () => setState(() => _step = 0),
                child: const Text('Start from beginning'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  // ── Helper Widgets ────────────────────────────────────────────────────────

  Widget _buildSectionCard({
    required String title,
    required String subtitle,
    required Widget child,
  }) {
    return Material(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(title, style: AppTypography.sectionHeading),
            const SizedBox(height: 2),
            Text(subtitle, style: AppTypography.supporting),
            const SizedBox(height: AppSpacing.md),
            child,
          ],
        ),
      ),
    );
  }

  Widget _buildStepperRow({
    required String label,
    required String valueText,
    required VoidCallback? onDecrement,
    required VoidCallback? onIncrement,
  }) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: <Widget>[
          Text(label, style: AppTypography.body),
          Row(
            children: <Widget>[
              IconButton(
                onPressed: onDecrement,
                icon: const Icon(Icons.remove_circle_outline),
                color: onDecrement != null
                    ? AppColors.brandPrimary
                    : AppColors.border,
              ),
              SizedBox(
                width: 60,
                child: Text(
                  valueText,
                  textAlign: TextAlign.center,
                  style: AppTypography.bodyMedium,
                ),
              ),
              IconButton(
                onPressed: onIncrement,
                icon: const Icon(Icons.add_circle_outline),
                color: onIncrement != null
                    ? AppColors.brandPrimary
                    : AppColors.border,
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildCancellationPolicyOption({
    required String policyKey,
    required String title,
    required String subtitle,
    required bool selected,
  }) {
    return InkWell(
      onTap: () => setState(() => _cancellationPolicy = policyKey),
      borderRadius: BorderRadius.circular(10),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: selected ? const Color(0xFFF0FDF4) : AppColors.surface,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: selected ? AppColors.brandPrimary : AppColors.border,
            width: selected ? 1.5 : 1.0,
          ),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Icon(
                selected ? Icons.radio_button_checked : Icons.radio_button_off,
                color: selected ? AppColors.brandPrimary : AppColors.textMuted,
                size: 20,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    title,
                    style: AppTypography.bodyMedium.copyWith(
                      fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                      color: selected ? AppColors.brandPrimary : AppColors.foreground,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: AppTypography.caption.copyWith(
                      color: AppColors.textMuted,
                      height: 1.3,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSummaryCard({
    required int stepNumber,
    required String title,
    required String content,
    required VoidCallback onEdit,
  }) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: AppColors.emeraldLight,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              '${stepNumber + 1}',
              style: const TextStyle(
                fontWeight: FontWeight.w700,
                color: AppColors.brandPrimary,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(title, style: AppTypography.bodyMedium),
                const SizedBox(height: 2),
                Text(content, style: AppTypography.supporting),
              ],
            ),
          ),
          TextButton(
            onPressed: onEdit,
            child: const Text('Edit'),
          ),
        ],
      ),
    );
  }

  Widget _buildErrorBanner(String message) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.criticalBg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppColors.criticalBorder),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          const Icon(Icons.error_outline,
              color: AppColors.criticalText, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: AppTypography.caption.copyWith(color: AppColors.criticalText),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildNoticeBanner(String message) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.successBg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: AppColors.successBorder),
      ),
      child: Row(
        children: <Widget>[
          const Icon(Icons.check_circle_outline,
              color: AppColors.successText, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: AppTypography.caption.copyWith(color: AppColors.successText),
            ),
          ),
        ],
      ),
    );
  }
}
