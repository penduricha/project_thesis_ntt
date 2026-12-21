package com.example.server_ai_worker.service.ai;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Small exact-match lookup for Vietnamese syllables, backed by the bundled LibreOffice word list.
 * This is deliberately not a full Hunspell implementation: the upstream Vietnamese affix file
 * contains suggestion maps, not inflection rules, and this checker does not generate corrections.
 */
public final class VietnameseSpellingDictionary {
    private static final String RESOURCE = "/dictionaries/vi_VN.dic";
    private static final String VIETNAMESE_SPECIFIC_LETTERS =
            "ăâđêôơư" +
            "áàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩị" +
            "óòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ";
    /** Map traditional second-vowel tone placement to the current oa/oe/uy spelling. */
    private static final Map<String, String> TONE_PLACEMENT_VARIANTS = Map.ofEntries(
            Map.entry("oà", "òa"), Map.entry("oá", "óa"), Map.entry("oả", "ỏa"),
            Map.entry("oã", "õa"), Map.entry("oạ", "ọa"),
            Map.entry("oè", "òe"), Map.entry("oé", "óe"), Map.entry("oẻ", "ỏe"),
            Map.entry("oẽ", "õe"), Map.entry("oẹ", "ọe"),
            Map.entry("uỳ", "ùy"), Map.entry("uý", "úy"), Map.entry("uỷ", "ủy"),
            Map.entry("uỹ", "ũy"), Map.entry("uỵ", "ụy"));

    private final Set<String> syllables;

    private VietnameseSpellingDictionary(Set<String> syllables) {
        this.syllables = Collections.unmodifiableSet(syllables);
    }

    public static VietnameseSpellingDictionary loadBundled() {
        try (InputStream stream = VietnameseSpellingDictionary.class.getResourceAsStream(RESOURCE)) {
            if (stream == null) {
                throw new IllegalStateException("Missing bundled Vietnamese dictionary: " + RESOURCE);
            }
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                String header = reader.readLine();
                int expectedEntries;
                try {
                    expectedEntries = Integer.parseInt(header == null ? "" : header.trim());
                } catch (NumberFormatException ex) {
                    throw new IllegalStateException("Invalid Vietnamese dictionary entry-count header", ex);
                }
                if (expectedEntries < 1) {
                    throw new IllegalStateException("Vietnamese dictionary is empty");
                }

                Set<String> words = new HashSet<>(expectedEntries * 2);
                int loadedEntries = 0;
                String line;
                while ((line = reader.readLine()) != null) {
                    String word = normalize(line);
                    if (!word.isEmpty()) {
                        loadedEntries++;
                        words.add(word);
                    }
                }
                if (loadedEntries != expectedEntries) {
                    throw new IllegalStateException("Vietnamese dictionary count mismatch: expected "
                            + expectedEntries + ", loaded " + loadedEntries);
                }
                return new VietnameseSpellingDictionary(words);
            }
        } catch (IOException ex) {
            throw new IllegalStateException("Could not load bundled Vietnamese dictionary", ex);
        }
    }

    public boolean contains(String token) {
        return token != null && syllables.contains(normalize(token));
    }

    /**
     * Conservative gate: only tokens containing a Vietnamese-specific letter/diacritic are checked.
     * This avoids flagging ordinary English terms and acronyms, at the cost of missing unaccented
     * Vietnamese typos (which are inherently ambiguous with identifiers and foreign words).
     */
    public static boolean looksLikeVietnameseToken(String token) {
        if (token == null || token.isBlank()) {
            return false;
        }
        String nfc = normalize(token);
        return nfc.codePoints().anyMatch(cp -> VIETNAMESE_SPECIFIC_LETTERS.indexOf(cp) >= 0);
    }

    private static String normalize(String word) {
        String normalized = Normalizer.normalize(word.trim(), Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
        for (Map.Entry<String, String> variant : TONE_PLACEMENT_VARIANTS.entrySet()) {
            normalized = normalized.replace(variant.getKey(), variant.getValue());
        }
        return normalized;
    }
}
