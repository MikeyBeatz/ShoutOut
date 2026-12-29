import 'package:cloud_firestore/cloud_firestore.dart';

/// Display only the ISO snapshot captured with this report. A current Shout
/// or another report on the same thread may have a different region.
String archivedReportRegionLabel(
  Map<String, dynamic> report, {
  required bool hasShoutContext,
}) {
  if (!hasShoutContext || report['parentContextPurged'] == true) return '';
  final region = report['moderationGeography'];
  if (region is! Map || region['schemaVersion'] != 1) return '';
  final country = region['countryCode'];
  if (country is! String || !RegExp(r'^[A-Z]{2}$').hasMatch(country)) return '';
  final area = region['subdivisionCode'];
  if (area is! String ||
      !area.startsWith('$country-') ||
      !RegExp(r'^[A-Z]{2}-[A-Z0-9-]{1,8}$').hasMatch(area)) {
    return country;
  }
  return '$area · $country';
}

/// Decode only the reported-comment view, never a general archive document.
Map<String, dynamic> decodeArchivedCommentTarget(Object? response) {
  if (response is! Map || response['archived'] != true) {
    throw StateError('Invalid archived report response.');
  }
  final target = response['targetData'];
  if (target is! Map ||
      target['authorId'] is! String ||
      target['text'] is! String ||
      target['createdAtMillis'] is! num ||
      !(target['createdAtMillis'] as num).isFinite ||
      (target['createdAtMillis'] as num) !=
          (target['createdAtMillis'] as num).truncateToDouble() ||
      (target['authorNickname'] != null &&
          target['authorNickname'] is! String)) {
    throw StateError('Invalid archived comment target.');
  }
  return {
    'authorId': target['authorId'],
    'text': target['text'],
    'createdAt': Timestamp.fromMillisecondsSinceEpoch(
      (target['createdAtMillis'] as num).toInt(),
    ),
    if (target['authorNickname'] != null)
      'authorNickname': target['authorNickname'],
    if (target['title'] is String) 'title': target['title'],
  };
}
