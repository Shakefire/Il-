/// Display-only stay estimate.
///
/// After FEE-1 / F0.5: merchandise = accommodation (host + Ilé commission embedded).
/// Paystack fee is customer-borne at checkout (dashboard ON) — shown as an estimate
/// only, never as an Ilé fee and never written into initialize amount.
///
/// Final payable amount is the server `totalAmount` after payment verify.
const String reviewNoPaymentCopy =
    'No payment yet. You only pay after the host accepts. Merchandise is accommodation only; any Paystack fee is estimated until checkout.';

class GuestPriceEstimate {
  const GuestPriceEstimate({
    required this.nightlyRate,
    required this.nights,
    required this.accommodationSubtotal,
    required this.processingFee,
    required this.estimatedTotal,
    this.merchandise,
  });

  final int nightlyRate;
  final int nights;
  final int accommodationSubtotal;
  /// Estimated Paystack fee (display only — customer-borne at gateway).
  final int processingFee;
  /// Merchandise + estimated gateway fee (not the initialize amount).
  final int estimatedTotal;
  /// Merchandise charged to Paystack initialize (Acc + Ilé). Defaults to subtotal.
  final int? merchandise;

  int get merchandiseAmount => merchandise ?? accommodationSubtotal;

  /// Always false: this object is never the charge amount.
  bool get isFinalPayable => false;

  static int paystackFee(int subtotal) {
    if (subtotal <= 0) return 0;
    final int fee;
    if (subtotal < 2500) {
      fee = (subtotal / 0.985).ceil() - subtotal;
    } else {
      fee = ((subtotal + 100) / 0.985).ceil() - subtotal;
    }
    return fee > 2000 ? 2000 : fee;
  }

  static GuestPriceEstimate fromNightly({
    required int nightlyRate,
    required int nights,
  }) {
    final int safeNightly = nightlyRate < 0 ? 0 : nightlyRate;
    final int safeNights = nights < 0 ? 0 : nights;
    final int subtotal = safeNightly * safeNights;
    final int fee = paystackFee(subtotal);
    return GuestPriceEstimate(
      nightlyRate: safeNightly,
      nights: safeNights,
      accommodationSubtotal: subtotal,
      merchandise: subtotal,
      processingFee: fee,
      // Guest card estimate ≈ merchandise + customer-borne fee (not app gross-up into Ilé).
      estimatedTotal: subtotal + fee,
    );
  }
}
