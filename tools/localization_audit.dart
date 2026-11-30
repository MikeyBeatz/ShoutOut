import 'dart:convert';
import 'dart:io';

import 'package:analyzer/dart/analysis/utilities.dart';
import 'package:analyzer/dart/ast/ast.dart';
import 'package:analyzer/dart/ast/visitor.dart';

const auditLanguages = ['en', 'de', 'pl', 'sk', 'uk', 'vi', 'it', 'fr', 'eo'];
const _helpers = {'tr', 'trArgs', 'businessTr', 'bugReportTr', 'translatedOr'};

Object? _constant(Expression? expression) {
  if (expression is StringLiteral) return expression.stringValue;
  if (expression is ListLiteral) {
    return expression.elements
        .map((e) => e is Expression ? _constant(e) : null)
        .toList();
  }
  if (expression is SetOrMapLiteral) {
    return {
      for (final e in expression.elements.whereType<MapLiteralEntry>())
        if (_constant(e.key) is String) _constant(e.key): _constant(e.value),
    };
  }
  return null;
}

class _Constants extends RecursiveAstVisitor<void> {
  final values = <String, Object?>{};
  @override
  void visitVariableDeclaration(VariableDeclaration node) {
    final value = _constant(node.initializer);
    if (value != null) values[node.name.lexeme] = value;
    super.visitVariableDeclaration(node);
  }
}

class _References extends RecursiveAstVisitor<void> {
  _References(this.file, this.source);
  final String file, source;
  final references = <Map<String, Object>>[];
  final dynamicReferences = <Map<String, Object>>[];
  final rawWidgetLabels = <Map<String, Object>>[];
  void _rawWidget(String name, ArgumentList arguments) {
    if (!const {'Text', 'SelectableText', 'TextSpan', 'Tab'}.contains(name)) {
      return;
    }
    for (final argument in arguments.arguments) {
      final value = argument is NamedExpression
          ? argument.expression
          : argument;
      if (value is StringLiteral &&
          RegExp(
            r'[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]',
          ).hasMatch(value.stringValue ?? '')) {
        rawWidgetLabels.add({
          'file': file,
          'line': '\n'.allMatches(source.substring(0, value.offset)).length + 1,
          'key': value.stringValue!,
          'problem': 'raw-widget-label',
        });
      }
    }
  }

  @override
  void visitInstanceCreationExpression(InstanceCreationExpression node) {
    _rawWidget(node.constructorName.type.name.lexeme, node.argumentList);
    super.visitInstanceCreationExpression(node);
  }

  void _fixedMessage(Expression expression) {
    if (expression is ConditionalExpression) {
      _fixedMessage(expression.thenExpression);
      _fixedMessage(expression.elseExpression);
    } else if (expression is StringLiteral &&
        RegExp(
          r'[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]',
        ).hasMatch(expression.stringValue ?? '')) {
      _key(expression, 'tr');
    }
  }

  @override
  void visitAssignmentExpression(AssignmentExpression node) {
    if (const {
      '_error',
      '_progress',
      '_authProgress',
    }.contains(node.leftHandSide.toSource())) {
      _fixedMessage(node.rightHandSide);
    }
    super.visitAssignmentExpression(node);
  }

  @override
  void visitNamedExpression(NamedExpression node) {
    if (const {
      'label',
      'title',
      'description',
      'emptyText',
      'fallback',
    }.contains(node.name.label.name)) {
      _fixedMessage(node.expression);
    }
    super.visitNamedExpression(node);
  }

  void _key(Expression expression, String helper) {
    if (expression is ConditionalExpression) {
      _key(expression.thenExpression, helper);
      _key(expression.elseExpression, helper);
      return;
    }
    final text = expression is StringLiteral ? expression.stringValue : null;
    final row = <String, Object>{
      'file': file,
      'line':
          '\n'.allMatches(source.substring(0, expression.offset)).length + 1,
      'helper': helper,
      'key': text ?? expression.toSource(),
    };
    (text == null ? dynamicReferences : references).add(row);
  }

  @override
  void visitMethodInvocation(MethodInvocation node) {
    _rawWidget(node.methodName.name, node.argumentList);
    if (_helpers.contains(node.methodName.name) &&
        node.argumentList.arguments.length > 1) {
      _key(node.argumentList.arguments[1], node.methodName.name);
    }
    super.visitMethodInvocation(node);
  }
}

Set<String> _parameters(String value) =>
    RegExp(r'\{\w+\}').allMatches(value).map((m) => m[0]!).toSet();

/// Read-only source audit. Dynamic data/labels are reported for review, never
/// claimed to be resolved by this syntactic scan. Widget regressions exercise
/// the actual helpers and dynamic archive/onboarding/notification paths.
Map<String, Object> auditLocalizations(String root) {
  final constants = <String, Map<String, Object?>>{};
  final references = <Map<String, Object>>[];
  final dynamicReferences = <Map<String, Object>>[];
  final rawWidgetLabels = <Map<String, Object>>[];
  for (final file
      in Directory('$root/lib')
          .listSync(recursive: true)
          .whereType<File>()
          .where((f) => f.path.endsWith('.dart'))) {
    final relative = file.path.substring(root.length + 1).replaceAll('\\', '/');
    if (relative.contains('app_localizations')) continue;
    final source = file.readAsStringSync();
    final unit = parseString(content: source, throwIfDiagnostics: true).unit;
    final scanner = _Constants();
    unit.accept(scanner);
    constants[relative] = scanner.values;
    if (!relative.startsWith('lib/l10n/')) {
      final visitor = _References(relative, source);
      unit.accept(visitor);
      references.addAll(visitor.references);
      dynamicReferences.addAll(visitor.dynamicReferences);
      rawWidgetLabels.addAll(visitor.rawWidgetLabels);
    }
  }
  Map<String, dynamic> map(String file, String name) =>
      Map<String, dynamic>.from(constants[file]?[name] as Map? ?? {});
  final base = <String, Map<String, dynamic>>{
    'en': map('lib/l10n/text.dart', '_english'),
    'de': map('lib/l10n/text.dart', '_german'),
    'pl': map('lib/l10n/text.dart', '_polish'),
    'sk': map('lib/l10n/text_sk.dart', 'slovakTranslations'),
    'uk': map('lib/l10n/text_uk.dart', 'ukrainianTranslations'),
    'vi': map('lib/l10n/text_vi.dart', 'vietnameseTranslations'),
  };
  final supplement = map(
    'lib/l10n/supplemental_translations.dart',
    'supplementalTranslations',
  );
  final additional = map(
    'lib/l10n/additional_translations.dart',
    'additionalTranslations',
  );
  final business = map('lib/l10n/business_text.dart', '_translations');
  final bug = map('lib/l10n/bug_report_text.dart', '_translations');
  final issues = <Map<String, Object>>[...rawWidgetLabels];
  String? extra(String language, String key) {
    final old = auditLanguages.indexOf(language);
    final table = old < 6 ? supplement : additional;
    final index = old < 6 ? old : old - 6;
    final values = table[key];
    return values is List && index >= 0 && index < values.length
        ? values[index] as String?
        : null;
  }

  String? resolve(String helper, String language, String key) {
    final value = extra(language, key);
    if (value != null) return value;
    if (helper == 'translatedOr') return null;
    if (helper == 'bugReportTr') {
      return (bug[language] as Map?)?[key] as String?;
    }
    if (helper == 'businessTr') {
      final value = (business[key] as Map?)?[language];
      if (value is String) return value;
    }
    return base[language]?[key] as String?;
  }

  void check(
    String key,
    String language,
    String? value,
    Map<String, Object> row,
  ) {
    if (value == null || value.trim().isEmpty) {
      issues.add({...row, 'language': language, 'problem': 'missing'});
    } else if (!_parameters(key).containsAll(_parameters(value)) ||
        !_parameters(value).containsAll(_parameters(key))) {
      issues.add({...row, 'language': language, 'problem': 'parameters'});
    }
  }

  for (final key in additional.keys) {
    for (final language in auditLanguages) {
      check(key, language, resolve('tr', language, key), {
        'key': key,
        'helper': 'catalog',
      });
    }
  }
  for (final row in references) {
    for (final language in auditLanguages) {
      final key = row['key']! as String;
      // Existing English-keyed branches are English source text, not a fallback
      // into Czech. Other languages still require an explicit translation.
      final englishIdentity =
          language == 'en' &&
          !RegExp(r'[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]').hasMatch(key) &&
          key.contains(RegExp(r'[a-zA-Z]'));
      final value = resolve(row['helper']! as String, language, key);
      if (value == null && englishIdentity) continue;
      check(key, language, value, row);
    }
  }
  return {
    'languages': ['cs', ...auditLanguages],
    'files': constants.length,
    'sharedKeys': additional.length,
    'supplementalKeys': supplement.length,
    'staticReferences': references.length,
    'dynamicReferences': dynamicReferences,
    'issues': issues,
  };
}

void main(List<String> arguments) {
  final report = auditLocalizations(Directory.current.path);
  if (arguments.isNotEmpty) {
    if (arguments.length != 1 || !arguments[0].startsWith('--report=')) {
      throw ArgumentError(
        'Expected optional --report=path. No source mutations.',
      );
    }
    final target = File(arguments[0].substring('--report='.length));
    target.parent.createSync(recursive: true);
    target.writeAsStringSync(
      '${const JsonEncoder.withIndent('  ').convert(report)}\n',
    );
  }
  final issues = report['issues']! as List;
  stdout.writeln(
    jsonEncode({
      ...report,
      'dynamicReferences': (report['dynamicReferences']! as List).length,
      'issues': issues.length,
    }),
  );
  if (issues.isNotEmpty) exitCode = 1;
}
