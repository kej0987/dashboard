import unittest

import pandas as pd

import analyzer


class OverviewTests(unittest.TestCase):
    def full(self, responses=None):
        return {
            "items": [
                {"name": "강사 전문성", "score": 4.8, "count": 20},
                {"name": "실무 적용", "score": 4.64, "count": 19},
                {"name": "교육 환경", "score": 0, "count": 0},
            ],
            "subjective_responses": responses or [],
        }

    def test_short_summary_uses_valid_scores_without_claiming_failure(self):
        result = analyzer.overview_insights(self.full())
        self.assertEqual([r["label"] for r in result["highlights"]],
                         ["잘한 점", "개선할 부분", "다음 실행"])
        self.assertIn("강사 전문성", result["highlights"][0]["title"])
        self.assertIn("4.80", result["highlights"][0]["title"])
        self.assertIn("실무 적용", result["highlights"][1]["title"])
        self.assertIn("4.64", result["highlights"][1]["title"])
        self.assertIn("상대적", result["highlights"][1]["description"])
        self.assertNotIn("시급", result["summary"])

    def test_evidence_counts_responses_not_word_occurrences(self):
        original = "시간이 짧고 실습 시간이 더 있으면 좋겠습니다."
        result = analyzer.overview_insights(self.full([
            original, "실습 시간이 충분해서 좋았습니다.",
            "실습이 좋았습니다.", "없음", "없습니다.", " ",
        ]))
        self.assertEqual(result["response_count"], 3)
        themes = {r["topic"]: r for r in result["evidence"]}
        self.assertEqual(themes["시간·진도"]["count"], 2)
        self.assertEqual(themes["실습·업무 활용"]["count"], 3)
        self.assertIn(original, themes["시간·진도"]["examples"])
        self.assertEqual(result["engine"], "rule")

    def test_filter_is_applied_to_both_scores_and_evidence(self):
        frame = pd.DataFrame({
            "수강한 교육을 선택해 주세요": ["과정 A", "과정 B"],
            "교육 내용의 난이도와 구성이 적절했다": [5, 3],
            "강사의 전문성이 충분했다": [5, 4],
            "배운 내용을 실무에 적용이 가능하다고 생각한다": [4, 2],
            "도움이 된 점과 개선할 점": ["실습 시간이 짧았습니다.", "교재를 주세요."],
        })
        result = analyzer.overview_insights(analyzer.analyze(frame, courses=["과정 A"]))
        self.assertEqual(result["response_count"], 1)
        self.assertNotIn("자료·복습", [r["topic"] for r in result["evidence"]])
        self.assertIn("4.00", result["highlights"][1]["title"])

    def test_tied_scores_do_not_invent_a_lowest_item(self):
        full = self.full()
        full["items"] = [{"name": "실무 적용", "score": 5, "count": 2},
                         {"name": "강사 전문성", "score": 5, "count": 2}]
        result = analyzer.overview_insights(full)
        self.assertIn("차이 없음", result["highlights"][1]["title"])

    def test_no_scores_or_comments_is_explicit(self):
        result = analyzer.overview_insights({"items": [], "subjective_responses": []})
        self.assertEqual(result["response_count"], 0)
        self.assertEqual(result["evidence"], [])
        self.assertIn("없음", result["highlights"][0]["title"])


if __name__ == "__main__":
    unittest.main()
