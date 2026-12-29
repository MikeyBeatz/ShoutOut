import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_firestore_platform_interface/cloud_firestore_platform_interface.dart'
    as db;
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth_platform_interface/firebase_auth_platform_interface.dart'
    as auth;
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_core_platform_interface/test.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/account_role.dart';
import 'package:shoutout/feed_access.dart';
import 'package:shoutout/l10n/text.dart';
import 'package:shoutout/live_data.dart';
import 'package:shoutout/main.dart';
import 'package:shoutout/moderation_case_decision_panel.dart';
import 'package:shoutout/staff_navigation.dart';

import 'moderation_queue_client_test.dart' as fixture;

const uid = 'fake-local-staff';
const evidence = 'LOCAL EVIDENCE';
const author = 'AUTHOR (local-author)';
const reporter = 'local-reporter';
const report = 'LOCAL REPORT REASON';
const draft = 'PRIVATE LOCAL DRAFT';

// Run with SERVER_MODERATION_QUEUE=true and SHOUTOUT_CONTENT_LIFECYCLE=true
// to exercise the same cases against the server queue and archival evidence.
const _server = bool.fromEnvironment('SERVER_MODERATION_QUEUE');

class _Core extends MockFirebaseApp {
  @override
  Future<List<CoreInitializeResponse>> initializeCore() async {
    final list = await super.initializeCore();
    // The local lifecycle policy checks this ID. All services are fakes.
    list.single.options.projectId = 'shoutout-dev-46c81';
    return list;
  }
}

class _Factor extends auth.MultiFactorPlatform {
  _Factor(super.auth);
}

class _User extends auth.UserPlatform {
  _User(auth.FirebaseAuthPlatform instance)
    : super(
        instance,
        _Factor(instance),
        auth.InternalUserDetails(
          userInfo: auth.InternalUserInfo(
            uid: uid,
            isAnonymous: false,
            isEmailVerified: true,
          ),
          providerData: [],
        ),
      );

  @override
  Future<auth.IdTokenResult> getIdTokenResult(bool forceRefresh) async {
    // Interrupt the real decision client before it can dispatch the write.
    throw FirebaseFunctionsException(
      code: 'unavailable',
      message: 'Local clock failure',
    );
  }
}

class _Auth extends auth.FirebaseAuthPlatform {
  final changes = StreamController<auth.UserPlatform?>.broadcast();
  @override
  late final auth.UserPlatform currentUser = _User(this);
  @override
  _Auth delegateFor({required FirebaseApp app}) => this;
  @override
  _Auth setInitialValues({
    auth.InternalUserDetails? currentUser,
    String? languageCode,
  }) => this;
  @override
  Stream<auth.UserPlatform?> userChanges() => changes.stream;
}

class _Db extends db.FirebaseFirestorePlatform {
  late StreamController<db.DocumentSnapshotPlatform> roles;
  late StreamController<db.DocumentSnapshotPlatform> moderators;
  Completer<void>? hold;
  Completer<void>? step;
  int steps = 0;
  int reads = 0;
  bool missingRepresentative = false;
  Map<String, Object>? reportRegion;

  @override
  _Db delegateFor({required FirebaseApp app, required String databaseId}) =>
      this;
  @override
  db.CollectionReferencePlatform collection(String path) =>
      _Collection(this, path);

  db.DocumentSnapshotPlatform snapshot(
    String path,
    Map<String, dynamic>? data,
  ) => db.DocumentSnapshotPlatform(
    this,
    path,
    data,
    db.InternalSnapshotMetadata(hasPendingWrites: false, isFromCache: false),
  );

  void role(int? level, {bool deleted = false}) {
    expect(roles.hasListener, isTrue);
    if (level == null) {
      roles.add(snapshot('accountRoles/$uid', null));
      return;
    }
    final role = AccountRole.values.singleWhere((role) => role.level == level);
    roles.add(
      snapshot('accountRoles/$uid', {
        'role': role.storageValue,
        'level': level,
        if (deleted) 'accountStatus': 'deleted',
      }),
    );
  }

  void legacy(bool enabled) {
    expect(moderators.hasListener, isTrue);
    moderators.add(snapshot('moderators/$uid', enabled ? {} : null));
  }

  Future<Map<String, dynamic>> target() async {
    reads++;
    await hold?.future;
    return {
      'authorId': 'local-author',
      'authorNickname': 'AUTHOR',
      'text': evidence,
    };
  }

  // The default CI path reads the Shout directly. With the server flags,
  // use the same fixture at the Functions channel and never invoke a plugin.
  Future<Object?> invoke(Object? message) async {
    final request = (message as List).single as Map;
    final args = request['parameters'] as Map;
    expect(args['expectedUserId'], uid);
    switch (request['functionName']) {
      case 'stepModerationCaseDecision':
        expect(++steps, 1);
        await step!.future;
        return [
          {'status': 'complete'},
        ];
      case 'getModerationCasePage':
        return [
          fixture.page([1]),
        ];
      case 'getLifecycleReportEvidence':
        expect(args['reportId'], missingRepresentative ? 'other_s1' : 'p_s1');
        return [
          {
            'archived': true,
            'targetData': {...await target(), 'createdAtMillis': 100000},
          },
        ];
      default:
        fail('Unexpected Functions call');
    }
  }
}

class _Doc extends db.DocumentReferencePlatform {
  _Doc(this.local, String path) : super(local, path);
  final _Db local;
  @override
  Stream<db.DocumentSnapshotPlatform> snapshots({
    bool includeMetadataChanges = false,
    required db.ListenSource listenSource,
  }) => switch (path) {
    'accountRoles/$uid' => local.roles.stream,
    'moderators/$uid' => local.moderators.stream,
    _ => const Stream.empty(),
  };

  @override
  Future<db.DocumentSnapshotPlatform> get([
    db.GetOptions options = const db.GetOptions(),
  ]) async {
    expect(path, 'shouts/s1');
    return local.snapshot(path, {
      ...await local.target(),
      'title': 'Local title',
      'geography': {'countryCode': 'DE', 'subdivisionCode': 'DE-BE'},
      'categories': <String>[],
      'createdAt': Timestamp.fromMillisecondsSinceEpoch(100000),
      'expiresAt': Timestamp.fromDate(DateTime.utc(2100)),
    });
  }
}

class _Collection extends db.CollectionReferencePlatform {
  _Collection(this.local, String path) : super(local, path) {
    parameters.addAll({
      'where': <List<dynamic>>[],
      'orderBy': <List<dynamic>>[],
    });
  }
  final _Db local;
  @override
  db.DocumentReferencePlatform doc([String? id]) => _Doc(local, '$path/$id');
  @override
  db.QueryPlatform where(List<List<dynamic>> conditions) => this;
  @override
  db.QueryPlatform orderBy(Iterable<List<dynamic>> orders) => this;
  @override
  Stream<db.QuerySnapshotPlatform> snapshots({
    bool includeMetadataChanges = false,
    required db.ListenSource listenSource,
  }) => path == 'reports' ? Stream.fromFuture(get()) : const Stream.empty();
  @override
  db.QueryPlatform limit(int limit) => this;
  @override
  Future<db.QuerySnapshotPlatform> get([
    db.GetOptions options = const db.GetOptions(),
  ]) async {
    if (path == 'sanctions') {
      return db.QuerySnapshotPlatform(
        [],
        [],
        db.SnapshotMetadataPlatform(false, false),
      );
    }
    expect(path, 'reports');
    return db.QuerySnapshotPlatform(
      [
        if (_server)
          local.snapshot('reports/other_s1', {
            'shoutId': 's1',
            'reason': 'Fallback',
            'reporterId': 'other',
            'moderationGeography': {
              'schemaVersion': 1,
              'countryCode': 'CZ',
              'subdivisionCode': 'CZ-42',
            },
            'status': 'open',
          }),
        if (!local.missingRepresentative)
          local.snapshot('reports/p_s1', {
            'shoutId': 's1',
            'reason': report,
            'reporterId': reporter,
            'moderationGeography': local.reportRegion,
            'status': 'open',
          }),
      ],
      [],
      db.SnapshotMetadataPlatform(false, false),
    );
  }
}

Future<void> _frames(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 600));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 600));
}

void _closed() {
  for (final value in [evidence, author, reporter, draft]) {
    expect(find.text(value, skipOffstage: false), findsNothing);
  }
  expect(find.byType(AlertDialog, skipOffstage: false), findsNothing);
}

Finder _missingRegion(WidgetTester tester) => find.text(
  tr(tester.element(find.byType(AlertDialog)), 'Region není doplněný'),
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final login = _Auth(), local = _Db();
  setUpAll(() async {
    TestFirebaseCoreHostApi.setUp(_Core());
    await Firebase.initializeApp();
    auth.FirebaseAuthPlatform.instance = login;
    db.FirebaseFirestorePlatform.instance = local;
  });
  tearDownAll(() async {
    await login.changes.close();
  });
  tearDown(() {
    feedAccess.retainIdentity(null);
    local.hold = null;
    local.step = null;
    local.steps = 0;
    local.reads = 0;
    local.missingRepresentative = false;
    local.reportRegion = null;
  });

  Future<void> enter(WidgetTester tester, Widget page, int? role) async {
    final nav = tester.state<NavigatorState>(find.byType(Navigator).first);
    unawaited(
      nav.push<void>(
        MaterialPageRoute(
          builder: (_) =>
              FeedAccessBoundary(access: feedAccess, uid: uid, child: page),
        ),
      ),
    );
    await _frames(tester);
    expect(feedAccess.value, uid);
    local.role(role);
    await _frames(tester);
  }

  Future<void> start(WidgetTester tester) async {
    local.roles = StreamController<db.DocumentSnapshotPlatform>.broadcast();
    local.moderators =
        StreamController<db.DocumentSnapshotPlatform>.broadcast();
    tester.view.physicalSize = const Size(840, 1440);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    tester.binding.defaultBinaryMessenger.setMockDecodedMessageHandler<Object?>(
      const BasicMessageChannel<Object?>(
        'dev.flutter.pigeon.cloud_functions_platform_interface.CloudFunctionsHostApi.call',
        StandardMessageCodec(),
      ),
      local.invoke,
    );
    // Keep unrelated home checks pending, as in account_session_navigation_test.
    await tester.pumpWidget(const ShoutOutApp());
    await tester.pump();
    login.changes.add(login.currentUser);
    await _frames(tester);
  }

  Future<void> open(WidgetTester tester) async {
    expect(find.byType(StaffNavigation), findsOneWidget);
    await tester.tap(find.byIcon(Icons.flag_outlined).first);
    await _frames(tester);
    await tester.tap(find.text(_server ? 'Synthetic' : report));
    await _frames(tester);
    expect(find.byType(AlertDialog), findsOneWidget);
    expect(local.reads, greaterThan(0));
    if (local.hold == null) {
      for (final item in [
        evidence,
        author,
        local.missingRepresentative ? 'other' : reporter,
      ]) {
        expect(find.text(item).hitTestable(), findsOneWidget);
      }
    }
  }

  Future<void> leave(WidgetTester tester) async {
    // Model the admitted home page that remains underneath the staff route.
    final home = Object();
    expect(feedAccess.enter(uid, home), isTrue);
    final nav = tester.state<NavigatorState>(find.byType(Navigator).first);
    nav.pop();
    await _frames(tester);
    expect(find.byType(StaffWorkspace), findsOneWidget);
    nav.pop();
    await _frames(tester);
    _closed();
    expect(feedAccess.value, uid);
    expect(find.byType(StaffWorkspace, skipOffstage: false), findsNothing);
  }

  void scenario(
    String name,
    WidgetTesterCallback check, {
    Widget page = const StaffWorkspace(),
    int? role = 3,
  }) {
    testWidgets(name, (tester) async {
      try {
        await start(tester);
        await enter(tester, page, role);
        await check(tester);
      } finally {
        liveStreams.retainViewer(Firebase.app().name, null);
        await tester.pumpWidget(const SizedBox());
        await tester.pump();
        if (!local.roles.isClosed) await local.roles.close();
        await local.moderators.close();
      }
    });
  }

  scenario(
    'same role keeps the draft, revocation clears it on the next frame and re-entry starts clean',
    (tester) async {
      await open(tester);
      await tester.enterText(find.byType(TextField), draft);
      local.role(3);
      await _frames(tester);
      expect(find.text(draft).hitTestable(), findsOneWidget);
      expect(find.text(evidence).hitTestable(), findsOneWidget);
      final epoch = feedAccess.identityEpoch;
      local.role(1);
      await tester.idle();
      await tester.pump();
      _closed();
      expect(feedAccess.identityEpoch, epoch);
      await _frames(tester);
      expect(find.byType(StaffNavigation, skipOffstage: false), findsNothing);
      expect(find.byType(StaffWorkspace, skipOffstage: false), findsNothing);
      await enter(tester, const StaffWorkspace(), 3);
      _closed();
      await open(tester);
      expect(find.text(draft, skipOffstage: false), findsNothing);
      expect(local.reads, 2);
    },
  );

  scenario(
    'loss and restoration before one frame cannot preserve the old report',
    (tester) async {
      await open(tester);
      await tester.enterText(find.byType(TextField), draft);
      local.role(1);
      local.role(3);
      await tester.idle();
      await tester.pump();
      _closed();
      await _frames(tester);
      _closed();
    },
  );

  scenario(
    'a senior downgrade clears the report even when staff access remains',
    (tester) async {
      await open(tester);
      await tester.enterText(find.byType(TextField), draft);
      local.role(3);
      await tester.idle();
      await tester.pump();
      _closed();
      await _frames(tester);
      expect(find.byType(StaffWorkspace, skipOffstage: false), findsNothing);
    },
    role: 4,
  );

  scenario('a deleted account loses access even with the same role level', (
    tester,
  ) async {
    await open(tester);
    local.role(3, deleted: true);
    await tester.idle();
    await tester.pump();
    _closed();
  });

  scenario('revocation of a legacy moderator removes the open report', (
    tester,
  ) async {
    local.legacy(true);
    await _frames(tester);
    await open(tester);
    local.legacy(false);
    await tester.idle();
    await tester.pump();
    _closed();
  }, role: null);

  scenario(
    'confirmed absence of both roles locks the page and releases the legacy listener',
    (tester) async {
      local.legacy(false);
      await _frames(tester);
      expect(find.byIcon(Icons.lock_outline).hitTestable(), findsOneWidget);
      expect(local.moderators.hasListener, isFalse);
      expect(local.roles.hasListener, isTrue);
      local.role(3);
      await _frames(tester);
      await open(tester);
    },
    role: null,
  );

  scenario(
    'a canonical role replaces the legacy subscription for the same moderator',
    (tester) async {
      local.legacy(true);
      await _frames(tester);
      await open(tester);
      local.role(3);
      await _frames(tester);
      expect(local.moderators.hasListener, isFalse);
      local.moderators.add(local.snapshot('moderators/$uid', null));
      await _frames(tester);
      expect(find.text(evidence).hitTestable(), findsOneWidget);
      local.role(1);
      await _frames(tester);
      _closed();
    },
    role: null,
  );

  scenario('a role stream error removes evidence and any open menu', (
    tester,
  ) async {
    await open(tester);
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await _frames(tester);
    local.roles.addError(StateError('Role unavailable'));
    await _frames(tester);
    _closed();
    expect(
      find.byType(DropdownMenuItem<String>, skipOffstage: false),
      findsNothing,
    );
  });

  scenario('a completed role stream retires open staff content', (
    tester,
  ) async {
    await open(tester);
    unawaited(local.roles.close());
    await tester.idle();
    // Let stream cancellation callbacks outside the fake clock run.
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await _frames(tester);
    _closed();
  });

  scenario('detail uses the selected report region only in archive mode', (
    tester,
  ) async {
    local.reportRegion = {'schemaVersion': 1, 'countryCode': 'CZ'};
    await open(tester);
    expect(find.text(_server ? 'CZ' : 'DE-BE · DE'), findsOneWidget);
    expect(find.text('CZ-42 · CZ'), findsNothing);
    expect(_missingRegion(tester), findsNothing);
  });

  scenario('a late response cannot reveal a report after revocation', (
    tester,
  ) async {
    local.reportRegion = {'schemaVersion': 1, 'countryCode': 'CZ'};
    local.hold = Completer<void>();
    await open(tester);
    expect(find.text(evidence), findsNothing);
    expect(find.text('CZ'), findsNothing);
    local.role(1);
    await _frames(tester);
    local.hold!.complete();
    await _frames(tester);
    _closed();
    expect(find.text('CZ', skipOffstage: false), findsNothing);
    expect(tester.takeException(), isNull);
  });

  scenario(
    'ordinary users cannot enter the native moderation page',
    (tester) async {
      expect(find.byIcon(Icons.lock_outline).hitTestable(), findsOneWidget);
      expect(find.byType(TabBar, skipOffstage: false), findsNothing);
      expect(find.text(report, skipOffstage: false), findsNothing);
      expect(find.text('Synthetic', skipOffstage: false), findsNothing);
      expect(local.reads, 0);
    },
    page: const ModerationPage(),
    role: 1,
  );

  scenario('leaving without pending work releases the role subscription', (
    tester,
  ) async {
    await open(tester);
    await leave(tester);
    expect(local.roles.hasListener, isFalse);
  });

  if (_server) {
    for (final revoke in [false, true]) {
      scenario(
        'watch a resumed job after exit until ${revoke ? "revocation" : "completion"}',
        (tester) async {
          await open(tester);
          final client = tester
              .widget<ModerationCaseDecisionPanel>(
                find.byType(ModerationCaseDecisionPanel),
              )
              .client;
          local.step = Completer<void>();
          final result = client.resume(userId: uid, jobId: 'd' * 64);
          final checked = expectLater(
            result,
            revoke ? throwsStateError : completes,
          );
          await leave(tester);
          expect(local.steps, 1);
          expect(client.hasPendingFor(uid), isTrue);
          expect(local.roles.hasListener, isTrue);
          if (revoke) {
            local.role(1);
            await _frames(tester);
            expect(client.hasPendingFor(uid), isFalse);
            expect(local.roles.hasListener, isFalse);
          }
          local.step!.complete();
          await checked;
          await _frames(tester);
          expect(local.roles.hasListener, isFalse);
          expect(client.hasPendingFor(uid), isFalse);
        },
      );
    }

    scenario(
      'revocation after leaving clears an uncertain decision before staff access returns',
      (tester) async {
        await open(tester);
        final panel = tester.widget<ModerationCaseDecisionPanel>(
          find.byType(ModerationCaseDecisionPanel),
        );
        final record = panel.record, client = panel.client;
        String? pendingNote() => client.pendingNote(
          uid,
          record.caseId,
          incarnation: record.incarnation,
        );
        await expectLater(
          client.decide(
            userId: uid,
            record: record,
            decision: 'approve',
            note: draft,
          ),
          throwsA(
            isA<FirebaseFunctionsException>().having(
              (error) => error.code,
              'code',
              'unavailable',
            ),
          ),
        );
        expect(pendingNote(), draft);
        await leave(tester);
        expect(pendingNote(), draft);
        expect(local.roles.hasListener, isTrue);
        local.role(1);
        await _frames(tester);
        expect(pendingNote(), isNull);
        expect(client.pendingDecision(uid, record.caseId), isNull);
        expect(local.roles.hasListener, isFalse);
        await enter(tester, const StaffWorkspace(), 3);
        await open(tester);
        expect(pendingNote(), isNull);
        expect(find.text(draft, skipOffstage: false), findsNothing);
        expect(find.byType(TextField), findsOneWidget);
      },
    );

    scenario('a missing representative falls back to the first report', (
      tester,
    ) async {
      local.missingRepresentative = true;
      await open(tester);
      expect(find.text('Fallback').hitTestable(), findsOneWidget);
      expect(find.text('CZ-42 · CZ'), findsOneWidget);
    });

    scenario('unknown geography cannot borrow a region from another report', (
      tester,
    ) async {
      await open(tester);
      expect(_missingRegion(tester), findsOneWidget);
      expect(find.text('CZ-42 · CZ'), findsNothing);
    });

    scenario('a denied archive cannot expose the selected report region', (
      tester,
    ) async {
      local.reportRegion = {'schemaVersion': 1, 'countryCode': 'CZ'};
      local.hold = Completer<void>();
      await open(tester);
      local.hold!.completeError(
        FirebaseFunctionsException(
          code: 'permission-denied',
          message: 'Outside the assigned region',
        ),
      );
      await _frames(tester);
      expect(find.byType(AlertDialog), findsOneWidget);
      expect(find.text('CZ', skipOffstage: false), findsNothing);
      expect(find.text(evidence, skipOffstage: false), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }
}
