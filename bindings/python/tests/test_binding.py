from unittest import TestCase

from tree_sitter import Language, Parser
import tree_sitter_c_sharp


class TestLanguage(TestCase):
    def test_can_load_grammar(self):
        try:
            Parser(Language(tree_sitter_c_sharp.language()))
        except Exception:
            self.fail("Error loading CSharp grammar")

    def test_has_queries(self):
        for name in ("HIGHLIGHTS_QUERY", "INJECTIONS_QUERY", "LOCALS_QUERY", "TAGS_QUERY"):
            with self.subTest(name):
                self.assertTrue(getattr(tree_sitter_c_sharp, name))
