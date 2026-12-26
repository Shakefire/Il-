import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ile_mobile/core/constants/app_strings.dart';
import 'package:ile_mobile/features/auth/welcome_screen.dart';

void main() {
  testWidgets('Option 1 welcome shows logo, headline, and three actions',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: WelcomeScreen()),
    );

    // Brand is logo-first (Semantics); text fallback only on asset error.
    expect(find.bySemanticsLabel('Ilé logo'), findsOneWidget);
    expect(find.text(AppStrings.welcomeHeadline), findsOneWidget);
    expect(find.text(AppStrings.welcomeSupporting), findsOneWidget);
    expect(find.text(AppStrings.signIn), findsOneWidget);
    expect(find.text(AppStrings.signUp), findsOneWidget);
    expect(find.text(AppStrings.browseApartments), findsOneWidget);
    expect(AppStrings.welcomeHeadline, 'Find a place to call home.');
    expect(
      AppStrings.welcomeSupporting,
      'Discover comfortable stays, apartments and homes.',
    );
  });

  test('Autofill hints contract for email and password', () {
    expect(AutofillHints.email, isNotEmpty);
    expect(AutofillHints.password, isNotEmpty);
    expect(AutofillHints.newPassword, isNotEmpty);
  });
}
