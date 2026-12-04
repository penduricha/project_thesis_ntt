#!/usr/bin/env python3
"""Validate synthetic corpus mechanically; does not establish expert gold quality."""
import json
import math
import unittest
from collections import Counter
from fractions import Fraction
from pathlib import Path
from generate_adversarial_demo import build, LABELS

FILE = Path(__file__).resolve().parents[1] / 'src/main/resources/demo/questions-adversarial-2000.json'

class AdversarialCorpusTest(unittest.TestCase):
    def test_reproducible_counts_and_labels(self):
        data = json.loads(FILE.read_text(encoding='utf-8'))
        self.assertEqual(data, build())
        rows = data['questions']
        self.assertEqual(len(rows), 2000)
        self.assertEqual(Counter(q['gold_issue_type'] for q in rows), LABELS)
        self.assertEqual(len({q['id'] for q in rows}), 2000)
        self.assertEqual(len({q['stem'] for q in rows}), 2000)
        self.assertEqual(Counter(q['synthetic_evidence']['family'] for q in rows), {'CRT': 1000, 'COMB': 1000})
        for q in rows:
            self.assertRegex(q['id'], r'^ADV\d{4}$')
            self.assertEqual(q['difficulty'], 5)
            self.assertIsNone(q['explanation'], 'no answer or gold leakage through model explanation')
            self.assertIsNone(q['stem_en'])
            self.assertEqual(q['correct_label'], 'ABCD'[q['correct_idx']])
            p = q['synthetic_evidence']['parameters']
            answer = q['synthetic_evidence']['answer']
            if q['synthetic_evidence']['family'] == 'CRT':
                self.assertLess(answer, p['m'] * p['n'])
                self.assertEqual(answer % p['m'], p['r'])
                self.assertEqual(answer % p['n'], p['s'])
                self.assertEqual(math.gcd(p['m'], p['n']), 1)
            else:
                self.assertEqual(answer, math.comb(p['d'], p['k']) * math.comb(p['n']-p['d'], 4-p['k']))
            opts = [Fraction(q[f'option_{ch}']) for ch in 'abcd']
            self.assertEqual(opts.count(answer), 1, q['id'])
            self.assertEqual(opts[q['true_correct_idx']], answer)
            label = q['gold_issue_type']
            self.assertEqual(q['correct_idx'] != q['true_correct_idx'], label == 'logic', q['id'])
            self.assertEqual(len(set(opts)) < 4, label == 'distractor', q['id'])
            self.assertEqual('auditors is' in q['stem'], label == 'grammar')
            self.assertEqual('calcuation' in q['stem'], label == 'spelling')

if __name__ == '__main__':
    unittest.main()
