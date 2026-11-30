import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';

// Esperanto uses the same one/other count rule as English. Only the plural
// mechanics are reused; all displayed words and calendar formats are Esperanto.
// No SDK files or global intl locale tables are changed.
const _months = [
  'januaro',
  'februaro',
  'marto',
  'aprilo',
  'majo',
  'junio',
  'julio',
  'aŭgusto',
  'septembro',
  'oktobro',
  'novembro',
  'decembro',
];
const _shortMonths = [
  'jan',
  'feb',
  'mar',
  'apr',
  'maj',
  'jun',
  'jul',
  'aŭg',
  'sep',
  'okt',
  'nov',
  'dec',
];
const _weekdays = [
  'dimanĉo',
  'lundo',
  'mardo',
  'merkredo',
  'ĵaŭdo',
  'vendredo',
  'sabato',
];

class EsperantoMaterialDelegate
    extends LocalizationsDelegate<MaterialLocalizations> {
  const EsperantoMaterialDelegate();
  @override
  bool isSupported(Locale locale) => locale.languageCode == 'eo';
  @override
  Future<MaterialLocalizations> load(Locale locale) async {
    await initializeDateFormatting('en');
    return EsperantoMaterialLocalizations();
  }

  @override
  bool shouldReload(EsperantoMaterialDelegate old) => false;
}

class EsperantoCupertinoDelegate
    extends LocalizationsDelegate<CupertinoLocalizations> {
  const EsperantoCupertinoDelegate();
  @override
  bool isSupported(Locale locale) => locale.languageCode == 'eo';
  @override
  Future<CupertinoLocalizations> load(Locale locale) async {
    await initializeDateFormatting('en');
    return EsperantoCupertinoLocalizations();
  }

  @override
  bool shouldReload(EsperantoCupertinoDelegate old) => false;
}

class EsperantoWidgetsDelegate
    extends LocalizationsDelegate<WidgetsLocalizations> {
  const EsperantoWidgetsDelegate();
  @override
  bool isSupported(Locale locale) => locale.languageCode == 'eo';
  @override
  Future<WidgetsLocalizations> load(Locale locale) async =>
      const EsperantoWidgetsLocalizations();
  @override
  bool shouldReload(EsperantoWidgetsDelegate old) => false;
}

class EsperantoMaterialLocalizations extends MaterialLocalizationEn {
  EsperantoMaterialLocalizations()
    : super(
        fullYearFormat: DateFormat.y('en'),
        compactDateFormat: DateFormat('dd/MM/yyyy', 'en'),
        shortDateFormat: DateFormat.MMMd('en'),
        mediumDateFormat: DateFormat.MMMEd('en'),
        longDateFormat: DateFormat.yMMMMEEEEd('en'),
        yearMonthFormat: DateFormat.yMMMM('en'),
        shortMonthDayFormat: DateFormat.MMMd('en'),
        decimalFormat: NumberFormat('#,##0.###', 'fr'),
        twoDigitZeroPaddedFormat: NumberFormat('00', 'en'),
      );
  @override
  String formatYear(DateTime date) => '${date.year}';
  @override
  String formatCompactDate(DateTime date) =>
      '${date.day.toString().padLeft(2, '0')}/${date.month.toString().padLeft(2, '0')}/${date.year.toString().padLeft(4, '0')}';
  @override
  String formatShortDate(DateTime date) =>
      '${date.day}. ${_shortMonths[date.month - 1]}';
  @override
  String formatShortMonthDay(DateTime date) => formatShortDate(date);
  @override
  String formatMediumDate(DateTime date) =>
      '${_weekdays[date.weekday % 7]}, ${formatShortDate(date)}';
  @override
  String formatFullDate(DateTime date) =>
      '${_weekdays[date.weekday % 7]}, la ${date.day}-a de ${_months[date.month - 1]} ${date.year}';
  @override
  String formatMonthYear(DateTime date) =>
      '${_months[date.month - 1]} ${date.year}';
  @override
  List<String> get narrowWeekdays => const ['D', 'L', 'M', 'M', 'Ĵ', 'V', 'S'];
  @override
  int get firstDayOfWeekIndex => 1;
  @override
  DateTime? parseCompactDate(String? inputString) {
    final m = RegExp(
      r'^(\d{1,2})/(\d{1,2})/(\d{4})$',
    ).firstMatch(inputString?.trim() ?? '');
    if (m == null) return null;
    final day = int.parse(m[1]!),
        month = int.parse(m[2]!),
        year = int.parse(m[3]!);
    if (year < 1) return null;
    final date = DateTime(year, month, day);
    return date.year == year && date.month == month && date.day == day
        ? date
        : null;
  }

  @override
  TimeOfDayFormat get timeOfDayFormatRaw => TimeOfDayFormat.HH_colon_mm;
  @override
  String get aboutListTileTitleRaw => r'Pri $applicationName';
  @override
  String get alertDialogLabel => 'Averto';
  @override
  String get anteMeridiemAbbreviation => 'atm';
  @override
  String get postMeridiemAbbreviation => 'ptm';
  @override
  String get backButtonTooltip => 'Reen';
  @override
  String get bottomSheetLabel => 'Malsupra panelo';
  @override
  String get calendarModeButtonLabel => 'Ŝanĝi al kalendaro';
  @override
  String get cancelButtonLabel => 'Nuligi';
  @override
  String get clearButtonTooltip => 'Forviŝi tekston';
  @override
  String get closeButtonLabel => 'Fermi';
  @override
  String get closeButtonTooltip => 'Fermi';
  @override
  String get collapsedHint => 'Etendita';
  @override
  String get collapsedIconTapHint => 'Etendi';
  @override
  String get continueButtonLabel => 'Daŭrigi';
  @override
  String get copyButtonLabel => 'Kopii';
  @override
  String get currentDateLabel => 'Hodiaŭ';
  @override
  String get cutButtonLabel => 'Eltondi';
  @override
  String get dateHelpText => 'tt/mm/jjjj';
  @override
  String get dateInputLabel => 'Enigu daton';
  @override
  String get dateOutOfRangeLabel => 'Ekster la intervalo.';
  @override
  String get datePickerHelpText => 'Elektu daton';
  @override
  String get dateRangeEndDateSemanticLabelRaw => r'Fina dato $fullDate';
  @override
  String get dateRangeEndLabel => 'Fina dato';
  @override
  String get dateRangePickerHelpText => 'Elektu intervalon';
  @override
  String get dateRangeStartDateSemanticLabelRaw => r'Komenca dato $fullDate';
  @override
  String get dateRangeStartLabel => 'Komenca dato';
  @override
  String get dateSeparator => '/';
  @override
  String get deleteButtonTooltip => 'Forigi';
  @override
  String get dialModeButtonLabel => 'Ŝanĝi al horloĝa elektilo';
  @override
  String get dialogLabel => 'Dialogo';
  @override
  String get drawerLabel => 'Navigada menuo';
  @override
  String get expandedHint => 'Faldita';
  @override
  String get expandedIconTapHint => 'Faldi';
  @override
  String get expansionTileCollapsedHint => 'duoble tuŝu por etendi';
  @override
  String get expansionTileCollapsedTapHint => 'Etendi por pliaj detaloj';
  @override
  String get expansionTileExpandedHint => 'duoble tuŝu por faldi';
  @override
  String get expansionTileExpandedTapHint => 'Faldi';
  @override
  String get firstPageTooltip => 'Unua paĝo';
  @override
  String get hideAccountsLabel => 'Kaŝi kontojn';
  @override
  String get inputDateModeButtonLabel => 'Ŝanĝi al enigo';
  @override
  String get inputTimeModeButtonLabel => 'Ŝanĝi al teksta enigo';
  @override
  String get invalidDateFormatLabel => 'Nevalida formato.';
  @override
  String get invalidDateRangeLabel => 'Nevalida intervalo.';
  @override
  String get invalidTimeLabel => 'Enigu validan horon';
  @override
  String get lastPageTooltip => 'Lasta paĝo';
  @override
  String get licensesPageTitle => 'Permesiloj';
  @override
  String? get licensesPackageDetailTextOne => '1 permesilo';
  @override
  String get licensesPackageDetailTextOther => r'$licenseCount permesiloj';
  @override
  String get lookUpButtonLabel => 'Kontroli';
  @override
  String get menuBarMenuLabel => 'Menubreto';
  @override
  String get menuDismissLabel => 'Fermi menuon';
  @override
  String get modalBarrierDismissLabel => 'Fermi';
  @override
  String get moreButtonTooltip => 'Pli';
  @override
  String get nextMonthTooltip => 'Sekva monato';
  @override
  String get nextPageTooltip => 'Sekva paĝo';
  @override
  String get okButtonLabel => 'Bone';
  @override
  String get openAppDrawerTooltip => 'Malfermi navigadan menuon';
  @override
  String get pageRowsInfoTitleRaw => r'$firstRow–$lastRow el $rowCount';
  @override
  String get pageRowsInfoTitleApproximateRaw =>
      r'$firstRow–$lastRow el proksimume $rowCount';
  @override
  String get pasteButtonLabel => 'Alglui';
  @override
  String get popupMenuLabel => 'Ŝprucmenuo';
  @override
  String get previousMonthTooltip => 'Antaŭa monato';
  @override
  String get previousPageTooltip => 'Antaŭa paĝo';
  @override
  String get refreshIndicatorSemanticLabel => 'Aktualigi';
  @override
  String? get remainingTextFieldCharacterCountOne => '1 signo restas';
  @override
  String get remainingTextFieldCharacterCountOther =>
      r'$remainingCount signoj restas';
  @override
  String? get remainingTextFieldCharacterCountZero => 'Neniuj signoj restas';
  @override
  String get reorderItemDown => 'Movi malsupren';
  @override
  String get reorderItemLeft => 'Movi maldekstren';
  @override
  String get reorderItemRight => 'Movi dekstren';
  @override
  String get reorderItemToEnd => 'Movi al la fino';
  @override
  String get reorderItemToStart => 'Movi al la komenco';
  @override
  String get reorderItemUp => 'Movi supren';
  @override
  String get rowsPerPageTitle => 'Vicoj en paĝo:';
  @override
  String get saveButtonLabel => 'Konservi';
  @override
  String get scanTextButtonLabel => 'Skani tekston';
  @override
  String get scrimLabel => 'Fona tavolo';
  @override
  String get scrimOnTapHintRaw => r'Fermi $modalRouteContentName';
  @override
  String get searchFieldLabel => 'Serĉi';
  @override
  String get searchWebButtonLabel => 'Serĉi en la reto';
  @override
  String get selectAllButtonLabel => 'Elekti ĉion';
  @override
  String get selectYearSemanticsLabel => 'Elektu jaron';
  @override
  String get selectedDateLabel => 'Elektita';
  @override
  String? get selectedRowCountTitleOne => '1 ero elektita';
  @override
  String get selectedRowCountTitleOther => r'$selectedRowCount eroj elektitaj';
  @override
  String? get selectedRowCountTitleZero => 'Neniuj eroj elektitaj';
  @override
  String get shareButtonLabel => 'Kunhavigi';
  @override
  String get showAccountsLabel => 'Montri kontojn';
  @override
  String get showMenuTooltip => 'Montri menuon';
  @override
  String get signedInLabel => 'Ensalutinta';
  @override
  String get tabLabelRaw => r'Langeto $tabIndex el $tabCount';
  @override
  String get timePickerDialHelpText => 'Elektu horon';
  @override
  String get timePickerHourLabel => 'Horo';
  @override
  String get timePickerHourModeAnnouncement => 'Elektu horojn';
  @override
  String get timePickerInputHelpText => 'Enigu horon';
  @override
  String get timePickerMinuteLabel => 'Minuto';
  @override
  String get timePickerMinuteModeAnnouncement => 'Elektu minutojn';
  @override
  String get unspecifiedDate => 'Dato';
  @override
  String get unspecifiedDateRange => 'Datintervalo';
  @override
  String get viewLicensesButtonLabel => 'Montri permesilojn';
}

class EsperantoCupertinoLocalizations extends CupertinoLocalizationEn {
  EsperantoCupertinoLocalizations()
    : super(
        fullYearFormat: DateFormat.y('en'),
        dayFormat: DateFormat.d('en'),
        weekdayFormat: DateFormat.EEEE('en'),
        mediumDateFormat: DateFormat.MMMEd('en'),
        singleDigitHourFormat: DateFormat.H('en'),
        singleDigitMinuteFormat: DateFormat.m('en'),
        doubleDigitMinuteFormat: DateFormat('mm', 'en'),
        singleDigitSecondFormat: DateFormat.s('en'),
        decimalFormat: NumberFormat('#,##0.###', 'fr'),
      );
  @override
  String datePickerMonth(int monthIndex) => _months[monthIndex - 1];
  @override
  String datePickerStandaloneMonth(int monthIndex) => _months[monthIndex - 1];
  @override
  String datePickerMediumDate(DateTime date) =>
      '${_weekdays[date.weekday % 7]}, ${date.day}. ${_shortMonths[date.month - 1]}';
  @override
  String get datePickerDateOrderString => 'dmy';
  @override
  String get datePickerDateTimeOrderString => 'date_time_dayPeriod';
  @override
  String get alertDialogLabel => 'Averto';
  @override
  String get anteMeridiemAbbreviation => 'atm';
  @override
  String get postMeridiemAbbreviation => 'ptm';
  @override
  String get backButtonLabel => 'Reen';
  @override
  String get cancelButtonLabel => 'Nuligi';
  @override
  String get clearButtonLabel => 'Forviŝi';
  @override
  String get collapsedHint => 'Etendita';
  @override
  String get copyButtonLabel => 'Kopii';
  @override
  String get cutButtonLabel => 'Eltondi';
  @override
  String? get datePickerHourSemanticsLabelOne => r'$hour horo';
  @override
  String get datePickerHourSemanticsLabelOther => r'$hour horoj';
  @override
  String? get datePickerMinuteSemanticsLabelOne => '1 minuto';
  @override
  String get datePickerMinuteSemanticsLabelOther => r'$minute minutoj';
  @override
  String get expandedHint => 'Faldita';
  @override
  String get expansionTileCollapsedHint => 'duoble tuŝu por etendi';
  @override
  String get expansionTileCollapsedTapHint => 'Etendi por pliaj detaloj';
  @override
  String get expansionTileExpandedHint => 'duoble tuŝu por faldi';
  @override
  String get expansionTileExpandedTapHint => 'Faldi';
  @override
  String get lookUpButtonLabel => 'Kontroli';
  @override
  String get menuDismissLabel => 'Fermi menuon';
  @override
  String get modalBarrierDismissLabel => 'Fermi';
  @override
  String get noSpellCheckReplacementsLabel => 'Neniuj anstataŭaĵoj trovitaj';
  @override
  String get pasteButtonLabel => 'Alglui';
  @override
  String get searchTextFieldPlaceholderLabel => 'Serĉi';
  @override
  String get searchWebButtonLabel => 'Serĉi en la reto';
  @override
  String get selectAllButtonLabel => 'Elekti ĉion';
  @override
  String get shareButtonLabel => 'Kunhavigi…';
  @override
  String get tabSemanticsLabelRaw => r'Langeto $tabIndex el $tabCount';
  @override
  String? get timerPickerHourLabelOne => 'horo';
  @override
  String get timerPickerHourLabelOther => 'horoj';
  @override
  String? get timerPickerMinuteLabelOne => 'minuto';
  @override
  String get timerPickerMinuteLabelOther => 'minutoj';
  @override
  String? get timerPickerSecondLabelOne => 'sekundo';
  @override
  String get timerPickerSecondLabelOther => 'sekundoj';
  @override
  String get todayLabel => 'Hodiaŭ';
}

class EsperantoWidgetsLocalizations extends WidgetsLocalizationEn {
  const EsperantoWidgetsLocalizations();
  @override
  String get copyButtonLabel => 'Kopii';
  @override
  String get cutButtonLabel => 'Eltondi';
  @override
  String get lookUpButtonLabel => 'Kontroli';
  @override
  String get pasteButtonLabel => 'Alglui';
  @override
  String get reorderItemDown => 'Movi malsupren';
  @override
  String get reorderItemLeft => 'Movi maldekstren';
  @override
  String get reorderItemRight => 'Movi dekstren';
  @override
  String get reorderItemToEnd => 'Movi al la fino';
  @override
  String get reorderItemToStart => 'Movi al la komenco';
  @override
  String get reorderItemUp => 'Movi supren';
  @override
  String get searchResultsFound => 'Serĉrezultoj trovitaj';
  @override
  String get searchWebButtonLabel => 'Serĉi en la reto';
  @override
  String get selectAllButtonLabel => 'Elekti ĉion';
  @override
  String get shareButtonLabel => 'Kunhavigi';
}
