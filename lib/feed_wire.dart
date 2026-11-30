/// Optional transport adapter; selection, validation and cache rules stay in
/// FeedDeltaClient/FeedBodyPageAssembler. Legacy replies remain valid.
const packedFeedFormat = 'feed-packed-v1';
const compactFeedTransportEnabled = false;
const _columns = [
  'id',
  'bodyVersion',
  'selectionVersion',
  'frozenContentHash',
  'read',
  'distanceKm',
];

Object? unpackFeedReply(Object? value) {
  if (value is! Map || !value.containsKey('wireFormat')) return value;
  Never invalid() => throw const FormatException('Invalid packed feed reply');
  if (value['wireFormat'] != packedFeedFormat || value['bodyPage'] is! Map) {
    invalid();
  }
  final root = Map<String, dynamic>.from(value)..remove('wireFormat');
  final page = Map<String, dynamic>.from(value['bodyPage'] as Map);
  final schemas = page.remove('stateSchemas'), rows = page['rows'];
  if (schemas is! List ||
      schemas.length > 50 ||
      rows is! List ||
      rows.length > 50) {
    invalid();
  }
  final keys = <List<String>>[];
  for (final schema in schemas) {
    if (schema is! List ||
        schema.any(
          (key) =>
              key is! String ||
              [
                '__proto__',
                'prototype',
                'constructor',
                'bodyVersion',
                'selectionVersion',
              ].contains(key),
        ) ||
        schema.toSet().length != schema.length) {
      invalid();
    }
    keys.add(schema.cast<String>());
  }
  final decoded = <Map<String, dynamic>>[];
  for (final row in rows) {
    if (row is! List || row.isEmpty || row[0] is! int) invalid();
    final index = row[0] as int;
    if (index < 0 ||
        index >= keys.length ||
        row.length != 7 + keys[index].length) {
      invalid();
    }
    final descriptor = <String, dynamic>{
      for (var i = 0; i < _columns.length; i++) _columns[i]: row[i + 1],
    };
    descriptor['state'] = <String, dynamic>{
      for (var i = 0; i < keys[index].length; i++) keys[index][i]: row[i + 7],
      'bodyVersion': descriptor['bodyVersion'],
      'selectionVersion': descriptor['selectionVersion'],
    };
    decoded.add(descriptor);
  }
  if (decoded.map((row) => row['id']).toSet().length != decoded.length) {
    invalid();
  }
  page['rows'] = decoded;
  if (root['newsCheckpoint'] == true) {
    if (!page.containsKey('newsCheckpoint')) invalid();
    root['newsCheckpoint'] = page['newsCheckpoint'];
  }
  root['bodyPage'] = page;
  return root;
}
