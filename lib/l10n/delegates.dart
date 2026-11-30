import 'package:country_picker/country_picker.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'app_localizations.dart';
import 'esperanto_localizations.dart';
import 'esperanto_countries.dart';

const appLocalizationDelegates = <LocalizationsDelegate<dynamic>>[
  AppLocalizations.delegate,
  EsperantoMaterialDelegate(),
  EsperantoCupertinoDelegate(),
  EsperantoWidgetsDelegate(),
  AdditionalCountryDelegate(),
  CountryLocalizations.delegate,
  GlobalMaterialLocalizations.delegate,
  GlobalWidgetsLocalizations.delegate,
  GlobalCupertinoLocalizations.delegate,
];
