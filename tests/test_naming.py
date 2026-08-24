import unittest

from haploviz.naming import prefixed_name, validate_output_prefix


class OutputNamingTests(unittest.TestCase):
    def test_prefix_is_applied_consistently(self) -> None:
        self.assertEqual(
            prefixed_name("Sobic.001G152901", "project.json"),
            "Sobic.001G152901.project.json",
        )
        self.assertEqual(prefixed_name(None, "project.json"), "project.json")

    def test_prefix_rejects_paths_and_windows_reserved_names(self) -> None:
        for invalid in ("../other", "gene/name", "gene:name", "CON", " "):
            with self.subTest(prefix=invalid):
                with self.assertRaises(ValueError):
                    validate_output_prefix(invalid)


if __name__ == "__main__":
    unittest.main()
