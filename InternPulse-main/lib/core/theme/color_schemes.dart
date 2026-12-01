import 'package:flutter/material.dart';

/// Institutional color palette derived from the official SMVMCH/InternPulse logo
/// Primary Blue: #3A4482 | Accent Gold: #DBA328
class PulseColors {
  PulseColors._();

  // Primary Brand Blue (#3A4482)
  static const Color primary = Color(0xFF3A4482);
  static const Color onPrimary = Color(0xFFFFFFFF);
  static const Color primaryContainer = Color(0xFF2D3566);
  static const Color onPrimaryContainer = Color(0xFFEEF0F8);
  static const Color primaryFixed = Color(0xFFEEF0F8);
  static const Color primaryFixedDim = Color(0xFFD5DAF0);
  static const Color onPrimaryFixed = Color(0xFF1F264D);
  static const Color onPrimaryFixedVariant = Color(0xFF3A4482);

  // Secondary Brand Gold (#DBA328)
  static const Color secondary = Color(0xFFDBA328);
  static const Color onSecondary = Color(0xFFFFFFFF);
  static const Color secondaryContainer = Color(0xFFFCF6E8);
  static const Color onSecondaryContainer = Color(0xFF7A5910);
  static const Color secondaryFixed = Color(0xFFFCF6E8);
  static const Color secondaryFixedDim = Color(0xFFF3DFAF);
  static const Color onSecondaryFixed = Color(0xFF5C4209);
  static const Color onSecondaryFixedVariant = Color(0xFF9C7216);

  // Tertiary
  static const Color tertiary = Color(0xFF525252);
  static const Color onTertiary = Color(0xFFFFFFFF);
  static const Color tertiaryContainer = Color(0xFFF5F5F5);
  static const Color onTertiaryContainer = Color(0xFF262626);
  static const Color tertiaryFixed = Color(0xFFF5F5F5);
  static const Color tertiaryFixedDim = Color(0xFFE5E5E5);
  static const Color onTertiaryFixed = Color(0xFF171717);
  static const Color onTertiaryFixedVariant = Color(0xFF404040);

  // Clean Neutral Surfaces & Background
  static const Color background = Color(0xFFFAFAFA);
  static const Color onBackground = Color(0xFF171717);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color onSurface = Color(0xFF171717);
  static const Color surfaceVariant = Color(0xFFE5E5E5);
  static const Color onSurfaceVariant = Color(0xFF525252);
  static const Color surfaceDim = Color(0xFFE5E5E5);
  static const Color surfaceBright = Color(0xFFFFFFFF);
  static const Color surfaceContainerLowest = Color(0xFFFFFFFF);
  static const Color surfaceContainerLow = Color(0xFFFAFAFA);
  static const Color surfaceContainer = Color(0xFFF5F5F5);
  static const Color surfaceContainerHigh = Color(0xFFE5E5E5);
  static const Color surfaceContainerHighest = Color(0xFFD4D4D4);

  // Outlines & Borders
  static const Color outline = Color(0xFF737373);
  static const Color outlineVariant = Color(0xFFE5E5E5);

  // Status & Error (aligned to logo palette)
  static const Color error = Color(0xFF991B1B);
  static const Color onError = Color(0xFFFFFFFF);
  static const Color errorContainer = Color(0xFFFEE2E2);
  static const Color onErrorContainer = Color(0xFF7F1D1D);

  static const Color success = Color(0xFF3A4482);
  static const Color successContainer = Color(0xFFEEF0F8);
  static const Color warning = Color(0xFFDBA328);
  static const Color warningContainer = Color(0xFFFCF6E8);
}
