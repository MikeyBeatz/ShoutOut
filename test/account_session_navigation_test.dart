import 'dart:async';

import 'package:cloud_firestore_platform_interface/cloud_firestore_platform_interface.dart'
    as db;
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_auth_platform_interface/firebase_auth_platform_interface.dart'
    as auth;
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_core_platform_interface/test.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shoutout/app_locale.dart';
import 'package:shoutout/app_theme.dart';
import 'package:shoutout/auth_gate.dart';
import 'package:shoutout/feed_access.dart';
import 'package:shoutout/main.dart';
import 'package:shoutout/moderation_case_decision_panel.dart';
import 'package:shoutout/moderation_queue_client.dart';
import 'package:shoutout/read_sync_controller.dart';
import 'package:shoutout/read_tracking_controller.dart';
import 'package:shoutout/read_tracking_widgets.dart';

import 'moderation_queue_client_test.dart' as fixture;

const probeUid = 'invented-local-probe-A';
const reason = 'SYNTHETIC WARNING 458';

class _Factor extends auth.MultiFactorPlatform {
  _Factor(super.auth);
}

class _LocalUser extends auth.UserPlatform {
  _LocalUser(auth.FirebaseAuthPlatform instance, String uid)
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
}

class _Credential extends auth.UserCredentialPlatform {
  _Credential({required super.auth, required super.user});
}

class _LocalAuth extends auth.FirebaseAuthPlatform {
  final changes = StreamController<auth.UserPlatform?>.broadcast();
  final resets = <String>[];
  final signIns = <String>[];
  @override
  auth.UserPlatform? currentUser;
  @override
  _LocalAuth delegateFor({required FirebaseApp app}) => this;
  @override
  _LocalAuth setInitialValues({
    auth.InternalUserDetails? currentUser,
    String? languageCode,
  }) => this;
  @override
  Stream<auth.UserPlatform?> userChanges() => changes.stream;
  void login(String uid) {
    currentUser = _LocalUser(this, uid);
    changes.add(currentUser);
  }

  @override
  Future<void> sendPasswordResetEmail(
    String email, [
    auth.ActionCodeSettings? actionCodeSettings,
  ]) async {
    resets.add(email);
  }

  @override
  Future<auth.UserCredentialPlatform> signInWithEmailAndPassword(
    String email,
    String password,
  ) async {
    signIns.add(email);
    login(probeUid);
    return _Credential(auth: this, user: currentUser);
  }

  @override
  Future<void> signOut() async {
    currentUser = null;
    changes.add(null);
  }
}

class _LocalDb extends db.FirebaseFirestorePlatform {
  final warnings = StreamController<db.QuerySnapshotPlatform>.broadcast();
  final bans = StreamController<db.DocumentSnapshotPlatform>.broadcast();
  @override
  _LocalDb delegateFor({
    required FirebaseApp app,
    required String databaseId,
  }) => this;
  @override
  db.CollectionReferencePlatform collection(String collectionPath) {
    expect(collectionPath, anyOf('warnings', 'bans'));
    return _LocalCollection(this, collectionPath);
  }

  void emit(String content) {
    final meta = db.SnapshotMetadataPlatform(false, false);
    warnings.add(
      db.QuerySnapshotPlatform(
        [
          db.DocumentSnapshotPlatform(
            this,
            'warnings/probe',
            {
              'userId': probeUid,
              'reason': content,
              'moderatorId': 'INVISIBLE_STAFF_ID',
              'sanctionId': 'INVISIBLE_SANCTION_ID',
            },
            db.InternalSnapshotMetadata(
              hasPendingWrites: false,
              isFromCache: false,
            ),
          ),
        ],
        [],
        meta,
      ),
    );
  }
}

class _LocalDoc extends db.DocumentReferencePlatform {
  _LocalDoc(this.localDb, String path) : super(localDb, path);
  final _LocalDb localDb;
  @override
  Stream<db.DocumentSnapshotPlatform> snapshots({
    bool includeMetadataChanges = false,
    required db.ListenSource listenSource,
  }) => localDb.bans.stream;
}

class _LocalCollection extends db.CollectionReferencePlatform {
  _LocalCollection(this.localDb, String name) : super(localDb, name) {
    parameters.addAll({
      'where': <List<dynamic>>[],
      'orderBy': <List<dynamic>>[],
    });
  }
  final _LocalDb localDb;
  @override
  db.DocumentReferencePlatform doc([String? path]) {
    expect(this.path, 'bans');
    return _LocalDoc(localDb, 'bans/$path');
  }

  @override
  db.QueryPlatform where(List<List<dynamic>> conditions) {
    expect(path, 'warnings');
    expect(conditions.single.last, probeUid);
    expect(conditions.single[1], '==');
    expect(conditions.single.first.components, ['userId']);
    return this;
  }

  @override
  db.QueryPlatform limit(int limit) {
    expect(limit, 50);
    return this;
  }

  @override
  Stream<db.QuerySnapshotPlatform> snapshots({
    bool includeMetadataChanges = false,
    required db.ListenSource listenSource,
  }) => localDb.warnings.stream;
}

// Mount the real application. Keep the unrelated ban lookup pending so that
// the only user data read by this fixture is a synthetic warning.
Future<void> _frames(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 600));
  await tester.pump();
}

NavigatorState _navigator(WidgetTester tester) =>
    tester.state<NavigatorState>(find.byType(Navigator).first);

Future<void> _openPanel(WidgetTester tester) async {
  String? current() => FirebaseAuth.instance.currentUser?.uid;
  final client = ModerationCaseDecisionClient(
    currentUserId: current,
    issuedAt: (_) async => DateTime.utc(2026),
    send: (_, _) => fail('Unexpected decision'),
  );
  unawaited(
    showDialog<void>(
      context: _navigator(tester).overlay!.context,
      barrierDismissible: false,
      builder: (_) => Dialog(
        child: SizedBox(
          width: 440,
          child: SingleChildScrollView(
            child: ModerationCaseDecisionPanel(
              record: ModerationCaseRecord.fromJson(fixture.row(1)),
              isSenior: false,
              currentUserId: current,
              client: client,
              failureText: (_, _) => 'Unexpected failure',
              onComplete: () => fail('Unexpected submission'),
              decisionItems: (_) => const [
                DropdownMenuItem(value: 'approve', child: Text('OK')),
                DropdownMenuItem(value: 'warning', child: Text('Warn')),
              ],
            ),
          ),
        ),
      ),
    ),
  );
  await _frames(tester);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final login = _LocalAuth();
  final local = _LocalDb();
  setUpAll(() async {
    setupFirebaseCoreMocks();
    await Firebase.initializeApp();
    auth.FirebaseAuthPlatform.instance = login;
    db.FirebaseFirestorePlatform.instance = local;
  });

  tearDownAll(() async {
    await login.changes.close();
    await local.warnings.close();
    await local.bans.close();
  });

  final pulls = <String>[];
  Future<void> start(WidgetTester tester, {bool tracking = false}) async {
    login.currentUser = null;
    pulls.clear();
    readSessions.configure(
      tracking ? 'synthetic' : null,
      transport: (scope, store, merge) => ReadSyncController(
        scope: scope,
        store: store,
        currentScope: () => readSessions.value?.scope,
        upload: (_) => fail('Unexpected upload'),
        download: (_) async {
          pulls.add(scope.userId);
          return {'version': 1, 'revision': 1, 'items': [], 'next': null};
        },
        onMerged: merge,
      ),
    );
    await tester.pumpWidget(const ShoutOutApp());
    await tester.pump();
    expect(login.changes.hasListener, isTrue);
    login.login(probeUid);
    await _frames(tester);
    expect(local.bans.hasListener, isTrue);
  }

  Future<void> finish(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump();
    expect(login.changes.hasListener, isFalse);
    expect(local.warnings.hasListener, isFalse);
    expect(local.bans.hasListener, isFalse);
    expect(tester.takeException(), isNull);
  }

  tearDown(() {
    appLocale.signedOut();
    appThemeMode.value = ThemeMode.system;
    readSessions.configure(null);
    feedAccess.retainIdentity(null);
  });

  for (final tracking in [false, true]) {
    testWidgets(
      'logout retires the warning route and its messages (tracking $tracking)',
      (tester) async {
        await start(tester, tracking: tracking);
        final navigator = _navigator(tester);
        unawaited(
          navigator.push<void>(
            MaterialPageRoute(
              builder: (_) => const WarningHistoryPage(userId: probeUid),
            ),
          ),
        );
        await _frames(tester);
        expect(local.warnings.hasListener, isTrue);
        local.emit(reason);
        await _frames(tester);
        expect(find.text(reason).hitTestable(), findsOneWidget);
        expect(find.textContaining('INVISIBLE_'), findsNothing);
        final messenger = ScaffoldMessenger.of(
          tester.element(find.text(reason)),
        );
        messenger.showSnackBar(
          const SnackBar(content: Text('Old notification')),
        );
        await _frames(tester);
        expect(find.text('Old notification'), findsOneWidget);
        if (tracking) expect(readVisibility.overlays, 1);

        await FirebaseAuth.instance.signOut();
        // Deliver the asynchronous Auth event, then check the first frame.
        await tester.idle();
        await tester.pump();
        expect(find.text(reason, skipOffstage: false), findsNothing);
        expect(
          find.text('Old notification', skipOffstage: false),
          findsNothing,
        );
        expect(navigator.mounted, isFalse);
        await _frames(tester);
        expect(find.byType(SignInPage), findsOneWidget);
        expect(local.warnings.hasListener, isFalse);
        expect(local.bans.hasListener, isFalse);
        expect(readVisibility.overlays, 0);
        if (tracking) expect(readVisibility.animations, hasLength(1));
        local.emit('Late delivery');
        login.login('second');
        await _frames(tester);
        expect(local.bans.hasListener, isTrue);
        expect(local.warnings.hasListener, isFalse);
        expect(find.text('Late delivery', skipOffstage: false), findsNothing);
        expect(
          find.byType(WarningHistoryPage, skipOffstage: false),
          findsNothing,
        );
        expect(_navigator(tester).canPop(), isFalse);
        if (tracking) {
          // The old root must not mark the replacement session as hidden
          // when Flutter disposes it at the end of the frame.
          expect(pulls, isEmpty);
          final owner = Object();
          expect(feedAccess.enter('second', owner), isTrue);
          await _frames(tester);
          expect(pulls, ['second']);
          feedAccess.leave(owner);
        }
        await finish(tester);
        expect(readVisibility.animations, isEmpty);
      },
    );
  }

  testWidgets(
    'switching directly closes staff route, private draft and confirmation',
    (tester) async {
      await start(tester, tracking: true);
      final old = _navigator(tester);
      unawaited(old.pushNamed<void>('/admin'));
      await _frames(tester);
      expect(find.byType(AuthGate, skipOffstage: false), findsNWidgets(2));
      await _openPanel(tester);
      const draft = 'PRIVATE LOCAL DRAFT';
      await tester.enterText(find.byType(TextField), draft);
      await _frames(tester);
      expect(find.text(draft).hitTestable(), findsOneWidget);
      await tester.tap(find.byType(DropdownButtonFormField<String>));
      await _frames(tester);
      await tester.tap(find.text('Warn').last);
      await _frames(tester);
      await tester.enterText(find.byType(TextField), 'Recipient reason');
      await tester.tap(find.byIcon(Icons.check));
      await _frames(tester);
      expect(find.byType(AlertDialog), findsOneWidget);
      login.login('second');
      await _frames(tester);
      expect(old.mounted, isFalse);
      expect(find.byType(AuthGate, skipOffstage: false), findsOneWidget);
      expect(
        find.byType(ModerationCaseDecisionPanel, skipOffstage: false),
        findsNothing,
      );
      expect(find.byType(AlertDialog, skipOffstage: false), findsNothing);
      expect(find.text('Recipient reason', skipOffstage: false), findsNothing);
      expect(_navigator(tester).canPop(), isFalse);
      await finish(tester);
    },
  );

  testWidgets(
    'same UID refresh, theme and language keep a draft, logout and return in one frame discard it',
    (tester) async {
      await start(tester);
      final old = _navigator(tester);
      await _openPanel(tester);
      const draft = 'PRIVATE LOCAL DRAFT';
      await tester.enterText(find.byType(TextField), draft);
      login.login(probeUid);
      appLocale.useProfile('fr');
      appThemeMode.value = ThemeMode.dark;
      await _frames(tester);
      expect(_navigator(tester), same(old));
      expect(find.text(draft).hitTestable(), findsOneWidget);
      await FirebaseAuth.instance.signOut();
      login.login(probeUid);
      await _frames(tester);
      expect(old.mounted, isFalse);
      expect(find.text(draft, skipOffstage: false), findsNothing);
      expect(
        find.byType(ModerationCaseDecisionPanel, skipOffstage: false),
        findsNothing,
      );
      expect(local.bans.hasListener, isTrue);
      await finish(tester);
    },
  );

  testWidgets(
    'password reset and sign-in still work after closing an old dialog',
    (tester) async {
      await start(tester);
      await _openPanel(tester);
      await tester.enterText(find.byType(TextField), 'PRIVATE LOCAL DRAFT');
      await FirebaseAuth.instance.signOut();
      await _frames(tester);
      expect(
        find.text('PRIVATE LOCAL DRAFT', skipOffstage: false),
        findsNothing,
      );
      expect(find.byType(SignInPage), findsOneWidget);
      const email = 'local@example.invalid';
      await tester.enterText(find.byType(TextFormField).first, email);
      await tester.enterText(
        find.byType(TextFormField).last,
        'synthetic-password',
      );
      final reset = find.text('Forgot password?');
      await tester.ensureVisible(reset);
      await tester.tap(reset);
      await _frames(tester);
      expect(login.resets, [email]);
      expect(login.currentUser, isNull);
      await tester.pump(const Duration(seconds: 6));
      await _frames(tester);
      final submit = find.widgetWithText(FilledButton, 'Sign in');
      await tester.ensureVisible(submit);
      await tester.tap(submit);
      await _frames(tester);
      expect(login.signIns, [email]);
      expect(local.bans.hasListener, isTrue);
      expect(_navigator(tester).canPop(), isFalse);
      expect(
        find.byType(ModerationCaseDecisionPanel, skipOffstage: false),
        findsNothing,
      );
      await finish(tester);
    },
  );

  testWidgets(
    'first sign-in leaves a registration route in place to finish its work',
    (tester) async {
      login.currentUser = null;
      await tester.pumpWidget(const ShoutOutApp());
      await FirebaseAuth.instance.signOut();
      await _frames(tester);
      expect(find.byType(SignInPage), findsOneWidget);
      final original = _navigator(tester);
      unawaited(
        original.push<void>(
          MaterialPageRoute(
            builder: (_) =>
                const Scaffold(body: Text('Registration in progress')),
          ),
        ),
      );
      await _frames(tester);
      login.login(probeUid);
      await _frames(tester);
      expect(_navigator(tester), same(original));
      expect(find.text('Registration in progress'), findsOneWidget);
      original.pop();
      await _frames(tester);
      expect(local.bans.hasListener, isTrue);
      await finish(tester);
    },
  );
}
