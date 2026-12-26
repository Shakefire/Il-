import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../app/app_colors.dart';
import '../../app/app_spacing.dart';
import '../../app/app_typography.dart';
import '../../core/api/api_client.dart';
import '../../core/api/ile_api.dart';
import '../../shared/widgets/ile_button.dart';
import '../../shared/widgets/ile_error_state.dart';
import '../../shared/widgets/ile_loading_indicator.dart';
import 'host_chrome.dart';

/// Popular Nigerian bank codes to show first in the selector.
const List<String> _popularCodes = <String>[
  '058', // GTBank
  '044', // Access Bank
  '057', // Zenith Bank
  '011', // First Bank
  '033', // UBA
  '070', // Fidelity Bank
  '221', // Stanbic IBTC
  '035', // Wema Bank
];

class HostBankScreen extends StatefulWidget {
  const HostBankScreen({super.key});

  @override
  State<HostBankScreen> createState() => _HostBankScreenState();
}

class _HostBankScreenState extends State<HostBankScreen> {
  bool _loading = true;
  bool _verifying = false;
  bool _saving = false;
  String? _error;
  String? _notice;
  Map<String, dynamic>? _existingAccount;
  List<Map<String, dynamic>> _banks = <Map<String, dynamic>>[];

  // Bank selection
  Map<String, dynamic>? _selectedBank;
  final TextEditingController _bankSearchCtrl = TextEditingController();

  // Account number
  final TextEditingController _accountCtrl = TextEditingController();
  String? _accountError;

  // Verification
  String? _resolvedName;
  String? _verifyError;

  @override
  void initState() {
    super.initState();
    _load();
    _bankSearchCtrl.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _bankSearchCtrl.dispose();
    _accountCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final IleApi api = context.read<IleApi>();
      final List<dynamic> results = await Future.wait(<Future<dynamic>>[
        api.getHostPayoutAccount(),
        api.getNigerianBanks(),
      ]);
      if (!mounted) return;
      final Map<String, dynamic> res =
          Map<String, dynamic>.from(results[0] as Map);
      final Map<String, dynamic>? account = res['account'] is Map
          ? Map<String, dynamic>.from(res['account'] as Map)
          : (res['bank'] is Map
              ? Map<String, dynamic>.from(res['bank'] as Map)
              : null);

      final List<Map<String, dynamic>> rawBanks =
          (results[1] as List).cast<Map<String, dynamic>>();

      // Sort: popular banks first, then alphabetical
      final List<Map<String, dynamic>> popularBanks = rawBanks
          .where(
            (Map<String, dynamic> b) =>
                _popularCodes.contains(b['code']?.toString()),
          )
          .toList()
        ..sort(
          (Map<String, dynamic> a, Map<String, dynamic> b) =>
              _popularCodes.indexOf(a['code']?.toString() ?? '') -
              _popularCodes.indexOf(b['code']?.toString() ?? ''),
        );
      final List<Map<String, dynamic>> otherBanks = rawBanks
          .where(
            (Map<String, dynamic> b) =>
                !_popularCodes.contains(b['code']?.toString()),
          )
          .toList()
        ..sort(
          (Map<String, dynamic> a, Map<String, dynamic> b) =>
              (a['name']?.toString() ?? '')
                  .compareTo(b['name']?.toString() ?? ''),
        );
      final List<Map<String, dynamic>> sorted = <Map<String, dynamic>>[
        ...popularBanks,
        ...otherBanks,
      ];

      // Pre-select existing bank
      Map<String, dynamic>? preSelectedBank;
      if (account?['bankCode'] != null) {
        try {
          preSelectedBank = sorted.firstWhere(
            (Map<String, dynamic> b) =>
                b['code']?.toString() == account!['bankCode']?.toString(),
          );
        } catch (_) {}
      }

      setState(() {
        _existingAccount = account;
        _banks = sorted;
        _selectedBank = preSelectedBank;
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

  List<Map<String, dynamic>> get _visibleBanks {
    final String query = _bankSearchCtrl.text.trim().toLowerCase();
    if (query.isEmpty) return _banks;
    return _banks.where((Map<String, dynamic> b) {
      final String name = (b['name']?.toString() ?? '').toLowerCase();
      final String code = (b['code']?.toString() ?? '').toLowerCase();
      return name.contains(query) || code.contains(query);
    }).toList();
  }

  bool get _canVerify {
    return _selectedBank != null &&
        _accountCtrl.text.trim().length == 10;
  }

  bool get _canSave => _resolvedName != null;

  Future<void> _verify() async {
    if (!_canVerify || _verifying) return;
    setState(() {
      _verifying = true;
      _verifyError = null;
      _resolvedName = null;
    });
    try {
      final Map<String, dynamic> res =
          await context.read<IleApi>().resolveBankAccount(
                bankCode: _selectedBank!['code']!.toString(),
                accountNumber: _accountCtrl.text.trim(),
              );
      if (!mounted) return;
      final String? name =
          res['accountName']?.toString() ?? res['account_name']?.toString();
      setState(() {
        _resolvedName = name;
        _verifyError = name == null ? 'Could not resolve account name.' : null;
        _verifying = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _verifyError = err.message;
        _verifying = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _verifyError = err.toString();
        _verifying = false;
      });
    }
  }

  Future<void> _save() async {
    if (!_canSave || _saving) return;
    setState(() {
      _saving = true;
      _notice = null;
    });
    try {
      final Map<String, dynamic> res =
          await context.read<IleApi>().updateHostPayoutAccount(
                bankCode: _selectedBank!['code']!.toString(),
                accountNumber: _accountCtrl.text.trim(),
              );
      if (!mounted) return;
      setState(() {
        _notice = res['message']?.toString() ?? 'Payout account saved.';
        _saving = false;
      });
      await _load();
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _notice = err.message;
        _saving = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _notice = err.toString();
        _saving = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: const HostChromeAppBar(
        title: 'Payout Account',
        showBack: true,
        showProfile: false,
      ),
      body: _loading
          ? const Center(child: IleLoadingIndicator())
          : _error != null
              ? IleErrorState(
                  title: 'Could not load bank account',
                  message: _error!,
                  onRetry: _load,
                )
              : ListView(
                  padding: const EdgeInsets.all(AppSpacing.screenHorizontal),
                  children: <Widget>[
                    // Existing account summary
                    if (_existingAccount != null) ...<Widget>[
                      _ExistingAccountCard(account: _existingAccount!),
                      const SizedBox(height: AppSpacing.xl),
                    ],

                    // ── Bank Section ─────────────────────────────────────
                    Text('Bank', style: AppTypography.bodyMedium),
                    const SizedBox(height: AppSpacing.xs),
                    TextField(
                      controller: _bankSearchCtrl,
                      decoration: InputDecoration(
                        hintText: 'Search banks…',
                        prefixIcon: const Icon(Icons.search, size: 20),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.md,
                          vertical: 10,
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.xs),

                    // Scrollable bank list
                    Container(
                      constraints: const BoxConstraints(maxHeight: 180),
                      decoration: BoxDecoration(
                        color: AppColors.surface,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: AppColors.border),
                      ),
                      child: _visibleBanks.isEmpty
                          ? const Center(
                              child: Padding(
                                padding: EdgeInsets.all(AppSpacing.md),
                                child: Text('No banks found.'),
                              ),
                            )
                          : ListView.separated(
                              shrinkWrap: true,
                              itemCount: _visibleBanks.length,
                              separatorBuilder: (_, _) => const Divider(
                                height: 1,
                                indent: AppSpacing.md,
                              ),
                              itemBuilder: (BuildContext context, int i) {
                                final Map<String, dynamic> bank =
                                    _visibleBanks[i];
                                final bool isSelected =
                                    _selectedBank?['code']?.toString() ==
                                        bank['code']?.toString();
                                return ListTile(
                                  dense: true,
                                  title: Text(
                                    bank['name']?.toString() ?? '',
                                    style: AppTypography.bodyMedium,
                                  ),
                                  trailing: isSelected
                                      ? const Icon(
                                          Icons.check,
                                          color: AppColors.emerald,
                                          size: 18,
                                        )
                                      : null,
                                  onTap: () {
                                    setState(() {
                                      _selectedBank = bank;
                                      _resolvedName = null;
                                      _verifyError = null;
                                    });
                                  },
                                );
                              },
                            ),
                    ),
                    const SizedBox(height: AppSpacing.xs),

                    // Selected bank display
                    if (_selectedBank != null)
                      Row(
                        children: <Widget>[
                          const Icon(Icons.check_circle_outline,
                              color: AppColors.emerald, size: 16),
                          const SizedBox(width: 6),
                          Text(
                            _selectedBank!['name']?.toString() ?? '',
                            style: AppTypography.supporting
                                .copyWith(color: AppColors.successText),
                          ),
                        ],
                      )
                    else
                      Text(
                        'Select a bank above.',
                        style: AppTypography.caption,
                      ),
                    const SizedBox(height: AppSpacing.xl),

                    // ── Account Number Section ───────────────────────────
                    Text('Account Number', style: AppTypography.bodyMedium),
                    const SizedBox(height: AppSpacing.xs),
                    TextField(
                      controller: _accountCtrl,
                      keyboardType: TextInputType.number,
                      maxLength: 10,
                      inputFormatters: <TextInputFormatter>[
                        FilteringTextInputFormatter.digitsOnly,
                      ],
                      decoration: InputDecoration(
                        hintText: '10-digit NUBAN',
                        errorText: _accountError,
                        counterText: '',
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      onChanged: (_) {
                        setState(() {
                          _resolvedName = null;
                          _verifyError = null;
                          _accountError = null;
                        });
                      },
                      onEditingComplete: () {
                        if (_accountCtrl.text.trim().length != 10) {
                          setState(
                            () => _accountError =
                                'Account number must be exactly 10 digits.',
                          );
                        }
                      },
                    ),
                    const SizedBox(height: AppSpacing.xl),

                    // ── Verify Section ───────────────────────────────────
                    IleButton(
                      label: _verifying ? 'Verifying…' : 'Verify Account',
                      onPressed: _canVerify && !_verifying ? _verify : null,
                      isLoading: _verifying,
                      isExpanded: true,
                      variant: IleButtonVariant.secondary,
                    ),

                    if (_verifyError != null) ...<Widget>[
                      const SizedBox(height: AppSpacing.sm),
                      Container(
                        padding: const EdgeInsets.all(AppSpacing.sm),
                        decoration: BoxDecoration(
                          color: AppColors.criticalBg,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppColors.criticalBorder),
                        ),
                        child: Text(
                          _verifyError!,
                          style: AppTypography.caption
                              .copyWith(color: AppColors.criticalText),
                        ),
                      ),
                    ],

                    if (_resolvedName != null) ...<Widget>[
                      const SizedBox(height: AppSpacing.sm),
                      Container(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        decoration: BoxDecoration(
                          color: AppColors.successBg,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppColors.successBorder),
                        ),
                        child: Row(
                          children: <Widget>[
                            const Icon(Icons.check_circle_outline,
                                color: AppColors.successText, size: 18),
                            const SizedBox(width: AppSpacing.xs),
                            Expanded(
                              child: Text(
                                _resolvedName!,
                                style: AppTypography.bodyMedium
                                    .copyWith(color: AppColors.successText),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: AppSpacing.xl),

                    // ── Save Section ─────────────────────────────────────
                    IleButton(
                      label: _saving ? 'Saving…' : 'Save Bank Account',
                      onPressed: _canSave && !_saving ? _save : null,
                      isLoading: _saving,
                      isExpanded: true,
                    ),

                    if (_notice != null) ...<Widget>[
                      const SizedBox(height: AppSpacing.sm),
                      Text(_notice!, style: AppTypography.supporting),
                    ],
                    const SizedBox(height: AppSpacing.xl),
                  ],
                ),
    );
  }
}

class _ExistingAccountCard extends StatelessWidget {
  const _ExistingAccountCard({required this.account});

  final Map<String, dynamic> account;

  String _maskNumber(String number) {
    if (number.length <= 4) return number;
    return '****${number.substring(number.length - 4)}';
  }

  @override
  Widget build(BuildContext context) {
    final String bankName = account['bankName']?.toString() ?? '';
    final String accountName = account['accountName']?.toString() ?? '';
    final String masked = account['accountNumberMasked']?.toString() ??
        _maskNumber(account['accountNumber']?.toString() ?? '');

    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.successBg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.successBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              const Icon(Icons.check_circle_outline,
                  color: AppColors.successText, size: 16),
              const SizedBox(width: 6),
              Text(
                'Current payout account',
                style: AppTypography.caption
                    .copyWith(color: AppColors.successText),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            '$bankName · $masked',
            style:
                AppTypography.bodyMedium.copyWith(color: AppColors.successText),
          ),
          if (accountName.isNotEmpty)
            Text(
              accountName,
              style: AppTypography.supporting
                  .copyWith(color: AppColors.successText),
            ),
        ],
      ),
    );
  }
}
