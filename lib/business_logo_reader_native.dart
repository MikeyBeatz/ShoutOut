import 'dart:typed_data';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_storage/firebase_storage.dart';

Future<Uint8List?> readBusinessLogoBytes({
  required String appName,
  required String bucket,
  required String path,
  required int maximumBytes,
}) => FirebaseStorage.instanceFor(
  app: Firebase.app(appName),
  bucket: bucket,
).ref(path).getData(maximumBytes);
