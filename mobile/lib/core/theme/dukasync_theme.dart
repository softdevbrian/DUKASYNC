import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

@immutable
class DukaSyncTokens extends ThemeExtension<DukaSyncTokens> {
  const DukaSyncTokens({
    required this.canvas,
    required this.surface,
    required this.surfaceElevated,
    required this.surfaceSubtle,
    required this.surfaceReceipt,
    required this.surfaceChassis,
    required this.borderStrong,
    required this.borderSubtle,
    required this.textPrimary,
    required this.textSecondary,
    required this.textMuted,
    required this.brandPrimary,
    required this.brandPrimaryHover,
    required this.onBrand,
    required this.brandSoft,
    required this.brandSecondary,
    required this.brandSecondarySoft,
    required this.etimsSignedFg,
    required this.etimsSignedBg,
    required this.offlineQueuedFg,
    required this.offlineQueuedBg,
    required this.statusVoidFg,
    required this.statusVoidBg,
    required this.shadowHard,
  });

  final Color canvas;
  final Color surface;
  final Color surfaceElevated;
  final Color surfaceSubtle;
  final Color surfaceReceipt;
  final Color surfaceChassis;
  final Color borderStrong;
  final Color borderSubtle;
  final Color textPrimary;
  final Color textSecondary;
  final Color textMuted;
  final Color brandPrimary;
  final Color brandPrimaryHover;
  final Color onBrand;
  final Color brandSoft;
  final Color brandSecondary;
  final Color brandSecondarySoft;
  final Color etimsSignedFg;
  final Color etimsSignedBg;
  final Color offlineQueuedFg;
  final Color offlineQueuedBg;
  final Color statusVoidFg;
  final Color statusVoidBg;
  final Color shadowHard;

  /// Light Mode: Daylight Counter (Industrial Putty)
  static const light = DukaSyncTokens(
    canvas: Color(0xFFEBEAE4),
    surface: Color(0xFFFFFFFF),
    surfaceElevated: Color(0xFFF7F6F2),
    surfaceSubtle: Color(0xFFDFDDD4),
    surfaceReceipt: Color(0xFFFAF8F2),
    surfaceChassis: Color(0xFF121214),
    borderStrong: Color(0xFF18181B),
    borderSubtle: Color(0xFFC8C5B8),
    textPrimary: Color(0xFF09090B),
    textSecondary: Color(0xFF3F3F46),
    textMuted: Color(0xFF63636B),
    brandPrimary: Color(0xFFF59E0B),
    brandPrimaryHover: Color(0xFFD97706),
    onBrand: Color(0xFF09090B),
    brandSoft: Color(0xFFFEF3C7),
    brandSecondary: Color(0xFF2563EB),
    brandSecondarySoft: Color(0xFFDBEAFE),
    etimsSignedFg: Color(0xFF16A34A),
    etimsSignedBg: Color(0xFFDCFCE7),
    offlineQueuedFg: Color(0xFFEA580C),
    offlineQueuedBg: Color(0xFFFFEDD5),
    statusVoidFg: Color(0xFFDC2626),
    statusVoidBg: Color(0xFFFEE2E2),
    shadowHard: Color(0xFF18181B),
  );

  /// Dark Mode: Night Shift Deck (Anodized Carbon)
  static const dark = DukaSyncTokens(
    canvas: Color(0xFF101012),
    surface: Color(0xFF18181B),
    surfaceElevated: Color(0xFF222226),
    surfaceSubtle: Color(0xFF141417),
    surfaceReceipt: Color(0xFF1E1E22),
    surfaceChassis: Color(0xFF09090B),
    borderStrong: Color(0xFF52525B),
    borderSubtle: Color(0xFF2E2E34),
    textPrimary: Color(0xFFF4F4F0),
    textSecondary: Color(0xFFB4B4AE),
    textMuted: Color(0xFF8A8A84),
    brandPrimary: Color(0xFFFBBF24),
    brandPrimaryHover: Color(0xFFF59E0B),
    onBrand: Color(0xFF09090B),
    brandSoft: Color(0xFF3B2806),
    brandSecondary: Color(0xFF60A5FA),
    brandSecondarySoft: Color(0xFF172554),
    etimsSignedFg: Color(0xFF4ADE80),
    etimsSignedBg: Color(0xFF052E16),
    offlineQueuedFg: Color(0xFFFB923C),
    offlineQueuedBg: Color(0xFF431407),
    statusVoidFg: Color(0xFFF87171),
    statusVoidBg: Color(0xFF450A0A),
    shadowHard: Color(0xFF000000),
  );

  @override
  DukaSyncTokens copyWith({
    Color? canvas,
    Color? surface,
    Color? surfaceElevated,
    Color? surfaceSubtle,
    Color? surfaceReceipt,
    Color? surfaceChassis,
    Color? borderStrong,
    Color? borderSubtle,
    Color? textPrimary,
    Color? textSecondary,
    Color? textMuted,
    Color? brandPrimary,
    Color? brandPrimaryHover,
    Color? onBrand,
    Color? brandSoft,
    Color? brandSecondary,
    Color? brandSecondarySoft,
    Color? etimsSignedFg,
    Color? etimsSignedBg,
    Color? offlineQueuedFg,
    Color? offlineQueuedBg,
    Color? statusVoidFg,
    Color? statusVoidBg,
    Color? shadowHard,
  }) {
    return DukaSyncTokens(
      canvas: canvas ?? this.canvas,
      surface: surface ?? this.surface,
      surfaceElevated: surfaceElevated ?? this.surfaceElevated,
      surfaceSubtle: surfaceSubtle ?? this.surfaceSubtle,
      surfaceReceipt: surfaceReceipt ?? this.surfaceReceipt,
      surfaceChassis: surfaceChassis ?? this.surfaceChassis,
      borderStrong: borderStrong ?? this.borderStrong,
      borderSubtle: borderSubtle ?? this.borderSubtle,
      textPrimary: textPrimary ?? this.textPrimary,
      textSecondary: textSecondary ?? this.textSecondary,
      textMuted: textMuted ?? this.textMuted,
      brandPrimary: brandPrimary ?? this.brandPrimary,
      brandPrimaryHover: brandPrimaryHover ?? this.brandPrimaryHover,
      onBrand: onBrand ?? this.onBrand,
      brandSoft: brandSoft ?? this.brandSoft,
      brandSecondary: brandSecondary ?? this.brandSecondary,
      brandSecondarySoft: brandSecondarySoft ?? this.brandSecondarySoft,
      etimsSignedFg: etimsSignedFg ?? this.etimsSignedFg,
      etimsSignedBg: etimsSignedBg ?? this.etimsSignedBg,
      offlineQueuedFg: offlineQueuedFg ?? this.offlineQueuedFg,
      offlineQueuedBg: offlineQueuedBg ?? this.offlineQueuedBg,
      statusVoidFg: statusVoidFg ?? this.statusVoidFg,
      statusVoidBg: statusVoidBg ?? this.statusVoidBg,
      shadowHard: shadowHard ?? this.shadowHard,
    );
  }

  @override
  DukaSyncTokens lerp(ThemeExtension<DukaSyncTokens>? other, double t) {
    if (other is! DukaSyncTokens) return this;
    return DukaSyncTokens(
      canvas: Color.lerp(canvas, other.canvas, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      surfaceElevated: Color.lerp(surfaceElevated, other.surfaceElevated, t)!,
      surfaceSubtle: Color.lerp(surfaceSubtle, other.surfaceSubtle, t)!,
      surfaceReceipt: Color.lerp(surfaceReceipt, other.surfaceReceipt, t)!,
      surfaceChassis: Color.lerp(surfaceChassis, other.surfaceChassis, t)!,
      borderStrong: Color.lerp(borderStrong, other.borderStrong, t)!,
      borderSubtle: Color.lerp(borderSubtle, other.borderSubtle, t)!,
      textPrimary: Color.lerp(textPrimary, other.textPrimary, t)!,
      textSecondary: Color.lerp(textSecondary, other.textSecondary, t)!,
      textMuted: Color.lerp(textMuted, other.textMuted, t)!,
      brandPrimary: Color.lerp(brandPrimary, other.brandPrimary, t)!,
      brandPrimaryHover: Color.lerp(brandPrimaryHover, other.brandPrimaryHover, t)!,
      onBrand: Color.lerp(onBrand, other.onBrand, t)!,
      brandSoft: Color.lerp(brandSoft, other.brandSoft, t)!,
      brandSecondary: Color.lerp(brandSecondary, other.brandSecondary, t)!,
      brandSecondarySoft: Color.lerp(brandSecondarySoft, other.brandSecondarySoft, t)!,
      etimsSignedFg: Color.lerp(etimsSignedFg, other.etimsSignedFg, t)!,
      etimsSignedBg: Color.lerp(etimsSignedBg, other.etimsSignedBg, t)!,
      offlineQueuedFg: Color.lerp(offlineQueuedFg, other.offlineQueuedFg, t)!,
      offlineQueuedBg: Color.lerp(offlineQueuedBg, other.offlineQueuedBg, t)!,
      statusVoidFg: Color.lerp(statusVoidFg, other.statusVoidFg, t)!,
      statusVoidBg: Color.lerp(statusVoidBg, other.statusVoidBg, t)!,
      shadowHard: Color.lerp(shadowHard, other.shadowHard, t)!,
    );
  }
}

class DukaSyncTheme {
  static const double mechanicalRadius = 4.0;

  static TextStyle monoTabular({
    double fontSize = 12,
    FontWeight fontWeight = FontWeight.w600,
    Color? color,
  }) {
    return GoogleFonts.ibmPlexMono(
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color,
      fontFeatures: const [FontFeature.tabularFigures()],
    );
  }

  static TextStyle displayLabel({
    double fontSize = 12,
    Color? color,
    double letterSpacing = 0.8,
  }) {
    return GoogleFonts.spaceGrotesk(
      fontSize: fontSize,
      fontWeight: FontWeight.w700,
      letterSpacing: letterSpacing,
      color: color,
    );
  }

  static BoxDecoration keycapDecoration(
    DukaSyncTokens tokens, {
    Color? fillColor,
    Color? borderColor,
  }) {
    return BoxDecoration(
      color: fillColor ?? tokens.surface,
      borderRadius: BorderRadius.circular(mechanicalRadius),
      border: Border.all(
        color: borderColor ?? tokens.borderStrong,
        width: 1.5,
      ),
      boxShadow: [
        BoxShadow(
          color: tokens.shadowHard,
          offset: const Offset(2, 2),
          blurRadius: 0,
        ),
      ],
    );
  }

  static ThemeData buildTheme(Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    final tokens = isDark ? DukaSyncTokens.dark : DukaSyncTokens.light;

    final colorScheme = ColorScheme(
      brightness: brightness,
      primary: tokens.brandPrimary,
      onPrimary: tokens.onBrand,
      secondary: tokens.brandSecondary,
      onSecondary: Colors.white,
      error: tokens.statusVoidFg,
      onError: Colors.white,
      surface: tokens.surface,
      onSurface: tokens.textPrimary,
    );

    final baseTextTheme = GoogleFonts.ibmPlexSansTextTheme(
      isDark ? ThemeData.dark().textTheme : ThemeData.light().textTheme,
    ).apply(
      bodyColor: tokens.textPrimary,
      displayColor: tokens.textPrimary,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: tokens.canvas,
      textTheme: baseTextTheme,
      extensions: [tokens],
      cardTheme: CardThemeData(
        color: tokens.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(mechanicalRadius),
          side: BorderSide(color: tokens.borderStrong, width: 1.5),
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: tokens.surfaceChassis,
        foregroundColor: const Color(0xFFF4F4F0),
        elevation: 0,
        titleTextStyle: displayLabel(
          fontSize: 15,
          color: const Color(0xFFF4F4F0),
          letterSpacing: 1.1,
        ),
      ),
    );
  }
}

extension DukaSyncThemeContext on BuildContext {
  DukaSyncTokens get dukaTokens =>
      Theme.of(this).extension<DukaSyncTokens>() ?? DukaSyncTokens.light;
}
