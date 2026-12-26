import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../core/utils/formatters.dart';
import '../../shared/widgets/ile_button.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_chrome.dart';

/// Host-managed date-based discounts for one property (parity with web).
class HostDiscountsScreen extends StatefulWidget {
  const HostDiscountsScreen({
    super.key,
    required this.propertyId,
    this.propertyTitle,
  });

  final String propertyId;
  final String? propertyTitle;

  @override
  State<HostDiscountsScreen> createState() => _HostDiscountsScreenState();
}

class _HostDiscountsScreenState extends State<HostDiscountsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _promotions = <Map<String, dynamic>>[];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final Map<String, dynamic> res =
          await context.read<IleApi>().listHostPromotions(widget.propertyId);
      final List<dynamic> rows =
          (res['promotions'] as List<dynamic>?) ?? <dynamic>[];
      if (!mounted) return;
      setState(() {
        _promotions = rows
            .whereType<Map>()
            .map((Map e) => Map<String, dynamic>.from(e))
            .toList();
        _loading = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _loading = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.toString();
        _loading = false;
      });
    }
  }

  Future<void> _openForm({Map<String, dynamic>? existing}) async {
    final Map<String, dynamic>? saved = await showModalBottomSheet<Map<String, dynamic>>(
      context: context,
      isScrollControlled: true,
      builder: (BuildContext ctx) {
        return _DiscountFormSheet(
          propertyId: widget.propertyId,
          existing: existing,
        );
      },
    );
    if (saved != null) {
      await _load();
    }
  }

  Future<void> _pauseResume(Map<String, dynamic> promo) async {
    final IleApi api = context.read<IleApi>();
    final String id = '${promo['id']}';
    try {
      if ('${promo['status']}' == 'PAUSED') {
        await api.resumeHostPromotion(
          propertyId: widget.propertyId,
          promotionId: id,
        );
      } else {
        await api.pauseHostPromotion(
          propertyId: widget.propertyId,
          promotionId: id,
        );
      }
      await _load();
    } on ApiException catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err.message)));
    }
  }

  Future<void> _delete(Map<String, dynamic> promo) async {
    final bool? ok = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        title: const Text('Delete discount?'),
        content: Text('Remove "${promo['name']}"? Guests will no longer see it.'),
        actions: <Widget>[
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await context.read<IleApi>().deleteHostPromotion(
            propertyId: widget.propertyId,
            promotionId: '${promo['id']}',
          );
      await _load();
    } on ApiException catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err.message)));
    }
  }

  String _lifecycle(Map<String, dynamic> promo) {
    final String life = '${promo['lifecycle'] ?? promo['status'] ?? ''}';
    if (life == 'SCHEDULED') return 'Scheduled';
    if (life == 'EXPIRED') return 'Expired';
    if (life == 'PAUSED') return 'Paused';
    if (life == 'ACTIVE') return 'Active';
    return life;
  }

  String _valueLabel(Map<String, dynamic> promo) {
    final String type = '${promo['discountType']}';
    final int value = (promo['discountValue'] as num?)?.toInt() ?? 0;
    if (type == 'PERCENTAGE') return '$value% off';
    return '₦${IleFormatters.formatInteger(value)} / night';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: const HostChromeAppBar(title: 'Discounts', showBack: true),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(AppSpacing.md),
                children: <Widget>[
                  Text(
                    widget.propertyTitle ?? 'Manage listing · Discounts',
                    style: AppTypography.sectionHeading,
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    'Date-based discounts for this property. Guests get the offer automatically — no coupon.',
                    style: AppTypography.supporting.copyWith(
                      color: AppColors.foregroundSecondary,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.md),
                      child: Text(_error!, style: const TextStyle(color: Colors.red)),
                    ),
                  IleButton(
                    label: 'Create discount',
                    onPressed: () => _openForm(),
                    isExpanded: true,
                  ),
                  const SizedBox(height: AppSpacing.md),
                  if (_promotions.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xl),
                      child: Text(
                        'No discounts yet.',
                        textAlign: TextAlign.center,
                        style: AppTypography.supporting.copyWith(
                          color: AppColors.foregroundSecondary,
                        ),
                      ),
                    )
                  else
                    ..._promotions.map((Map<String, dynamic> promo) {
                      return Container(
                        margin: const EdgeInsets.only(bottom: AppSpacing.sm),
                        padding: const EdgeInsets.all(AppSpacing.md),
                        decoration: BoxDecoration(
                          color: AppColors.surface,
                          border: Border.all(color: AppColors.border),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Row(
                              children: <Widget>[
                                Expanded(
                                  child: Text(
                                    '${promo['name']}',
                                    style: AppTypography.bodyMedium,
                                  ),
                                ),
                                Text(
                                  _lifecycle(promo),
                                  style: AppTypography.microLabel,
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${_valueLabel(promo)} · ${promo['startDate']} → ${promo['endDate']}',
                              style: AppTypography.supporting,
                            ),
                            const SizedBox(height: AppSpacing.sm),
                            Wrap(
                              spacing: 8,
                              children: <Widget>[
                                TextButton(
                                  onPressed: () => _openForm(existing: promo),
                                  child: const Text('Edit'),
                                ),
                                TextButton(
                                  onPressed: () => _pauseResume(promo),
                                  child: Text(
                                    '${promo['status']}' == 'PAUSED'
                                        ? 'Resume'
                                        : 'Pause',
                                  ),
                                ),
                                TextButton(
                                  onPressed: () => _delete(promo),
                                  child: const Text('Delete'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    }),
                ],
              ),
            ),
    );
  }
}

class _DiscountFormSheet extends StatefulWidget {
  const _DiscountFormSheet({
    required this.propertyId,
    this.existing,
  });

  final String propertyId;
  final Map<String, dynamic>? existing;

  @override
  State<_DiscountFormSheet> createState() => _DiscountFormSheetState();
}

class _DiscountFormSheetState extends State<_DiscountFormSheet> {
  late final TextEditingController _nameCtrl;
  late final TextEditingController _valueCtrl;
  late final TextEditingController _maxCtrl;
  late final TextEditingController _minNightsCtrl;
  String _type = 'PERCENTAGE';
  String _start = '';
  String _end = '';
  bool _saving = false;
  String? _error;
  Map<String, dynamic>? _preview;

  @override
  void initState() {
    super.initState();
    final Map<String, dynamic>? e = widget.existing;
    _nameCtrl = TextEditingController(text: '${e?['name'] ?? ''}');
    _type = '${e?['discountType'] ?? 'PERCENTAGE'}';
    _valueCtrl = TextEditingController(text: '${e?['discountValue'] ?? 20}');
    _maxCtrl = TextEditingController(
      text: e?['maxDiscountAmount'] != null ? '${e!['maxDiscountAmount']}' : '',
    );
    _minNightsCtrl = TextEditingController(
      text: e?['minimumNights'] != null ? '${e!['minimumNights']}' : '1',
    );
    _start = '${e?['startDate'] ?? ''}';
    _end = '${e?['endDate'] ?? ''}';
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _valueCtrl.dispose();
    _maxCtrl.dispose();
    _minNightsCtrl.dispose();
    super.dispose();
  }

  Map<String, dynamic> _payload() {
    final int value = int.tryParse(_valueCtrl.text.trim()) ?? 0;
    return <String, dynamic>{
      'name': _nameCtrl.text.trim(),
      'discountType': _type,
      'discountValue': value,
      'maxDiscountAmount': _maxCtrl.text.trim().isEmpty
          ? null
          : int.tryParse(_maxCtrl.text.trim()),
      'minimumNights': _minNightsCtrl.text.trim().isEmpty
          ? null
          : int.tryParse(_minNightsCtrl.text.trim()),
      'startDate': _start,
      'endDate': _end,
    };
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final Map<String, dynamic> data = _payload();
      final IleApi api = context.read<IleApi>();
      if (widget.existing != null) {
        await api.updateHostPromotion(
          propertyId: widget.propertyId,
          promotionId: '${widget.existing!['id']}',
          data: data,
        );
      } else {
        await api.createHostPromotion(propertyId: widget.propertyId, data: data);
      }
      if (!mounted) return;
      Navigator.pop(context, data);
    } on ApiException catch (err) {
      setState(() {
        _error = err.message;
        _saving = false;
      });
    } catch (err) {
      setState(() {
        _error = err.toString();
        _saving = false;
      });
    }
  }

  Future<void> _previewStay() async {
    if (_start.isEmpty || _end.isEmpty) {
      setState(() => _error = 'Set start and end dates first');
      return;
    }
    try {
      final Map<String, dynamic> res =
          await context.read<IleApi>().previewHostPromotion(
        propertyId: widget.propertyId,
        data: <String, dynamic>{
          'checkInDate': _start,
          'checkOutDate': _end,
          'draft': _payload(),
        },
      );
      setState(() => _preview = res);
    } on ApiException catch (err) {
      setState(() => _error = err.message);
    }
  }

  Future<void> _pickDate({required bool isStart}) async {
    final DateTime now = DateTime.now();
    final DateTime? picked = await showDatePicker(
      context: context,
      initialDate: now,
      firstDate: now.subtract(const Duration(days: 1)),
      lastDate: now.add(const Duration(days: 730)),
    );
    if (picked == null) return;
    final String iso =
        '${picked.year.toString().padLeft(4, '0')}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
    setState(() {
      if (isStart) {
        _start = iso;
      } else {
        _end = iso;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final MediaQueryData mq = MediaQuery.of(context);
    return Padding(
      padding: EdgeInsets.only(
        left: AppSpacing.md,
        right: AppSpacing.md,
        top: AppSpacing.md,
        bottom: mq.viewInsets.bottom + AppSpacing.md,
      ),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(
              widget.existing == null ? 'New discount' : 'Edit discount',
              style: AppTypography.sectionHeading,
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              'Guests get this offer automatically — no coupon code.',
              style: AppTypography.supporting,
            ),
            if (_error != null) ...<Widget>[
              const SizedBox(height: AppSpacing.md),
              Text(_error!, style: const TextStyle(color: Colors.red)),
            ],
            const SizedBox(height: AppSpacing.lg),
            TextField(
              controller: _nameCtrl,
              decoration: const InputDecoration(
                labelText: 'Name *',
                border: OutlineInputBorder(),
                contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 16),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            DropdownButtonFormField<String>(
              value: _type,
              items: const <DropdownMenuItem<String>>[
                DropdownMenuItem<String>(
                  value: 'PERCENTAGE',
                  child: Text('Percentage'),
                ),
                DropdownMenuItem<String>(
                  value: 'FIXED_PER_NIGHT',
                  child: Text('Fixed ₦ per night'),
                ),
              ],
              onChanged: (String? v) {
                if (v != null) setState(() => _type = v);
              },
              decoration: const InputDecoration(
                labelText: 'Type *',
                border: OutlineInputBorder(),
                contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 16),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            TextField(
              controller: _valueCtrl,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: _type == 'PERCENTAGE' ? 'Percent (1–100) *' : '₦ off / night *',
                border: const OutlineInputBorder(),
                contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            TextField(
              controller: _maxCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Max total discount (optional)',
                border: OutlineInputBorder(),
                contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 16),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            TextField(
              controller: _minNightsCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Minimum nights (optional)',
                border: OutlineInputBorder(),
                contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 16),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            ListTile(
              contentPadding: const EdgeInsets.symmetric(vertical: 4),
              minVerticalPadding: 12,
              title: Text(
                _start.isEmpty ? 'Start date *' : 'Start: $_start',
                style: AppTypography.body,
              ),
              trailing: const Icon(Icons.calendar_today, color: AppColors.brandPrimary),
              onTap: () => _pickDate(isStart: true),
            ),
            ListTile(
              contentPadding: const EdgeInsets.symmetric(vertical: 4),
              minVerticalPadding: 12,
              title: Text(
                _end.isEmpty ? 'End date *' : 'End: $_end',
                style: AppTypography.body,
              ),
              trailing: const Icon(Icons.calendar_today, color: AppColors.brandPrimary),
              onTap: () => _pickDate(isStart: false),
            ),
            const SizedBox(height: AppSpacing.sm),
            TextButton(
              onPressed: _previewStay,
              style: TextButton.styleFrom(
                minimumSize: const Size(44, 44),
                foregroundColor: AppColors.brandPrimary,
              ),
              child: const Text('Preview savings'),
            ),
            if (_preview != null) ...<Widget>[
              const SizedBox(height: AppSpacing.sm),
              Text(
                (_preview!['eligible'] == true)
                    ? 'Original ₦${IleFormatters.formatInteger((_preview!['originalAccommodationSubtotal'] as num?)?.toInt() ?? 0)} · Discount −₦${IleFormatters.formatInteger((_preview!['discountAmount'] as num?)?.toInt() ?? 0)} · Guest ₦${IleFormatters.formatInteger((_preview!['discountedAccommodationSubtotal'] as num?)?.toInt() ?? 0)}'
                    : 'Not eligible for these dates',
                style: AppTypography.supporting,
              ),
            ],
            const SizedBox(height: AppSpacing.lg),
            IleButton(
              label: _saving ? 'Saving…' : 'Save',
              onPressed: _saving ? null : _save,
              isExpanded: true,
              isLoading: _saving,
            ),
          ],
        ),
      ),
    );
  }
}
