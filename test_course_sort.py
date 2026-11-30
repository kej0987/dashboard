import unittest

import pandas as pd

from analyzer import get_courses


class CourseSortTests(unittest.TestCase):
    def test_latest_course_dates_first(self):
        courses = [
            "1/7(수) AI 보고서",
            "11/18(수) 업무자동화 step.2",
            "11/25(수) 업무자동화 step.3",
            "3/5(목) 심화",
            "3/28 (토) 데이터분석",
            "11/18(수) 업무자동화 step.1",
            "날짜 없는 과정",
            "11/25(수) 업무자동화 step.3",
            None,
            " ",
        ]
        frame = pd.DataFrame({"수강한 교육을 선택해 주세요": courses})
        self.assertEqual(get_courses(frame), [
            "11/25(수) 업무자동화 step.3",
            "11/18(수) 업무자동화 step.1",
            "11/18(수) 업무자동화 step.2",
            "3/28 (토) 데이터분석",
            "3/5(목) 심화",
            "1/7(수) AI 보고서",
            "날짜 없는 과정",
        ])

    def test_missing_course_column(self):
        self.assertEqual(get_courses(pd.DataFrame()), [])


if __name__ == "__main__":
    unittest.main()
