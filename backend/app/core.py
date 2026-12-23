from pydantic_settings import BaseSettings
from sqlalchemy import create_engine


class Settings(BaseSettings):
    database_url: str


engine = create_engine(Settings().database_url, pool_pre_ping=True)


def connection():
    with engine.connect() as conn:
        yield conn


MESSAGES = {
    "invalid_input": ("Invalid input", "مدخلات غير صالحة"),
    "not_found": ("Not found", "غير موجود"),
    "method_not_allowed": ("Method not allowed", "طريقة الطلب غير مسموح بها"),
    "unknown_parameter": ("Unknown climate variable", "متغير مناخي غير معروف"),
    "unknown_region": ("Unknown region", "منطقة غير معروفة"),
    "years_out_of_coverage": (
        "The years are outside the available data",
        "السنوات خارج نطاق البيانات المتاحة",
    ),
    "baseline_out_of_coverage": (
        "The baseline years are outside the available data",
        "سنوات فترة الأساس خارج نطاق البيانات المتاحة",
    ),
    "invalid_shape": ("The shape is not a valid point or polygon", "الشكل ليس نقطة أو مضلعاً صالحاً"),
    "outside_egypt": ("The selection is outside Egypt", "التحديد خارج مصر"),
    "too_large": ("The request is too large", "حجم الطلب كبير جداً"),
    "server_error": ("Something went wrong", "حدث خطأ ما"),
    "q_hottest_month": ("Which is the hottest month in Egypt?", "ما أشد شهور السنة حرارة في مصر؟"),
    "q_coldest_region": (
        "Which governorate has the lowest mean temperature?",
        "أي محافظة لها أقل متوسط درجة حرارة؟",
    ),
    "q_hottest_year": ("Which year is the warmest in Egypt?", "ما أدفأ عام في مصر؟"),
    "q_wettest_region": (
        "Which governorate has the most precipitation?",
        "أي محافظة تشهد أكبر هطول؟",
    ),
    "q_wettest_month": ("Which month has the most precipitation in Egypt?", "ما أكثر الشهور هطولاً في مصر؟"),
}


def message(code: str, language: str) -> str:
    return MESSAGES[code][language == "ar"]


def language(accept_language: str | None) -> str:
    return "ar" if (accept_language or "").strip().lower().startswith("ar") else "en"


class AppError(Exception):
    def __init__(self, code: str, status: int = 422):
        super().__init__(code)
        self.code = code
        self.status = status
