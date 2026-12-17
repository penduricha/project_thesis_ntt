# Vietnamese spelling word list

`vi_VN.dic` is the Vietnamese word list from LibreOffice's `dictionaries` repository, `vi/vi_VN.dic`, pinned to repository commit `a4473e06b56bfe35187e302754f6baaa8d75e54f` (upstream blob `d9395e9b75c613a830cb5a360e5932ab03d97c4c`). The upstream English notice names Ivan Garcia and Nguyễn Xuân Minh as authors, says the list is based on Hồ Ngọc Đức's Vietnamese dictionary, and declares the spellchecker GPL version 2.

- Upstream notice: [`LICENSES-en.txt`](LICENSES-en.txt)
- Full GPL v2 text: [`GPL-2.txt`](GPL-2.txt)
- Upstream source: <https://github.com/LibreOffice/dictionaries/tree/a4473e06b56bfe35187e302754f6baaa8d75e54f/vi>
- The word-list file is included unmodified.

The application uses exact, case-insensitive NFC syllable membership only. It does **not** implement Hunspell's suggestions, does not infer a correction, and conservatively checks only tokens containing Vietnamese-specific letters/diacritics. An unknown token is a review prompt—not proof of an error. Unaccented misspellings, proper names, specialist vocabulary, and some compound/formatting cases may be missed or flagged. E1 results must be evaluated against the expert-annotated set before any quality claim is made.
