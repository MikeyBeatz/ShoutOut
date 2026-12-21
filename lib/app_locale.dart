import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

const languageNames = <String, String>{
  'cs': 'Čeština',
  'en': 'English',
  'de': 'Deutsch',
  'pl': 'Polski',
  'sk': 'Slovenčina',
  'uk': 'Українська',
  'vi': 'Tiếng Việt',
  'it': 'Italiano',
  'fr': 'Français',
  'eo': 'Esperanto',
};

/// A deliberate device choice wins over the account's default language.
/// Neither restoring nor choosing a language writes to another user's profile.
class AppLocaleController extends ValueNotifier<Locale?> {
  AppLocaleController({
    Future<String?> Function()? read,
    Future<void> Function(String)? write,
  }) : _read = read ?? (() => SharedPreferencesAsync().getString(storageKey)),
       _write =
           write ??
           ((language) =>
               SharedPreferencesAsync().setString(storageKey, language)),
       super(null);

  static const storageKey = 'shoutout.language';
  final Future<String?> Function() _read;
  final Future<void> Function(String) _write;
  bool _deviceChoice = false;
  int _revision = 0;
  Future<void> _saving = Future<void>.value();
  bool get hasDeviceChoice => _deviceChoice;

  Future<void> restore() async {
    final revision = _revision;
    try {
      final language = await _read().timeout(const Duration(seconds: 2));
      if (revision != _revision || !languageNames.containsKey(language)) return;
      _deviceChoice = true;
      value = Locale(language!);
    } catch (_) {
      // A blocked local store must not prevent sign-in or account deletion.
      debugPrint('Language preference restore failed.');
    }
  }

  Future<bool> select(String language) async {
    if (!languageNames.containsKey(language)) {
      throw ArgumentError.value(language, 'language');
    }
    _revision++;
    _deviceChoice = true;
    value = Locale(language);
    var saved = true;
    _saving = _saving.then((_) async {
      try {
        await _write(language);
      } catch (_) {
        saved = false;
      }
    });
    await _saving;
    return saved;
  }

  /// The settings page can close while the account write is in flight.
  /// A late acknowledgement must not change a newer selection or session.
  /// Null means the request was superseded.
  Future<bool?> selectForProfile(
    String language, {
    required bool Function() isCurrent,
    required Future<void> Function(String) update,
  }) async {
    if (!isCurrent()) return null;
    if (!languageNames.containsKey(language)) {
      throw ArgumentError.value(language, 'language');
    }
    final revision = ++_revision;
    try {
      await update(language);
    } catch (_) {
      if (!isCurrent() || revision != _revision) return null;
      rethrow;
    }
    if (!isCurrent() || revision != _revision) return null;
    return select(language);
  }

  void useProfile(Object? language) {
    if (!_deviceChoice &&
        language is String &&
        languageNames.containsKey(language)) {
      value = Locale(language);
    }
  }

  void signedOut() {
    if (!_deviceChoice) value = null;
  }
}

final appLocale = AppLocaleController();
