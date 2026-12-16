import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../shared/widgets/editorial_chrome.dart';
import 'legal_models.dart';

class LegalScreen extends StatefulWidget {
  const LegalScreen({
    super.key,
    required this.policyId,
  });

  final String policyId;

  @override
  State<LegalScreen> createState() => _LegalScreenState();
}

class _LegalScreenState extends State<LegalScreen> {
  LegalDocument? _document;
  LegalPolicyBundle? _bundle;
  LegalAcceptanceStatus? _acceptanceStatus;
  bool _loading = true;
  bool _accepting = false;
  bool _confirmed = false;
  String? _error;
  String? _acceptanceError;
  bool _offline = false;

  final ScrollController _scrollController = ScrollController();
  final Map<String, GlobalKey> _sectionKeys = <String, GlobalKey>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant LegalScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.policyId != widget.policyId) {
      _confirmed = false;
      _acceptanceError = null;
      _load();
    }
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
      _offline = false;
      _document = null;
      _acceptanceStatus = null;
    });

    try {
      final IleApi api = context.read<IleApi>();
      final results = await Future.wait<dynamic>(<Future<dynamic>>[
        api.getLegalPolicy(widget.policyId),
        api.listLegalPolicies(),
        api.getLegalAcceptanceStatus(),
      ]);
      if (!mounted) return;
      setState(() {
        _document = results[0] as LegalDocument;
        _bundle = results[1] as LegalPolicyBundle;
        _acceptanceStatus = results[2] as LegalAcceptanceStatus;
        _sectionKeys.clear();
        for (final section in _document!.sections) {
          _sectionKeys[section.id] = GlobalKey();
        }
        _loading = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      if (err.statusCode == 401 || err.statusCode == 403) {
        await _loadPublicPolicy();
        return;
      }
      setState(() {
        _loading = false;
        _offline = err.statusCode >= 500 || err.statusCode == 0;
        _error = err.message;
      });
    } on TimeoutException {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _offline = true;
        _error = 'Unable to reach Ilé while loading this policy.';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _offline = true;
        _error = 'You may be offline. Check your connection and try again.';
      });
    }
  }

  Future<void> _loadPublicPolicy() async {
    try {
      final IleApi api = context.read<IleApi>();
      final results = await Future.wait<dynamic>(<Future<dynamic>>[
        api.getLegalPolicy(widget.policyId),
        api.listLegalPolicies(),
      ]);
      if (!mounted) return;
      setState(() {
        _document = results[0] as LegalDocument;
        _bundle = results[1] as LegalPolicyBundle;
        _acceptanceStatus = null;
        _sectionKeys.clear();
        for (final section in _document!.sections) {
          _sectionKeys[section.id] = GlobalKey();
        }
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _offline = true;
        _error = 'You may be offline. Check your connection and try again.';
      });
    }
  }

  PendingPolicyUpdate? get _pendingUpdate {
    final String id = _document?.id ?? widget.policyId;
    for (final update in _acceptanceStatus?.pendingUpdates ?? <PendingPolicyUpdate>[]) {
      if (update.policyId == id) return update;
    }
    return null;
  }

  Future<void> _acceptCurrentPolicy(PendingPolicyUpdate update) async {
    if (!_confirmed || _accepting) return;
    setState(() {
      _accepting = true;
      _acceptanceError = null;
    });
    try {
      await context.read<IleApi>().acceptLegalPolicies(
        acceptances: <Map<String, String>>[
          <String, String>{
            'policyId': update.policyId,
            'policyVersion': update.currentVersion,
          },
        ],
        source: 'mobile_reaccept',
      );
      if (!mounted) return;
      final List<PendingPolicyUpdate> remaining =
          (_acceptanceStatus?.pendingUpdates ?? <PendingPolicyUpdate>[])
              .where((PendingPolicyUpdate item) => item.policyId != update.policyId)
              .toList();
      setState(() {
        _acceptanceStatus =
            LegalAcceptanceStatus(pendingUpdates: remaining);
        _confirmed = false;
        _accepting = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _acceptanceError = err.message;
        _accepting = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _acceptanceError =
            'Acceptance could not be recorded. Check your connection and try again.';
        _accepting = false;
      });
    }
  }

  Future<void> _scrollToSection(String id) async {
    final GlobalKey? key = _sectionKeys[id];
    if (key?.currentContext != null) {
      await Scrollable.ensureVisible(
        key!.currentContext!,
        duration: const Duration(milliseconds: 350),
        curve: Curves.easeInOut,
        alignment: 0.08,
      );
    }
  }

  Future<void> _openTableOfContents() async {
    final LegalDocument? document = _document;
    if (document == null) return;
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (BuildContext sheetContext) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.screenHorizontal,
              AppSpacing.lg,
              AppSpacing.screenHorizontal,
              AppSpacing.lg,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text('Contents', style: AppTypography.cardTitle),
                const SizedBox(height: AppSpacing.sm),
                Flexible(
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: document.sections.length,
                    separatorBuilder: (context, index) => const Divider(height: 1),
                    itemBuilder: (BuildContext context, int index) {
                      final LegalSection section = document.sections[index];
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          '${section.number}. ${section.title}',
                          style: AppTypography.supporting.copyWith(
                            color: AppColors.foreground,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        onTap: () {
                          Navigator.of(sheetContext).pop();
                          _scrollToSection(section.id);
                        },
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final String title = _document?.title ??
        const <String, String>{
          'terms': 'Terms of Service',
          'privacy': 'Privacy Policy',
          'host-policy': 'Host Policy',
          'guest-policy': 'Guest Policy',
          'refund-policy': 'Refund Policy',
        }[widget.policyId] ??
        'Legal Policy';

    return Scaffold(
      backgroundColor: EditorialColors.background,
      body: SafeArea(
        bottom: false,
        child: Column(
          children: <Widget>[
            EditorialToolbar(title: title),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                      ? _buildErrorState()
                      : _document == null || _document!.sections.isEmpty
                          ? _buildEmptyState()
                          : _buildDocument(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildErrorState() {
    return ListView(
      padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
      children: <Widget>[
        const SizedBox(height: 80),
        Icon(
          _offline ? Icons.cloud_off_outlined : Icons.error_outline_rounded,
          size: 36,
          color: EditorialColors.inkMuted,
        ),
        const SizedBox(height: AppSpacing.md),
        Text(
          _offline ? 'Policy unavailable offline' : 'Policy could not be loaded',
          style: AppTypography.cardTitle,
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: AppSpacing.sm),
        Text(
          _error ?? 'Please try again.',
          style: AppTypography.supporting,
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: AppSpacing.lg),
        Center(
          child: FilledButton(
            onPressed: _load,
            child: const Text('Try again'),
          ),
        ),
      ],
    );
  }

  Widget _buildEmptyState() {
    return ListView(
      padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
      children: <Widget>[
        const SizedBox(height: 80),
        Text(
          'No policy content is available',
          style: AppTypography.cardTitle,
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: AppSpacing.sm),
        Text(
          'This policy could not be opened because no published content was returned.',
          style: AppTypography.supporting,
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: AppSpacing.lg),
        Center(
          child: FilledButton(
            onPressed: _load,
            child: const Text('Reload'),
          ),
        ),
      ],
    );
  }

  Widget _buildDocument() {
    final LegalDocument document = _document!;
    final PendingPolicyUpdate? pending = _pendingUpdate;
    return ListView(
      controller: _scrollController,
      padding: EdgeInsets.fromLTRB(
        AppSpacing.screenHorizontal,
        AppSpacing.lg,
        AppSpacing.screenHorizontal,
        MediaQuery.paddingOf(context).bottom + AppSpacing.xxl,
      ),
      children: <Widget>[
        Text(
          document.documentHeading,
          style: AppTypography.cardTitle.copyWith(fontSize: 28),
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          'Effective ${document.effectiveDate}  ·  Last updated ${document.lastUpdated}',
          style: AppTypography.caption.copyWith(color: EditorialColors.inkMuted),
        ),
        Text(
          'Version ${document.version}',
          style: AppTypography.caption.copyWith(color: EditorialColors.inkMuted),
        ),
        const SizedBox(height: AppSpacing.lg),
        _buildPolicyNavigation(),
        const SizedBox(height: AppSpacing.sm),
        OutlinedButton.icon(
          onPressed: _openTableOfContents,
          icon: const Icon(Icons.menu_book_outlined),
          label: const Text('Table of contents'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
            alignment: Alignment.centerLeft,
          ),
        ),
        if (pending != null) ...<Widget>[
          const SizedBox(height: AppSpacing.lg),
          _buildAcceptancePrompt(pending),
        ],
        const SizedBox(height: AppSpacing.lg),
        for (final paragraph in document.preamble) ...<Widget>[
          Text(
            paragraph,
            style: AppTypography.supporting.copyWith(
              height: 1.72,
              color: EditorialColors.ink,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
        ],
        for (final section in document.sections) ...<Widget>[
          const SizedBox(height: AppSpacing.lg),
          Container(
            key: _sectionKeys[section.id],
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                if (section.group != null && section.group!.isNotEmpty) ...<Widget>[
                  Text(
                    section.group!,
                    style: AppTypography.caption.copyWith(
                      color: EditorialColors.brand,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.2,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                ],
                Text(
                  '${section.number}. ${section.title}',
                  style: AppTypography.cardTitle.copyWith(fontSize: 22),
                ),
                const SizedBox(height: AppSpacing.md),
                for (final block in section.blocks) _buildBlock(block),
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildPolicyNavigation() {
    final List<LegalPolicySummary> policies =
        _bundle?.policies ?? <LegalPolicySummary>[];
    return SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: policies.length,
        separatorBuilder: (context, index) => const SizedBox(width: AppSpacing.xs),
        itemBuilder: (BuildContext context, int index) {
          final LegalPolicySummary policy = policies[index];
          final bool active = policy.id == widget.policyId;
          return ChoiceChip(
            label: Text(policy.shortTitle),
            selected: active,
            onSelected: active
                ? null
                : (_) {
                    context.push(policy.route);
                  },
          );
        },
      ),
    );
  }

  Widget _buildAcceptancePrompt(PendingPolicyUpdate pending) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            'Updated terms require confirmation',
            style: AppTypography.supporting.copyWith(
              color: EditorialColors.ink,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            'This policy changed from version ${pending.acceptedVersion} to ${pending.currentVersion}. '
            'Review the document and confirm explicitly below.',
            style: AppTypography.supporting,
          ),
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: _confirmed,
            onChanged: _accepting
                ? null
                : (bool? value) {
                    setState(() {
                      _confirmed = value ?? false;
                      _acceptanceError = null;
                    });
                  },
            title: Text(
              'I have reviewed and accept this updated policy',
              style: AppTypography.supporting,
            ),
          ),
          if (_acceptanceError != null)
            Text(
              _acceptanceError!,
              style: AppTypography.caption.copyWith(
                color: AppColors.criticalText,
              ),
            ),
          const SizedBox(height: AppSpacing.sm),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed:
                  _confirmed && !_accepting ? () => _acceptCurrentPolicy(pending) : null,
              child: Text(_accepting ? 'Recording…' : 'Confirm acceptance'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBlock(LegalBlock block) {
    if (block.type == 'subsection') {
      return Padding(
        padding: const EdgeInsets.only(bottom: AppSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              '${block.number ?? ''} ${block.title ?? ''}'.trim(),
              style: AppTypography.supporting.copyWith(
                color: EditorialColors.ink,
                fontSize: 17,
                height: 1.4,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            for (final child in block.blocks ?? <LegalBlock>[]) ...<Widget>[
              _buildBlock(child),
              const SizedBox(height: AppSpacing.sm),
            ],
          ],
        ),
      );
    }
    if (block.type == 'list') {
      return Padding(
        padding: const EdgeInsets.only(left: AppSpacing.sm),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            for (final item in block.items ?? <String>[])
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.xs),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    const Text('•  '),
                    Expanded(
                      child: Text(
                        item,
                        style: AppTypography.supporting.copyWith(height: 1.72),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      );
    }
    return Text(
      block.text ?? '',
      style: AppTypography.supporting.copyWith(
        height: 1.72,
        color: EditorialColors.ink,
      ),
    );
  }
}
