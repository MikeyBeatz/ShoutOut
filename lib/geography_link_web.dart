import 'package:web/web.dart' as web;

const geographyLinksSupported = true;
void openGeographyAttribution(String source) {
  final url = switch (source) {
    'geoapify' => 'https://www.geoapify.com/',
    'openstreetmap' => 'https://www.openstreetmap.org/copyright',
    _ => null,
  };
  if (url != null) web.window.open(url, '_blank', 'noopener,noreferrer');
}
