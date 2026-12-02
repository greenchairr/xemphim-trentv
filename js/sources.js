export const API_SOURCES = {
  kkphim: {
    id: "kkphim",
    name: "KKPhim (PhimAPI)",
    description: "Nguồn tốc độ cao, cập nhật phim mới liên tục, hỗ trợ đầy đủ lọc thể loại, quốc gia, năm.",
    baseUrl: "https://phimapi.com",
    imgBase: "https://phimimg.com",
    fallbackIds: ["ophim"],
  },
  ophim: {
    id: "ophim",
    name: "OPhim",
    description: "Nguồn dự phòng ổn định, kho phim bộ và phim lẻ phong phú, tương thích tốt cho TV.",
    baseUrl: "https://ophim1.com",
    imgBase: "https://img.ophim.live",
    fallbackIds: ["kkphim"],
  },
};

export const GENRES = [
  { slug: "hanh-dong", name: "Hành Động" },
  { slug: "tinh-cam", name: "Tình Cảm" },
  { slug: "hai-huoc", name: "Hài Hước" },
  { slug: "co-trang", name: "Cổ Trang" },
  { slug: "tam-ly", name: "Tâm Lý" },
  { slug: "kinh-di", name: "Kinh Dị" },
  { slug: "vien-tuong", name: "Viễn Tưởng" },
  { slug: "phieu-luu", name: "Phiêu Lưu" },
  { slug: "hinh-su", name: "Hình Sự" },
  { slug: "chien-tranh", name: "Chiến Tranh" },
  { slug: "gia-dinh", name: "Gia Đình" },
  { slug: "bi-an", name: "Bí Ẩn" },
];

export const COUNTRIES = [
  { slug: "trung-quoc", name: "Trung Quốc" },
  { slug: "han-quoc", name: "Hàn Quốc" },
  { slug: "au-my", name: "Âu Mỹ" },
  { slug: "nhat-ban", name: "Nhật Bản" },
  { slug: "thai-lan", name: "Thái Lan" },
  { slug: "viet-nam", name: "Việt Nam" },
  { slug: "dai-loan", name: "Đài Loan" },
  { slug: "an-do", name: "Ấn Độ" },
];

export const YEARS = [
  "2026", "2025", "2024", "2023", "2022", "2021", "2020", "2019", "2018",
];

export const QUICK_SEARCH_KEYWORDS = [
  "Hành động",
  "Cổ trang",
  "Hàn Quốc",
  "Hoạt hình",
  "Kinh dị",
  "Viễn tưởng",
];
