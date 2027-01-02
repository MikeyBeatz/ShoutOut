part of '../main.dart';

class ProfilePage extends StatelessWidget {
  const ProfilePage({super.key});

  @override
  Widget build(BuildContext context) {
    final uid = FirebaseAuth.instance.currentUser!.uid;
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance
          .collection('users')
          .doc(uid)
          .liveSnapshots(),
      builder: (context, snapshot) => ProfileContent(
        userId: uid,
        profile: snapshot.data?.data(),
        roleStream: _watchAccountRole(uid),
        onSignOut: FirebaseAuth.instance.signOut,
      ),
    );
  }
}

/// Profile rendering stays usable independently of avatar data or role loading.
class ProfileContent extends StatelessWidget {
  const ProfileContent({
    super.key,
    required this.userId,
    required this.profile,
    required this.roleStream,
    required this.onSignOut,
  });
  final String userId;
  final Map<String, dynamic>? profile;
  final Stream<AccountRole> roleStream;
  final VoidCallback onSignOut;

  @override
  Widget build(BuildContext context) {
    final nickname =
        profile?['nickname'] as String? ?? tr(context, 'Načítání…');
    final createdAt = (profile?['createdAt'] as Timestamp?)?.toDate();
    final avatarStyle = profile == null
        ? null
        : AvatarStyle.fromProfile(profile);
    final l10n = AppLocalizations.of(context)!;
    return Column(
      children: [
        ProfileHeader(
          nickname: nickname,
          avatarId: avatarStyle?.avatarId,
          avatarStyle: avatarStyle,
          businessLogoPath: profile?['businessLogoPath'] as String?,
          businessLogoVersion: profile?['businessLogoVersion'] as int?,
          createdAt: createdAt,
        ),
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 2, 16, 28),
            children: [
              ProfileTileGrid(userId: userId, roleStream: roleStream),
              const SizedBox(height: 18),
            ],
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: _ProfileWideAction(
              icon: Icons.logout_rounded,
              title: l10n.logout,
              color: Theme.of(context).colorScheme.primary,
              onTap: onSignOut,
            ),
          ),
        ),
      ],
    );
  }
}

class ProfileHeader extends StatelessWidget {
  const ProfileHeader({
    super.key,
    required this.nickname,
    required this.avatarId,
    required this.avatarStyle,
    this.businessLogoPath,
    this.businessLogoVersion,
    required this.createdAt,
  });

  final String nickname;
  final String? avatarId;
  final AvatarStyle? avatarStyle;
  final String? businessLogoPath;
  final int? businessLogoVersion;
  final DateTime? createdAt;

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      Padding(
        padding: const EdgeInsets.only(bottom: 18),
        child: DecoratedBox(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0xFF1496A8), _shoutPrimary, _shoutPrimaryDark],
              stops: [0, .4, 1],
            ),
          ),
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 10, 20, 38),
              child: Row(
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: Colors.white,
                      border: Border.all(color: Colors.white70, width: 2),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(5),
                      child: avatarStyle == null
                          ? const IdentityAvatarPlaceholder(radius: 34)
                          : PublicIdentityAvatar(
                              identity: PublicIdentity(
                                nickname: nickname,
                                avatarStyle: avatarStyle!,
                                businessLogoPath: businessLogoPath,
                                businessLogoVersion: businessLogoVersion,
                              ),
                              radius: 34,
                            ),
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          nickname,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontFamily: 'Urbanist',
                            color: Colors.white,
                            fontWeight: FontWeight.w500,
                            fontSize: 24,
                            letterSpacing: -.2,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          _profileCreatedLabel(context, createdAt),
                          softWrap: true,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      Positioned(
        left: 0,
        right: 0,
        bottom: 0,
        child: SizedBox(
          height: 36,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: Theme.of(context).scaffoldBackgroundColor,
              borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
            ),
          ),
        ),
      ),
      Positioned(
        left: 0,
        right: 0,
        bottom: 24,
        child: IgnorePointer(
          child: Container(
            height: 12,
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0x40074B57), Colors.transparent],
              ),
            ),
          ),
        ),
      ),
    ],
  );
}

String _profileCreatedLabel(BuildContext context, DateTime? createdAt) {
  final languageCode = Localizations.localeOf(context).languageCode;
  if (createdAt == null) {
    return switch (languageCode) {
      'it' => 'Data di creazione del profilo non disponibile',
      'fr' => 'Date de création du profil indisponible',
      'eo' => 'La dato de profilkreado ne disponeblas',
      'cs' => 'Datum založení profilu není dostupné',
      'de' => 'Profilerstellungsdatum nicht verfügbar',
      'pl' => 'Data utworzenia profilu jest niedostępna',
      'sk' => 'Dátum vytvorenia profilu nie je dostupný',
      'uk' => 'Дата створення профілю недоступна',
      'vi' => 'Không có ngày tạo hồ sơ',
      _ => 'Profile creation date unavailable',
    };
  }

  final date = MaterialLocalizations.of(
    context,
  ).formatCompactDate(createdAt.toLocal());
  return switch (languageCode) {
    'it' => 'Membro dal $date',
    'fr' => 'Membre depuis le $date',
    'eo' => 'Membro ekde $date',
    'cs' => 'Členem od $date',
    'de' => 'Mitglied seit $date',
    'pl' => 'Użytkownik od $date',
    'sk' => 'Členom od $date',
    'uk' => 'Учасник із $date',
    'vi' => 'Thành viên từ $date',
    _ => 'Member since $date',
  };
}

class ProfileTileGrid extends StatelessWidget {
  const ProfileTileGrid({super.key, required this.userId, this.roleStream});

  final String userId;
  final Stream<AccountRole>? roleStream;

  @override
  Widget build(BuildContext context) => StreamBuilder<AccountRole>(
    stream: roleStream ?? _watchAccountRole(userId),
    builder: (context, snapshot) {
      final tiles = <Widget>[
        ProfileActionTile(
          icon: Icons.manage_accounts_outlined,
          title: tr(context, 'Upravit profil'),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => EditProfilePage(userId: userId)),
          ),
        ),
        ProfileActionTile(
          icon: Icons.help_outline,
          title: tr(context, 'Nápověda'),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const HelpPage()),
          ),
        ),
        ProfileActionTile(
          icon: Icons.bug_report_outlined,
          title: tr(context, 'Nahlásit chybu'),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const BugReportPage()),
          ),
        ),
        ProfileActionTile(
          icon: Icons.warning_amber_outlined,
          title: tr(context, 'Varování'),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => WarningHistoryPage(userId: userId),
            ),
          ),
        ),
        ProfileActionTile(
          icon: Icons.policy_outlined,
          title: tr(context, 'Právní info'),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const LegalHubPage()),
          ),
        ),
        ProfileActionTile(
          icon: Icons.settings_outlined,
          title: _systemSettingsTitle(context),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => SystemSettingsPage(userId: userId),
            ),
          ),
        ),
      ];
      final role = snapshot.data ?? AccountRole.user;
      if (role == AccountRole.business) {
        tiles.add(
          ProfileActionTile(
            icon: Icons.storefront_outlined,
            title: 'Business',
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => BusinessPage(userId: userId)),
            ),
          ),
        );
      }
      if (role.isAtLeast(AccountRole.moderator)) {
        tiles.add(
          ProfileActionTile(
            icon: Icons.admin_panel_settings_outlined,
            title: tr(context, 'Moderace'),
            onTap: () => kIsWeb
                ? Navigator.pushNamed(context, '/admin')
                : Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const ModerationPage()),
                  ),
          ),
        );
      }
      final arrangedTiles = arrangeProfileTiles(
        tiles,
      ).map((tile) => tile ?? const SizedBox.shrink()).toList();
      final scale = MediaQuery.textScalerOf(context).scale(12) / 12;
      final columns = scale > 1.3 ? 2 : 3;
      final cells = columns == 3 ? arrangedTiles : tiles;
      final minHeight = 92.0 + (scale - 1).clamp(0, 2) * 58;
      // Keep the touch targets aligned, but let a long translation grow its
      // own row. The profile already provides the vertical scroll view.
      return Center(
        child: SizedBox(
          width: 317,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            spacing: 10,
            children: [
              for (var start = 0; start < cells.length; start += columns)
                ConstrainedBox(
                  constraints: BoxConstraints(minHeight: minHeight),
                  child: IntrinsicHeight(
                    child: Row(
                      spacing: 10,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        for (var i = 0; i < columns; i++)
                          Expanded(
                            child: start + i < cells.length
                                ? cells[start + i]
                                : const SizedBox.shrink(),
                          ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
      );
    },
  );
}

class SystemSettingsPage extends StatelessWidget {
  const SystemSettingsPage({super.key, required this.userId});

  final String userId;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(_systemSettingsTitle(context))),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        FeedDistanceSetting(userId: userId),
        Card(
          child: ListTile(
            leading: const Icon(Icons.language_outlined),
            title: Text(AppLocalizations.of(context)!.language),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => _selectProfileLanguage(context, userId),
          ),
        ),
        Card(
          child: ListTile(
            leading: const Icon(Icons.notifications_outlined),
            title: Text(tr(context, 'Notifikace')),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => NotificationSettingsPage(userId: userId),
              ),
            ),
          ),
        ),
        Card(
          child: ListTile(
            leading: const Icon(Icons.dark_mode_outlined),
            title: Text(_themeSettingsTitle(context)),
            subtitle: ValueListenableBuilder<ThemeMode>(
              valueListenable: appThemeMode,
              builder: (context, mode, _) =>
                  Text(_themeModeLabel(context, mode)),
            ),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () => _selectThemeMode(context, userId),
          ),
        ),
      ],
    ),
  );
}

String _systemSettingsTitle(BuildContext context) =>
    switch (Localizations.localeOf(context).languageCode) {
      'it' => tr(context, 'Systém'),
      'fr' => tr(context, 'Systém'),
      'eo' => tr(context, 'Systém'),
      'cs' => 'Systém',
      'de' => 'System',
      'pl' => 'System',
      'sk' => 'Systém',
      'uk' => 'Система',
      'vi' => 'Hệ thống',
      _ => 'System',
    };

Future<void> _selectThemeMode(BuildContext context, String userId) async {
  final epoch = feedAccess.identityEpoch;
  bool isCurrent() =>
      context.mounted &&
      epoch == feedAccess.identityEpoch &&
      FirebaseAuth.instance.currentUser?.uid == userId;
  final selected = await showDialog<ThemeMode>(
    context: context,
    builder: (dialogContext) => SimpleDialog(
      title: Text(_themeSettingsTitle(context)),
      children: ThemeMode.values
          .map(
            (mode) => ListTile(
              title: Text(_themeModeLabel(context, mode)),
              trailing: appThemeMode.value == mode
                  ? const Icon(Icons.check_rounded)
                  : null,
              onTap: () => Navigator.pop(dialogContext, mode),
            ),
          )
          .toList(),
    ),
  );
  if (selected == null || !isCurrent()) return;
  final previous = appThemeMode.value;
  appThemeMode.value = selected;
  try {
    await FirebaseFirestore.instance.collection('users').doc(userId).update({
      'themeMode': profileValueFromThemeMode(selected),
    });
  } catch (_) {
    if (!isCurrent() || appThemeMode.value != selected) return;
    appThemeMode.value = previous;
    if (context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(_themeSaveFailed(context))));
    }
  }
}

String _themeSettingsTitle(BuildContext context) =>
    switch (Localizations.localeOf(context).languageCode) {
      'it' => tr(context, 'Vzhled aplikace'),
      'fr' => tr(context, 'Vzhled aplikace'),
      'eo' => tr(context, 'Vzhled aplikace'),
      'cs' => 'Vzhled aplikace',
      'de' => 'Erscheinungsbild',
      'pl' => 'Wygląd aplikacji',
      'sk' => 'Vzhľad aplikácie',
      'uk' => 'Вигляд застосунку',
      'vi' => 'Giao diện ứng dụng',
      _ => 'App appearance',
    };

String _themeModeLabel(BuildContext context, ThemeMode mode) {
  final language = Localizations.localeOf(context).languageCode;
  return switch ((language, mode)) {
    ('it' || 'fr' || 'eo', ThemeMode.system) => tr(context, 'Podle systému'),
    ('it' || 'fr' || 'eo', ThemeMode.light) => tr(context, 'Světlý'),
    ('it' || 'fr' || 'eo', ThemeMode.dark) => tr(context, 'Tmavý'),
    ('cs', ThemeMode.system) => 'Podle systému',
    ('cs', ThemeMode.light) => 'Světlý',
    ('cs', ThemeMode.dark) => 'Tmavý',
    ('de', ThemeMode.system) => 'Systemeinstellung',
    ('de', ThemeMode.light) => 'Hell',
    ('de', ThemeMode.dark) => 'Dunkel',
    ('pl', ThemeMode.system) => 'Ustawienie systemowe',
    ('pl', ThemeMode.light) => 'Jasny',
    ('pl', ThemeMode.dark) => 'Ciemny',
    ('sk', ThemeMode.system) => 'Podľa systému',
    ('sk', ThemeMode.light) => 'Svetlý',
    ('sk', ThemeMode.dark) => 'Tmavý',
    ('uk', ThemeMode.system) => 'Як у системі',
    ('uk', ThemeMode.light) => 'Світла',
    ('uk', ThemeMode.dark) => 'Темна',
    ('vi', ThemeMode.system) => 'Theo hệ thống',
    ('vi', ThemeMode.light) => 'Sáng',
    ('vi', ThemeMode.dark) => 'Tối',
    (_, ThemeMode.system) => 'System default',
    (_, ThemeMode.light) => 'Light',
    (_, ThemeMode.dark) => 'Dark',
  };
}

String _themeSaveFailed(BuildContext context) => translatedOr(
  context,
  'Nastavení vzhledu se nepodařilo uložit.',
  Localizations.localeOf(context).languageCode == 'cs'
      ? 'Nastavení vzhledu se nepodařilo uložit.'
      : 'The appearance setting could not be saved.',
);

class ProfileActionTile extends StatelessWidget {
  const ProfileActionTile({
    super.key,
    required this.icon,
    required this.title,
    required this.onTap,
    this.subtitle,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
    color: Theme.of(context).colorScheme.surface,
    borderRadius: BorderRadius.circular(18),
    child: InkWell(
      borderRadius: BorderRadius.circular(18),
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: _shoutBorder),
        ),
        padding: const EdgeInsets.all(8),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Icon(icon, color: _shoutPrimary, size: 22),
            const SizedBox(height: 7),
            Text(
              title,
              softWrap: true,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontWeight: FontWeight.w700,
                height: 1.1,
                fontSize: 12,
              ),
            ),
            if (subtitle != null) ...[
              const SizedBox(height: 3),
              Text(
                subtitle!,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: _shoutSecondaryText,
                  fontSize: 10,
                ),
              ),
            ],
          ],
        ),
      ),
    ),
  );
}

class _ProfileWideAction extends StatelessWidget {
  const _ProfileWideAction({
    required this.icon,
    required this.title,
    required this.color,
    required this.onTap,
  });
  final IconData icon;
  final String title;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
    color: Theme.of(context).colorScheme.surface,
    borderRadius: BorderRadius.circular(18),
    child: InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: _shoutBorder),
        ),
        child: Row(
          children: [
            Icon(icon, color: color),
            const SizedBox(width: 14),
            Expanded(
              child: Text(
                title,
                style: TextStyle(color: color, fontWeight: FontWeight.w700),
              ),
            ),
            const SizedBox(width: 8),
            Icon(Icons.chevron_right_rounded, color: color),
          ],
        ),
      ),
    ),
  );
}

class EditProfilePage extends StatelessWidget {
  const EditProfilePage({super.key, required this.userId});
  final String userId;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(tr(context, 'Upravit profil'))),
    body: StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance
          .collection('users')
          .doc(userId)
          .liveSnapshots(),
      builder: (context, snapshot) {
        final profile = snapshot.data?.data();
        final nickname = profile?['nickname'] as String? ?? 'Načítání…';
        final avatarStyle = profile == null
            ? null
            : AvatarStyle.fromProfile(profile);
        return Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.all(20),
                children: [
                  Center(
                    child: avatarStyle == null
                        ? const IdentityAvatarPlaceholder(radius: 58)
                        : PublicIdentityAvatar(
                            identity: PublicIdentity(
                              nickname: nickname,
                              avatarStyle: avatarStyle,
                              businessLogoPath:
                                  profile?['businessLogoPath'] as String?,
                              businessLogoVersion:
                                  profile?['businessLogoVersion'] as int?,
                            ),
                            radius: 58,
                          ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    nickname,
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 24),
                  Card(
                    child: StreamBuilder<AccountRole>(
                      stream: _watchAccountRole(userId),
                      builder: (context, roleSnapshot) => ListTile(
                        leading: const Icon(
                          Icons.face_retouching_natural_outlined,
                        ),
                        title: Text(tr(context, 'Změnit avatar')),
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: profile == null || !roleSnapshot.hasData
                            ? null
                            : () async {
                                final selected =
                                    await showModalBottomSheet<AvatarStyle>(
                                      context: context,
                                      isScrollControlled: true,
                                      builder: (_) => AvatarPickerSheet(
                                        initialStyle: avatarStyle!,
                                        showBusinessLogoAction:
                                            roleSnapshot.data ==
                                            AccountRole.business,
                                        initialBusinessLogoPreview:
                                            profile['businessLogoPath'] !=
                                                    null &&
                                                profile['businessLogoVersion'] !=
                                                    null
                                            ? PublicIdentityAvatar(
                                                identity: PublicIdentity(
                                                  nickname: nickname,
                                                  avatarStyle: avatarStyle,
                                                  businessLogoPath:
                                                      profile['businessLogoPath']
                                                          as String?,
                                                  businessLogoVersion:
                                                      profile['businessLogoVersion']
                                                          as int?,
                                                ),
                                                radius: 54,
                                              )
                                            : null,
                                        onBusinessLogoSelected:
                                            roleSnapshot.data ==
                                                AccountRole.business
                                            ? (bytes) => _uploadBusinessLogo(
                                                context,
                                                bytes,
                                                profile,
                                                nickname,
                                              )
                                            : null,
                                      ),
                                    );
                                if (selected == null || !context.mounted) {
                                  return;
                                }
                                if (_useServerBusinessLogo &&
                                    profile['businessLogoPath'] != null) {
                                  await _storeServerBusinessLogo(
                                    context,
                                    userId,
                                    avatar: Map<String, String>.from(
                                      selected.toFirestore(),
                                    ),
                                  );
                                  return;
                                }
                                try {
                                  final db = FirebaseFirestore.instance;
                                  final oldLogoPath =
                                      profile['businessLogoPath'] as String?;
                                  final privateAvatarData = <String, dynamic>{
                                    ...selected.toFirestore(),
                                  };
                                  final publicAvatarData = <String, dynamic>{
                                    ...selected.publicProfileData(nickname),
                                  };
                                  if (oldLogoPath != null) {
                                    privateAvatarData.addAll({
                                      'businessLogoPath': FieldValue.delete(),
                                      'businessLogoVersion':
                                          FieldValue.delete(),
                                    });
                                    publicAvatarData.addAll({
                                      'businessLogoPath': FieldValue.delete(),
                                      'businessLogoVersion':
                                          FieldValue.delete(),
                                    });
                                  }
                                  final batch = db.batch()
                                    ..update(
                                      db.collection('users').doc(userId),
                                      privateAvatarData,
                                    )
                                    ..set(
                                      db
                                          .collection('publicProfiles')
                                          .doc(userId),
                                      publicAvatarData,
                                      SetOptions(merge: true),
                                    );
                                  await batch.commit();
                                  if (oldLogoPath != null) {
                                    try {
                                      await FirebaseStorage.instance
                                          .ref(oldLogoPath)
                                          .delete();
                                    } on FirebaseException {
                                      // Profil už bezpečně používá vestavěný avatar;
                                      // osiřelý soubor lze uklidit později.
                                    }
                                  }
                                  if (context.mounted) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        content: Text(
                                          tr(context, 'Avatar byl uložen.'),
                                        ),
                                      ),
                                    );
                                  }
                                } on FirebaseException catch (error) {
                                  if (!context.mounted) return;
                                  final message =
                                      error.code == 'permission-denied'
                                      ? 'Avatar se nepodařilo uložit kvůli oprávnění. Aktualizuj aplikaci a zkus to znovu.'
                                      : 'Avatar se nepodařilo uložit. Zkontroluj připojení a zkus to znovu.';
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      content: Text(tr(context, message)),
                                    ),
                                  );
                                }
                              },
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.edit_outlined),
                      title: Text(AppLocalizations.of(context)!.changeNickname),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: profile == null
                          ? null
                          : () => _showNicknameChange(
                              context,
                              profile,
                              nickname,
                              userId,
                            ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.lock_outline),
                      title: Text(tr(context, 'Změnit heslo')),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => showDialog<void>(
                        context: context,
                        builder: (_) => const ChangePasswordDialog(),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
                child: _ProfileWideAction(
                  icon: Icons.delete_outline,
                  title: AppLocalizations.of(context)!.deleteAccount,
                  color: Colors.red.shade700,
                  onTap: () => _requestAccountDeletion(context),
                ),
              ),
            ),
          ],
        );
      },
    ),
  );

  Future<bool> _uploadBusinessLogo(
    BuildContext context,
    Uint8List bytes,
    Map<String, dynamic> profile,
    String nickname,
  ) async {
    if (_useServerBusinessLogo) {
      return _storeServerBusinessLogo(context, userId, bytes: bytes);
    }
    final version = DateTime.now().millisecondsSinceEpoch;
    final path = 'businessLogos/$userId/logo-$version.png';
    final reference = FirebaseStorage.instance.ref(path);
    final oldPath = profile['businessLogoPath'] as String?;
    try {
      await reference.putData(
        bytes,
        SettableMetadata(
          contentType: 'image/png',
          cacheControl: 'public,max-age=31536000,immutable',
        ),
      );
      final logoData = <String, dynamic>{
        'businessLogoPath': path,
        'businessLogoVersion': version,
      };
      final db = FirebaseFirestore.instance;
      final batch = db.batch()
        ..update(db.collection('users').doc(userId), logoData)
        ..set(db.collection('publicProfiles').doc(userId), {
          ...logoData,
          'nickname': nickname,
        }, SetOptions(merge: true));
      await batch.commit();
      if (oldPath != null && oldPath != path) {
        try {
          await FirebaseStorage.instance.ref(oldPath).delete();
        } on FirebaseException {
          // Nové logo už je bezpečně aktivní; starý soubor lze uklidit později.
        }
      }
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(businessTr(context, 'Business logo bylo uložené.')),
          ),
        );
      }
      return true;
    } on FirebaseException catch (error) {
      try {
        await reference.delete();
      } on FirebaseException {
        // Soubor nemusel vzniknout nebo jej už Storage odstranilo.
      }
      if (!context.mounted) return false;
      final message = error.code == 'permission-denied'
          ? 'Logo se nepodařilo uložit kvůli oprávnění účtu.'
          : 'Logo se nepodařilo uložit. Zkontroluj připojení a zkus to znovu.';
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(businessTr(context, message))));
      return false;
    }
  }
}

Future<bool> _storeServerBusinessLogo(
  BuildContext context,
  String uid, {
  Uint8List? bytes,
  Map<String, String>? avatar,
}) async {
  try {
    await _businessLogos.update(uid, png: bytes, avatar: avatar);
    if (context.mounted && FirebaseAuth.instance.currentUser?.uid == uid) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            businessTr(
              context,
              bytes == null
                  ? 'Avatar byl uložen.'
                  : 'Business logo bylo uložené.',
            ),
          ),
        ),
      );
    }
    return true;
  } catch (e) {
    debugPrint(
      'Business logo request failed: code=${e is FirebaseException ? liveDataFailureCode(e) : 'local-storage'}',
    );
    if (context.mounted && FirebaseAuth.instance.currentUser?.uid == uid) {
      final canRetry = _businessLogos.hasPending(uid);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            businessTr(
              context,
              'Logo se nepodařilo uložit. Zkontroluj připojení a zkus to znovu.',
            ),
          ),
          showCloseIcon: canRetry,
          action: canRetry
              ? SnackBarAction(
                  label: tr(context, 'Zkusit znovu'),
                  onPressed: () async {
                    try {
                      await _businessLogos.retry(uid);
                    } catch (retry) {
                      debugPrint(
                        'Business logo retry failed: code=${retry is FirebaseException ? liveDataFailureCode(retry) : 'local-storage'}',
                      );
                    }
                  },
                )
              : null,
        ),
      );
    }
    return false;
  }
}

Future<void> _selectProfileLanguage(BuildContext context, String userId) async {
  final epoch = feedAccess.identityEpoch;
  bool isCurrent() =>
      epoch == feedAccess.identityEpoch &&
      FirebaseAuth.instance.currentUser?.uid == userId;
  final language = await showLanguagePicker(context);
  if (language == null) return;
  try {
    final saved = await appLocale.selectForProfile(
      language,
      isCurrent: isCurrent,
      update: (code) => FirebaseFirestore.instance
          .collection('users')
          .doc(userId)
          .update({'language': code}),
    );
    if (saved == false && isCurrent() && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            tr(context, 'Volbu jazyka se nepodařilo uložit do zařízení.'),
          ),
        ),
      );
    }
  } on FirebaseException {
    if (!isCurrent() || !context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          tr(context, 'Akci se nepodařilo dokončit. Zkus to znovu.'),
        ),
      ),
    );
  }
}

Future<void> _showNicknameChange(
  BuildContext context,
  Map<String, dynamic> profile,
  String nickname,
  String userId,
) async {
  if (!_nicknameChangeAvailable(profile)) {
    final changedAt = (profile['nicknameChangedAt'] as Timestamp?)?.toDate();
    final nextDate = changedAt?.add(const Duration(days: 30));
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          nextDate == null
              ? tr(context, 'Přezdívku zatím nelze změnit.')
              : '${tr(context, 'Další změna přezdívky bude možná')} ${_shortDate(nextDate)}.',
        ),
      ),
    );
    return;
  }
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      title: Text(AppLocalizations.of(dialogContext)!.changeNickname),
      content: Text(
        tr(
          dialogContext,
          'Tuto změnu je možné provést pouze jednou za 30 dní. Chceš pokračovat?',
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialogContext, false),
          child: Text(tr(dialogContext, 'Zrušit')),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(dialogContext, true),
          child: Text(tr(dialogContext, 'Ano')),
        ),
      ],
    ),
  );
  if (confirmed == true && context.mounted) {
    await showDialog<void>(
      context: context,
      builder: (_) =>
          ChangeNicknameDialog(currentNickname: nickname, userId: userId),
    );
  }
}

Future<void> _requestAccountDeletion(BuildContext context) async {
  final user = FirebaseAuth.instance.currentUser;
  if (user == null) return;
  final outcome = await requestAccountDeletion(context, user);
  if (outcome == AccountDeletionOutcome.completed && context.mounted) {
    Navigator.of(context).popUntil((route) => route.isFirst);
  }
}
