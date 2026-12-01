import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:internpulse/shared/widgets/logo_splash_overlay.dart';

void main() {
  testWidgets('LogoSplashOverlay renders brand logo and calls onCompleted',
      (WidgetTester tester) async {
    bool completed = false;

    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);

    await tester.pumpWidget(
      MaterialApp(
        home: LogoSplashOverlay(
          displayDuration: const Duration(milliseconds: 300),
          onCompleted: () => completed = true,
        ),
      ),
    );

    expect(find.byType(Image), findsOneWidget);
    expect(find.text('Sri Manakula Vinayagar Medical College & Hospital'),
        findsOneWidget);
    expect(completed, isFalse);

    await tester.pump(const Duration(milliseconds: 310));
    await tester.pump(const Duration(milliseconds: 400));

    expect(completed, isTrue);
  });
}
