"""Offline tests for draft contact translation. No translation service calls."""

import unittest
from unittest.mock import patch

from generate_legal_translations import LANGUAGES, sections
from generate_transitional_translations import translate


class ContactTranslationTest(unittest.TestCase):
    def test_existing_addresses_and_brand_never_reach_the_translator(self):
        source = [
            body
            for name in ("_enTerms", "_enPrivacy")
            for _, body in sections(name)
            if "support@shoutout.app" in body
        ]
        self.assertEqual(len(source), 2)
        for language in LANGUAGES:
            for body in source:
                with self.subTest(language=language, body=body[:10]):
                    with patch("generate_transitional_translations.translate_segment",
                               side_effect=lambda part, _: part.upper()) as service:
                        result = translate(body, language)
                    self.assertTrue(service.called)
                    for call in service.call_args_list:
                        self.assertNotIn("@", call.args[0])
                        self.assertNotIn("shoutout", call.args[0].lower())
                    self.assertEqual(result.count("support@shoutout.app"), 1)
                    self.assertEqual(result.count("ShoutOut"), body.count("ShoutOut"))


if __name__ == "__main__":
    unittest.main()
