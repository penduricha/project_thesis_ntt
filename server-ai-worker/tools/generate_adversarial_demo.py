#!/usr/bin/env python3
"""Deterministic synthetic stress set, NOT expert-validated ground truth.

Creates 2,000 parameterized discrete-math questions in two families. Each has
one injected issue at most to match the demo's single-label evaluation schema.
Never writes to a database; the demo must explicitly import the JSON.
"""
import json
import math
import random
from collections import Counter
from pathlib import Path

SEED = 20261204
COUNT = 2000
LABELS = {'none': 100, 'logic': 800, 'distractor': 600, 'grammar': 250, 'spelling': 250}
OUT = Path(__file__).resolve().parents[1] / 'src/main/resources/demo/questions-adversarial-2000.json'


def build():
    rng = random.Random(SEED)
    primes = [11, 13, 17, 19, 23, 29, 31]
    crt_pool = [(m, n, r, s) for m in primes for n in primes if m < n
                for r in range(m) for s in range(n)]
    rng.shuffle(crt_pool)
    comb_pool = [(n, d, k) for n in range(18, 76) for d in range(5, min(n - 3, 21))
                 for k in (2, 3, 4) if n - d >= 4 and d >= k]
    rng.shuffle(comb_pool)
    bases = []
    for m, n, r, s in crt_pool[:1000]:
        result = next(x for x in range(m * n) if x % m == r and x % n == s)
        candidates = [result + m, result + n, (result + m * n // 2) % (m * n)]
        alternatives = list(dict.fromkeys(x for x in candidates if x != result))
        for offset in range(1, m * n):
            if len(alternatives) >= 3:
                break
            x = (result + offset) % (m * n)
            if x != result and x not in alternatives:
                alternatives.append(x)
        bases.append(('CRT', {'m': m, 'n': n, 'r': r, 's': s}, result, alternatives[:3]))
    for n, d, k in comb_pool:
        answer = math.comb(d, k) * math.comb(n - d, 4 - k)
        possibilities = [math.comb(n, 4), math.comb(d, k), math.comb(n - d, 4-k),
                         math.comb(d, k) * math.comb(n - d, k),
                         math.comb(d, k) * math.comb(n - d, 4 - k + 1)]
        alternatives = list(dict.fromkeys(v for v in possibilities if v != answer and v > 0))
        if len(alternatives) < 3:
            continue
        bases.append(('COMB', {'n': n, 'd': d, 'k': k}, answer, alternatives[:3]))
        if len(bases) == COUNT:
            break
    assert len(bases) == COUNT
    rng.shuffle(bases)
    labels = [label for label, count in LABELS.items() for _ in range(count)]
    rng.shuffle(labels)
    questions = []
    for index, ((family, p, answer, distractors), label) in enumerate(zip(bases, labels), 1):
        if family == 'CRT':
            stem = (f"Find the smallest non-negative integer x satisfying both congruences: "
                    f"x ≡ {p['r']} (mod {p['m']}) and x ≡ {p['s']} (mod {p['n']}).")
            topic = 'Chinese remainder theorem'
        else:
            stem = (f"A lot contains {p['n']} items, of which {p['d']} are defective. "
                    f"How many unordered selections of 4 items contain exactly {p['k']} defective items?")
            topic = 'Combinatorics and sampling without replacement'
        if label == 'grammar':
            stem += ' The auditors is reviewing the calculation.'
        elif label == 'spelling':
            stem += ' Show the calcuation used to verify your answer.'
        # Preserve a unique numerical solution. Duplicate only two wrong answers.
        options = [str(answer)] + [str(x) for x in distractors]
        if label == 'distractor':
            options[3] = options[1] if index % 2 else f"{int(options[1]) * 2}/2"
        rng.shuffle(options)
        true_idx = options.index(str(answer))
        marked_idx = rng.choice([i for i in range(4) if i != true_idx]) if label == 'logic' else true_idx
        questions.append({
            'id': f'ADV{index:04d}', 'subject_code': 'ADVMATH', 'subject_name': 'Toán rời rạc nâng cao (demo)',
            'topic_name': topic, 'stem': stem, 'option_a': options[0], 'option_b': options[1],
            'option_c': options[2], 'option_d': options[3], 'correct_idx': marked_idx,
            'true_correct_idx': true_idx, 'correct_label': 'ABCD'[marked_idx], 'difficulty': 5,
            'explanation': None, 'stem_en': None, 'gold_issue_type': label,
            # Test-only evidence, never mapped to the model input by the seeder.
            'synthetic_evidence': {'family': family, 'parameters': p, 'answer': answer},
        })
    assert Counter(q['gold_issue_type'] for q in questions) == LABELS
    return {'meta': {'version': 1, 'generator': 'tools/generate_adversarial_demo.py', 'seed': SEED,
                     'count': COUNT, 'label_quota': LABELS, 'expert_reviewed': False,
                     'note': 'Synthetic parameterized stress cases; not a representative or expert-validated benchmark.'},
            'questions': questions}


if __name__ == '__main__':
    OUT.write_text(json.dumps(build(), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Wrote {COUNT} cases to {OUT}')
