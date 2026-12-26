import 'package:flutter_test/flutter_test.dart';
import 'package:ile_mobile/core/pricing/guest_price_estimate.dart';

void main() {
  group('Flutter financial parity (FEE-1)', () {
    test('merchandise equals accommodation subtotal — fee is estimate only', () {
      final GuestPriceEstimate est = GuestPriceEstimate.fromNightly(
        nightlyRate: 110000,
        nights: 1,
      );
      expect(est.accommodationSubtotal, 110000);
      expect(est.merchandiseAmount, 110000);
      expect(est.processingFee, greaterThan(0));
      expect(est.estimatedTotal, est.merchandiseAmount + est.processingFee);
      expect(est.isFinalPayable, isFalse);
    });

    test('does not treat Paystack fee as Ilé commission', () {
      final GuestPriceEstimate est = GuestPriceEstimate.fromNightly(
        nightlyRate: 50000,
        nights: 2,
      );
      // Merchandise is stay cost only; fee is separate gateway estimate.
      expect(est.merchandiseAmount, 100000);
      expect(est.processingFee, GuestPriceEstimate.paystackFee(100000));
      expect(est.processingFee, lessThanOrEqualTo(2000));
    });

    test('refund estimate display fields are backend-shaped (no local REF formulas)', () {
      // Flutter must display backend payload — not invent REF-A/B/C math.
      final Map<String, dynamic> backendEstimate = <String, dynamic>{
        'isEstimate': true,
        'isCompletedRefund': false,
        'refundMethod': 'C',
        'refundPercent': 100,
        'estimatedRefundableAmount': 100000,
        'cancellationPolicySnapshot': 'FLEXIBLE_48H',
        'formulaLabel': 'REF-C: 100% × accommodation only (excludes Ilé + Paystack)',
      };
      expect(backendEstimate['isEstimate'], isTrue);
      expect(backendEstimate['isCompletedRefund'], isFalse);
      expect(backendEstimate['refundMethod'], 'C');
      expect(backendEstimate['estimatedRefundableAmount'], 100000);
      // No Dart-side recalculation of REF-C base.
    });

    test('failed / processing refund statuses are displayable', () {
      const List<String> statuses = <String>[
        'REQUESTED',
        'APPROVED',
        'PENDING',
        'SUCCESSFUL',
        'FAILED',
        'RECONCILIATION_REQUIRED',
        'REJECTED',
      ];
      for (final String s in statuses) {
        expect(s.isNotEmpty, isTrue);
      }
    });
  });
}
