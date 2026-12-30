import 'package:flutter/material.dart';

import 'account_role.dart';
import 'l10n/text.dart';

void exitStaffWorkspace(BuildContext context) {
  final staff = ModalRoute.of(context);
  if (staff == null || !staff.isCurrent) return;
  final navigator = Navigator.of(context);
  if (staff.isFirst) {
    // A standalone staff route has no guarded home underneath it.
    navigator.pushReplacementNamed('/');
    return;
  }
  // An open drawer consumes the first pop via its local history entry.
  // Leave the staff route itself, preserving the existing app and its state.
  navigator.popUntil((route) => route != staff);
}

String staffRoleLabel(BuildContext context, AccountRole role) =>
    tr(context, switch (role) {
      AccountRole.moderator => 'Moderátor',
      AccountRole.seniorModerator => 'Senior moderátor',
      AccountRole.administrator => 'Administrátor',
      AccountRole.owner => 'Vlastník',
      AccountRole.business => 'Business',
      AccountRole.user => 'Uživatel',
    });

enum StaffSection {
  overview('Přehled', Icons.dashboard_outlined),
  shouts('Shouty', Icons.public_outlined),
  reports('Hlášení', Icons.flag_outlined),
  sanctions('Postihy', Icons.gavel_outlined),
  bugs('Hlášení chyb', Icons.bug_report_outlined),
  users('Uživatelé', Icons.people_outline),
  business('Business ověření', Icons.storefront_outlined),
  technicalLogs('Systémový dohled', Icons.monitor_heart_outlined),
  archive('Neveřejný archiv', Icons.inventory_2_outlined);

  const StaffSection(this.label, this.icon);
  final String label;
  final IconData icon;
}

class StaffNavigation extends StatefulWidget {
  const StaffNavigation({
    super.key,
    required this.role,
    required this.archiveEnabled,
    this.technicalLogsEnabled = false,
    required this.pageBuilder,
  });

  final AccountRole role;
  final bool archiveEnabled;
  final bool technicalLogsEnabled;
  final Widget Function(StaffSection, ValueChanged<StaffSection>) pageBuilder;

  @override
  State<StaffNavigation> createState() => _StaffNavigationState();
}

class _StaffNavigationState extends State<StaffNavigation> {
  StaffSection _selected = StaffSection.overview;

  List<StaffSection> get _sections => [
    StaffSection.overview,
    StaffSection.shouts,
    StaffSection.reports,
    StaffSection.sanctions,
    StaffSection.bugs,
    StaffSection.users,
    if (widget.role.isAtLeast(AccountRole.administrator)) ...[
      StaffSection.business,
      if (widget.technicalLogsEnabled) StaffSection.technicalLogs,
      if (widget.archiveEnabled) StaffSection.archive,
    ],
  ];

  @override
  void didUpdateWidget(StaffNavigation oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_sections.contains(_selected) ||
        (_selected == StaffSection.technicalLogs &&
            oldWidget.role != widget.role)) {
      _selected = StaffSection.overview;
    }
  }

  void _open(StaffSection section) {
    if (_sections.contains(section)) setState(() => _selected = section);
  }

  @override
  Widget build(BuildContext context) {
    final sections = _sections;
    final wide = MediaQuery.sizeOf(context).width >= 900;
    final role = staffRoleLabel(context, widget.role);
    final labels = {
      for (final section in sections) section: tr(context, section.label),
    };
    final title = labels[_selected]!;
    void exitStaff() => exitStaffWorkspace(context);

    return Scaffold(
      appBar: AppBar(
        title: Text(
          wide
              ? trArgs(context, 'ShoutOut – {value0}', {'value0': title})
              : title,
          overflow: TextOverflow.ellipsis,
        ),
        actions: wide
            ? [
                Flexible(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    child: Text(role, overflow: TextOverflow.ellipsis),
                  ),
                ),
                IconButton(
                  tooltip: tr(context, 'Běžná aplikace'),
                  onPressed: exitStaff,
                  icon: const Icon(Icons.campaign_outlined),
                ),
              ]
            : const [EndDrawerButton()],
      ),
      endDrawer: wide
          ? null
          : Builder(
              builder: (context) => Drawer(
                child: SafeArea(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Column(
                      children: [
                        ListTile(
                          title: const Text('ShoutOut'),
                          subtitle: Text(role),
                          trailing: CloseButton(
                            onPressed: Scaffold.of(context).closeEndDrawer,
                          ),
                        ),
                        const Divider(),
                        for (final section in sections)
                          ListTile(
                            minTileHeight: 52,
                            selected: section == _selected,
                            selectedTileColor: Theme.of(
                              context,
                            ).colorScheme.primaryContainer,
                            selectedColor: Theme.of(
                              context,
                            ).colorScheme.onPrimaryContainer,
                            leading: Icon(section.icon),
                            title: Text(labels[section]!),
                            trailing: section == _selected
                                ? const Icon(Icons.check)
                                : null,
                            onTap: () {
                              Scaffold.of(context).closeEndDrawer();
                              _open(section);
                            },
                          ),
                        const Divider(),
                        ListTile(
                          leading: const Icon(Icons.campaign_outlined),
                          title: Text(tr(context, 'Běžná aplikace')),
                          onTap: exitStaff,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
      body: Row(
        children: [
          if (wide) ...[
            NavigationRail(
              scrollable: true,
              selectedIndex: sections.indexOf(_selected),
              labelType: NavigationRailLabelType.all,
              onDestinationSelected: (index) => _open(sections[index]),
              destinations: [
                for (final section in sections)
                  NavigationRailDestination(
                    icon: Icon(section.icon),
                    label: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 160),
                      child: Text(
                        labels[section]!,
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ),
              ],
            ),
            const VerticalDivider(width: 1),
          ],
          Expanded(
            child: IndexedStack(
              index: sections.indexOf(_selected),
              children: [
                for (final section in sections)
                  // Opening the log view creates an audit. Never preload it or
                  // keep sensitive rows mounted after leaving the section.
                  if (section == StaffSection.technicalLogs &&
                      section != _selected)
                    const SizedBox.shrink()
                  else
                    widget.pageBuilder(section, _open),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
