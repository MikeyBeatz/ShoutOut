// Test-only entrypoint for tools/run_registration_autofill.mjs. No Firebase.
import 'dart:js_interop';

import 'package:flutter/material.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/business_registration.dart';
import 'package:shoutout/l10n/app_localizations.dart';
import 'package:shoutout/l10n/delegates.dart';

@JS('registrationControl')
external set _registrationControl(JSFunction callback);

void main() {
  runApp(
    MaterialApp(
      locale: const Locale('cs'),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: appLocalizationDelegates,
      home: Uri.base.queryParameters.containsKey('business')
          ? const BusinessRegistrationPage()
          : const SignInPage(),
    ),
  );
  _registrationControl = _control.toJS;
}

// Return widget positions for real mouse events, without turning on semantics
// (which would replace the browser's regular text editing strategy).
JSAny? _control(JSString action, JSNumber index) {
  final fields = <Element>[], buttons = <Element>[], register = <Element>[];
  void visit(Element e) {
    final widget = e.widget;
    if (widget is TextField &&
        (widget.autofillHints?.any(
              (hint) =>
                  hint == AutofillHints.password ||
                  hint == AutofillHints.newPassword,
            ) ??
            false)) {
      fields.add(e);
    }
    if (widget is IconButton &&
        widget.icon is Icon &&
        [
          Icons.visibility_off_outlined,
          Icons.visibility_outlined,
        ].contains((widget.icon as Icon).icon)) {
      buttons.add(e);
    }
    if (widget is Text && widget.data == 'Vytvořit nový účet') register.add(e);
    e.visitChildren(visit);
  }

  visit(WidgetsBinding.instance.rootElement!);
  final target = switch (action.toDart) {
    'toggle' => buttons,
    'register' => register,
    _ => fields,
  };
  if (target.length <= index.toDartInt) return null;
  final element = target[index.toDartInt];
  if (action.toDart == 'reveal') {
    Scrollable.ensureVisible(element, alignment: .5);
    return true.toJS;
  }
  final box = element.findRenderObject()! as RenderBox;
  final point = box.localToGlobal(box.size.center(Offset.zero));
  return {
    'x': point.dx,
    'y': point.dy,
    'hidden': element.widget is TextField
        ? (element.widget as TextField).obscureText
        : null,
  }.jsify();
}
