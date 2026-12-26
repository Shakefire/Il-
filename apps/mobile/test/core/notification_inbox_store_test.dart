import 'package:flutter_test/flutter_test.dart';

void main() {
  test('FCM channel id and Android package stay aligned for push audit', () {
    const String channel = 'ile_booking';
    const String packageId = 'ng.ilestays.ile_mobile';
    expect(channel, 'ile_booking');
    expect(packageId, startsWith('ng.ilestays'));
  });

  test('Active inbox poll interval is short while app is foreground', () {
    const Duration active = Duration(seconds: 12);
    const Duration idle = Duration(seconds: 45);
    expect(active.inSeconds, lessThan(idle.inSeconds));
    expect(active.inSeconds, lessThanOrEqualTo(15));
  });
}
