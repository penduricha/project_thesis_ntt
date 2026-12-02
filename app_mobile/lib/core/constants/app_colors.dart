import 'package:flutter/material.dart';

/// Bảng màu của toàn app, đồng bộ hóa tuyệt đối với thiết kế QBank Console (UI_Accept_v11.html).
///
/// Quy ước:
///  - Màu chỉ được khai báo MỘT lần ở đây. Nơi khác dùng `AppColors.tenMau`, KHÔNG viết `Color(0xFF...)`.
///  - Tên theo VAI TRÒ (dùng để làm gì).
class AppColors {
  AppColors._(); // chỉ là hằng số, không tạo đối tượng

  // ---- Thương hiệu (brand) từ UI_Accept_v11.html ----
  static const Color primaryBlue = Color(0xFF004B87); // --primary
  static const Color primaryBlueHover = Color(0xFF003A69); // --primary-hover
  static const Color primaryBlueSoft = Color(0xFFE8F1FA); // --primary-soft
  static const Color accentBlue = Color(0xFF1D61E7); // checkbox, liên kết nhấn
  static const Color highlightBlue = Color(0xFFF0F6FF); // nền mục được chọn

  // ---- Nguy hiểm / lỗi (danger) từ UI_Accept_v11.html ----
  static const Color primaryRed = Color(0xFFA51818); // --danger-strong
  static const Color primaryRedHover = Color(0xFF8A1414); // --danger-hover
  static const Color dangerSoft = Color(0xFFFDEEEE); // --danger-soft
  static const Color dangerBorder = Color(0xFFF3C3C3); // --danger-border
  static const Color badgeRed = Color(0xFFFF3B30); // chấm / huy hiệu thông báo

  // ---- Thành công (success) từ UI_Accept_v11.html ----
  static const Color successStrong = Color(0xFF166534); // --success-strong
  static const Color successSoft = Color(0xFFE8F6EE); // --success-soft
  static const Color successBorder = Color(0xFFBFE5CC); // --success-border

  // ---- Nền (background / surface) từ UI_Accept_v11.html ----
  static const Color backgroundLight = Color(0xFFF8FAFF); // --bg
  static const Color surface = Color(0xFFFFFFFF); // --surface
  static const Color surfaceHover = Color(0xFFF1F5FA); // --surface-hover
  static const Color fieldFill = Color(0xFFFFFFFF); // nền ô nhập
  static const Color fieldFillDisabled = Color(0xFFF1F5FA); // nền ô nhập khi bị khóa
  static const Color searchFill = Color(0xFFF1F5FA); // nền ô tìm kiếm
  static const Color chatBarFill = Color(0xFFFFFFFF); // thanh nhập tin nhắn
  static const Color chatFieldFill = Color(0xFFF1F5FA); // ô nhập tin nhắn
  static const Color modalFill = Color(0xFFFFFFFF); // nền modal
  static const Color overlayScrim = Color(0x8C1B2A41); // lớp mờ phía sau modal

  // ---- Viền / đường kẻ (border / divider) từ UI_Accept_v11.html ----
  static const Color divider = Color(0xFFE3EBF5); // --border
  static const Color border = Color(0xFFE3EBF5); // --border
  static const Color borderIos = Color(0xFF8596AD); // --border-strong
  static const Color borderStrong = Color(0xFF8596AD); // --border-strong
  static const Color borderCancel = Color(0xFFCFCFCF); // viền nút Cancel của dialog

  // ---- Chat Colors ----
  static const Color chatBgLight = Color(0xFFF0F2F5);
  static const Color chatBgDark = Color(0xFF0E1621);
  static const Color chatReadCheck = Color(0xFF34B7F1);
  static const Color actionMute = Color(0xFFFF9800);
  static const Color actionMore = Color(0xFF78909C);

  // ---- Chữ (text) từ UI_Accept_v11.html ----
  static const Color textDark = Color(0xFF1B2A41); // --text
  static const Color textTitle = Color(0xFF1B2A41); // tiêu đề dialog
  static const Color textHeading = Color(0xFF1B2A41); // tiêu đề
  static const Color textMuted = Color(0xFF5B6B82); // --text-muted
  static const Color textSecondary = Color(0xFF5B6B82); // nội dung phụ
  static const Color textInactive = Color(0xFF8596AD); // tab chưa chọn, chữ phụ
}
