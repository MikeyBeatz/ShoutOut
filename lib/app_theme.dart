import 'package:flutter/material.dart';

final ValueNotifier<ThemeMode> appThemeMode = ValueNotifier(ThemeMode.system);

/// Shared by the recipient's restriction notice and active moderation records.
Color activeSanctionSurface(ColorScheme colors) =>
    Color.alphaBlend(colors.error.withValues(alpha: .08), colors.surface);

ThemeMode themeModeFromProfile(String? value) => switch (value) {
  'light' => ThemeMode.light,
  'dark' => ThemeMode.dark,
  _ => ThemeMode.system,
};

String profileValueFromThemeMode(ThemeMode mode) => switch (mode) {
  ThemeMode.light => 'light',
  ThemeMode.dark => 'dark',
  ThemeMode.system => 'system',
};
