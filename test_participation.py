import unittest

import pandas as pd

import analyzer


class ParticipationTests(unittest.TestCase):
    def frame(self, courses, scores):
        return pd.DataFrame({
            "수강한 교육을 선택해 주세요": courses,
            "교육 내용의 난이도와 구성이 적절했다": scores,
            "배운 내용을 실무에 적용이 가능하다고 생각한다": scores,
        })

    def test_attendance_is_separate_for_same_date_steps(self):
        a = "5/30(토) 바이브코딩을 활용한 업무자동화 step.1"
        b = "5/30(토) 바이브코딩을 활용한 업무자동화 step.2"
        d = analyzer.analyze(self.frame([a, b], [4, 5]), courses=[a, b])
        p = d["participation"]
        self.assertEqual(p["attendees"], 30)
        self.assertEqual(p["responses"], 2)
        self.assertEqual(p["rate"], 6.7)
        self.assertEqual({r["attendees"] for r in p["rows"]}, {16, 14})

    def test_excess_responses_are_flagged_not_capped_or_removed(self):
        course = "1/7(수) AI 헬피챗을 활용한 보고서 작성법"
        d = analyzer.analyze(self.frame([course] * 29, [5] * 29), courses=[course])
        p = d["participation"]
        self.assertEqual(p["responses"], 29)
        self.assertEqual(p["attendees"], 24)
        self.assertIsNone(p["rate"])
        self.assertEqual(p["rows"][0]["status"], "excess")
        self.assertEqual(d["kpi"]["respondents"], 29)

    def test_missing_attendance_is_not_zero_and_surveys_stay_separate(self):
        course = "5/30(토) 바이브코딩을 활용한 업무자동화 step.1"
        d = analyzer.analyze(self.frame([course], [4]), courses=[course], survey="support")
        self.assertIsNone(d["participation"]["attendees"])
        self.assertIsNone(d["participation"]["rate"])

    def test_sessions_without_linked_survey_data_are_not_claimed_as_zero(self):
        course = "5/30(토) 바이브코딩을 활용한 업무자동화 step.1"
        d = analyzer.analyze(self.frame([course], [4]))
        rows = d["participation"]["rows"]
        empty = next(r for r in rows if r["date"] == "2026-06-17")
        self.assertIsNone(empty["responses"])
        self.assertEqual(empty["attendees"], 12)
        self.assertIsNone(empty["rate"])
        self.assertEqual(empty["status"], "unlinked")
        self.assertIsNone(d["participation"]["rate"])

    def test_distribution_uses_selected_valid_answers(self):
        courses = ["A"] * 6 + ["B"]
        scores = [1, 2, 3, 4, 5, None, 5]
        d = analyzer.analyze(self.frame(courses, scores), courses=["A"])
        dist = d["items"][0]["distribution"]
        self.assertEqual(dist, {"low": 2, "neutral": 1, "high": 2, "total": 5})

    def test_trends_group_same_course_without_mixing_steps(self):
        a = "5/30(토) 바이브코딩을 활용한 업무자동화 step.1"
        b = "8/1(토)\u00a0바이브코딩을 활용한 업무자동화 step.1"
        c = "8/1(토) 바이브코딩을 활용한 업무자동화 step.2"
        d = analyzer.analyze(self.frame([a, b, c], [3, 5, 4]), courses=[b])
        series = d["course_trends"]
        self.assertEqual(len(series), 1)
        self.assertEqual([r["date"] for r in series[0]["points"]], ["2026-05-30", "2026-08-01"])
        self.assertEqual([r["score"] for r in series[0]["points"]], [3, 5])


if __name__ == "__main__":
    unittest.main()
