import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  Animated,
  Platform,
  LayoutChangeEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Rect, Defs, Pattern, Line } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";
import { imageStore } from "@/store/imageStore";
import { patientStore } from "@/store/patientStore";
import { getApiUrl } from "@/lib/api";

type BoundingBox = {
  yMin: number;
  xMin: number;
  yMax: number;
  xMax: number;
};

type AnalyzeResult = {
  recordId?: string;
  conjunctivaDetected: boolean;
  colorDescription: string;
  hasAnemia: boolean | null;
  confidence: number;
  recommendation: string;
  boundingBox: BoundingBox | null;
  dominantHex: string | null;
};

type Status = "loading" | "success" | "error";

type ImgLayout = { width: number; height: number };

export default function ResultScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [showSegmentation, setShowSegmentation] = useState(false);
  const [imgLayout, setImgLayout] = useState<ImgLayout | null>(null);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.85)).current;
  const barAnim = useRef(new Animated.Value(0)).current;
  const segAnim = useRef(new Animated.Value(0)).current;

  const { base64, uri, mimeType } = imageStore.get();
  const patient = patientStore.get();

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.15, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]),
    );
    pulse.start();
    analyze();
    return () => pulse.stop();
  }, []);

  async function analyze() {
    if (!base64) {
      setErrorMsg("No se encontró imagen. Vuelve atrás y toma una foto.");
      setStatus("error");
      return;
    }
    if (!patient) {
      setErrorMsg("No se encontraron datos del paciente. Vuelve atras y completa el registro.");
      setStatus("error");
      return;
    }
    try {
      const url = getApiUrl("/analyze");

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient: {
            ...patient,
            age: Number(patient.age),
          },
          image: base64,
          mimeType: mimeType ?? "image/jpeg",
        }),
      });

      if (!response.ok) {
        const err = (await response.json()) as { error?: string };
        throw new Error(err.error ?? "Error del servidor");
      }

      const data = (await response.json()) as AnalyzeResult;
      setResult(data);
      setStatus("success");

      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.spring(scaleAnim, { toValue: 1, friction: 6, useNativeDriver: true }),
        Animated.timing(barAnim, {
          toValue: (data.confidence ?? 0) / 100,
          duration: 1000,
          useNativeDriver: false,
        }),
      ]).start();

      if (data.hasAnemia === true) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } else if (data.hasAnemia === false) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Error al analizar la imagen");
      setStatus("error");
    }
  }

  function toggleSegmentation() {
    const next = !showSegmentation;
    setShowSegmentation(next);
    Animated.timing(segAnim, {
      toValue: next ? 1 : 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }

  function onImageLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    setImgLayout({ width, height });
  }

  function getResultConfig() {
    if (!result) return null;
    if (!result.conjunctivaDetected) {
      return {
        icon: "eye-off-outline" as const,
        label: "Conjuntiva No Visible",
        sublabel: "No se pudo detectar la conjuntiva en la imagen",
        bg: colors.warningLight,
        color: colors.warning,
        overlayFill: "rgba(217,119,6,0.30)",
        overlayStroke: colors.warning,
      };
    }
    if (result.hasAnemia === true) {
      return {
        icon: "alert-circle-outline" as const,
        label: "Posible Anemia",
        sublabel: "Se detectaron signos de palidez conjuntival",
        bg: colors.anemiaLight,
        color: colors.anemiaRed,
        overlayFill: "rgba(220,38,38,0.28)",
        overlayStroke: colors.anemiaRed,
      };
    }
    return {
      icon: "checkmark-circle-outline" as const,
      label: "Sin Señales de Anemia",
      sublabel: "La conjuntiva presenta coloración normal",
      bg: colors.healthyLight,
      color: colors.healthy,
      overlayFill: "rgba(5,150,105,0.28)",
      overlayStroke: colors.healthy,
    };
  }

  const s = styles(colors);
  const cfg = getResultConfig();
  const hasBox = result?.boundingBox != null;

  // Compute SVG overlay rect from bounding box (0-1000 normalized)
  function computeRect() {
    if (!imgLayout || !result?.boundingBox) return null;
    const bb = result.boundingBox!;
    return {
      x: (bb.xMin / 1000) * imgLayout.width,
      y: (bb.yMin / 1000) * imgLayout.height,
      w: ((bb.xMax - bb.xMin) / 1000) * imgLayout.width,
      h: ((bb.yMax - bb.yMin) / 1000) * imgLayout.height,
    };
  }

  const rect = computeRect();

  return (
    <View
      style={[
        s.container,
        {
          paddingTop: insets.top + (Platform.OS === "web" ? 67 : 0),
          paddingBottom: insets.bottom + (Platform.OS === "web" ? 34 : 0),
        },
      ]}
    >
      {/* Back button */}
      <TouchableOpacity style={[s.backBtn, { top: insets.top + (Platform.OS === "web" ? 67 : 8) }]} onPress={() => router.back()}>
        <Ionicons name="chevron-back" size={24} color={colors.foreground} />
      </TouchableOpacity>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>

        {/* ── Image with segmentation overlay ── */}
        {uri ? (
          <View style={s.imageSection}>
            <View style={s.imageContainer} onLayout={onImageLayout}>
              <Image source={{ uri }} style={s.image} resizeMode="cover" />

              {/* SVG overlay – only shown when segmentation is active */}
              {showSegmentation && result?.conjunctivaDetected && imgLayout && rect && cfg && (
                <Svg
                  style={StyleSheet.absoluteFill}
                  width={imgLayout.width}
                  height={imgLayout.height}
                >
                  <Defs>
                    <Pattern id="hatch" patternUnits="userSpaceOnUse" width={10} height={10}>
                      <Line x1="0" y1="10" x2="10" y2="0"
                        stroke={cfg.overlayStroke} strokeWidth={1} strokeOpacity={0.35} />
                    </Pattern>
                  </Defs>
                  {/* Hatched fill */}
                  <Rect
                    x={rect.x} y={rect.y}
                    width={rect.w} height={rect.h}
                    fill="url(#hatch)"
                    rx={6}
                  />
                  {/* Semi-transparent solid fill */}
                  <Rect
                    x={rect.x} y={rect.y}
                    width={rect.w} height={rect.h}
                    fill={cfg.overlayFill}
                    stroke={cfg.overlayStroke}
                    strokeWidth={2.5}
                    rx={6}
                  />
                  {/* Corner markers */}
                  {[
                    [rect.x, rect.y], [rect.x + rect.w - 14, rect.y],
                    [rect.x, rect.y + rect.h - 14], [rect.x + rect.w - 14, rect.y + rect.h - 14],
                  ].map(([cx, cy], i) => (
                    <Rect
                      key={i}
                      x={cx} y={cy}
                      width={14} height={14}
                      fill={cfg.overlayStroke}
                      rx={2}
                    />
                  ))}
                </Svg>
              )}

              {/* Label badge when segmentation is on */}
              {showSegmentation && result?.conjunctivaDetected && (
                <View style={[s.segLabel, { backgroundColor: cfg?.color + "EE" }]}>
                  <Ionicons name="scan" size={12} color="#fff" />
                  <Text style={s.segLabelText}>Conjuntiva segmentada</Text>
                </View>
              )}

              {/* Color swatch badge */}
              {showSegmentation && result?.dominantHex && (
                <View style={s.colorBadge}>
                  <View style={[s.colorDot, { backgroundColor: result.dominantHex }]} />
                  <Text style={s.colorBadgeText}>{result.dominantHex}</Text>
                </View>
              )}
            </View>

            {/* Segmentation toggle — only shown after success & conjunctiva detected */}
            {status === "success" && (
              <TouchableOpacity
                style={[
                  s.segToggle,
                  showSegmentation && { backgroundColor: cfg?.color ?? colors.primary, borderColor: cfg?.color ?? colors.primary },
                ]}
                onPress={toggleSegmentation}
                activeOpacity={0.75}
              >
                <Ionicons
                  name={showSegmentation ? "eye" : "eye-outline"}
                  size={16}
                  color={showSegmentation ? "#fff" : colors.primary}
                />
                <Text style={[s.segToggleText, showSegmentation && { color: "#fff" }]}>
                  {showSegmentation ? "Ocultar segmentación" : "Ver zona segmentada"}
                </Text>
                {hasBox && !showSegmentation && (
                  <View style={s.segBadgeDot} />
                )}
              </TouchableOpacity>
            )}
          </View>
        ) : null}

        {/* ── Loading ── */}
        {status === "loading" && (
          <View style={s.loadingContainer}>
            <Animated.View style={[s.pulseOuter, { transform: [{ scale: pulseAnim }] }]}>
              <View style={s.pulseInner}>
                <MaterialCommunityIcons name="brain" size={40} color={colors.primary} />
              </View>
            </Animated.View>
            <Text style={s.loadingTitle}>Analizando imagen...</Text>
            <Text style={s.loadingSubtitle}>
              Detectando y segmentando la conjuntiva, evaluando color y palidez
            </Text>
          </View>
        )}

        {/* ── Error ── */}
        {status === "error" && (
          <View style={s.errorContainer}>
            <Ionicons name="warning-outline" size={48} color={colors.warning} />
            <Text style={s.errorTitle}>No se pudo analizar</Text>
            <Text style={s.errorMsg}>{errorMsg}</Text>
            <TouchableOpacity style={s.retryBtn} onPress={() => router.back()}>
              <Text style={s.retryBtnText}>Tomar otra foto</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Success results ── */}
        {status === "success" && result && cfg && (
          <Animated.View
            style={[s.resultsContainer, { opacity: fadeAnim, transform: [{ scale: scaleAnim }] }]}
          >
            {/* Main result card */}
            <View style={[s.resultCard, { backgroundColor: cfg.bg, borderColor: cfg.color }]}>
              <Ionicons name={cfg.icon} size={44} color={cfg.color} />
              <Text style={[s.resultLabel, { color: cfg.color }]}>{cfg.label}</Text>
              <Text style={[s.resultSublabel, { color: cfg.color + "BB" }]}>{cfg.sublabel}</Text>
            </View>

            {/* Classification detail */}
            <View style={s.detailCard}>
              <Text style={s.detailTitle}>Clasificación de color</Text>
              <View style={s.colorRow}>
                <View
                  style={[
                    s.colorSwatch,
                    {
                      backgroundColor: result.dominantHex ??
                        (result.hasAnemia === true
                          ? "#FCA5A5"
                          : result.hasAnemia === false
                            ? "#6EE7B7"
                            : "#FCD34D"),
                    },
                  ]}
                />
                <View style={{ flex: 1 }}>
                  <Text style={s.colorDescription}>{result.colorDescription}</Text>
                  {result.dominantHex && (
                    <Text style={s.hexLabel}>{result.dominantHex}</Text>
                  )}
                </View>
              </View>
              <View style={[s.classChip, { backgroundColor: cfg.bg, borderColor: cfg.color }]}>
                <Text style={[s.classChipText, { color: cfg.color }]}>
                  {result.hasAnemia === true
                    ? "Palidez conjuntival presente"
                    : result.hasAnemia === false
                      ? "Coloración normal"
                      : "No evaluable"}
                </Text>
              </View>
            </View>

            {/* Confidence */}
            <View style={s.detailCard}>
              <View style={s.confidenceHeader}>
                <Text style={s.detailTitle}>Confianza del análisis</Text>
                <Text style={[s.confidenceValue, { color: colors.primary }]}>
                  {result.confidence}%
                </Text>
              </View>
              <View style={s.barTrack}>
                <Animated.View
                  style={[
                    s.barFill,
                    {
                      backgroundColor:
                        result.confidence >= 70
                          ? colors.healthy
                          : result.confidence >= 40
                            ? colors.warning
                            : colors.anemiaRed,
                      width: barAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: ["0%", "100%"],
                      }),
                    },
                  ]}
                />
              </View>
              <Text style={s.confidenceNote}>
                {result.confidence >= 70
                  ? "Alta confianza — resultado fiable"
                  : result.confidence >= 40
                    ? "Confianza moderada — intenta con mejor iluminación"
                    : "Baja confianza — toma una foto más clara y cercana"}
              </Text>
            </View>

            {/* Segmentation info */}
            {result.conjunctivaDetected && (
              <View style={s.detailCard}>
                <Text style={s.detailTitle}>Segmentación</Text>
                <View style={s.segInfoRow}>
                  <View style={[s.segInfoDot, { backgroundColor: cfg.color }]} />
                  <Text style={s.segInfoText}>
                    {hasBox
                      ? "Región conjuntival detectada y delimitada. Activa la vista de segmentación para visualizarla sobre la imagen."
                      : "La conjuntiva fue identificada pero no se pudo delimitar con precisión en esta imagen."}
                  </Text>
                </View>
                {hasBox && result.boundingBox && (
                  <View style={s.bbRow}>
                    {[
                      ["X inicio", `${Math.round(result.boundingBox.xMin / 10)}%`],
                      ["Y inicio", `${Math.round(result.boundingBox.yMin / 10)}%`],
                      ["Ancho", `${Math.round((result.boundingBox.xMax - result.boundingBox.xMin) / 10)}%`],
                      ["Alto", `${Math.round((result.boundingBox.yMax - result.boundingBox.yMin) / 10)}%`],
                    ].map(([label, val]) => (
                      <View key={label} style={s.bbCell}>
                        <Text style={s.bbCellLabel}>{label}</Text>
                        <Text style={[s.bbCellVal, { color: cfg.color }]}>{val}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* Recommendation */}
            <View style={s.detailCard}>
              <Text style={s.detailTitle}>Recomendación</Text>
              <Text style={s.recommendationText}>{result.recommendation}</Text>
            </View>

            {result.recordId && (
              <View style={s.detailCard}>
                <Text style={s.detailTitle}>Registro guardado</Text>
                <Text style={s.recordText}>{result.recordId}</Text>
              </View>
            )}

            {/* Disclaimer */}
            <View style={s.disclaimerCard}>
              <Ionicons name="shield-checkmark-outline" size={16} color={colors.mutedForeground} />
              <Text style={s.disclaimerText}>
                Este resultado es orientativo y NO constituye un diagnóstico médico. Consulta a tu
                médico para una evaluación completa con análisis de laboratorio (hemograma).
              </Text>
            </View>

            {/* New analysis button */}
            <TouchableOpacity
              style={s.newBtn}
              onPress={() => {
                imageStore.clear();
                patientStore.clear();
                router.back();
              }}
              activeOpacity={0.8}
            >
              <Ionicons name="camera-outline" size={20} color="#fff" />
              <Text style={s.newBtnText}>Analizar Otra Foto</Text>
            </TouchableOpacity>
          </Animated.View>
        )}
      </ScrollView>
    </View>
  );
}

function styles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    backBtn: {
      position: "absolute",
      left: 16,
      zIndex: 10,
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.border,
    },
    scroll: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 32 },

    // Image section
    imageSection: { alignItems: "center", marginBottom: 16, gap: 10 },
    imageContainer: {
      width: "100%",
      height: 220,
      borderRadius: colors.radius * 1.5,
      overflow: "hidden",
      borderWidth: 2,
      borderColor: colors.border,
      position: "relative",
    },
    image: { width: "100%", height: "100%" },
    segLabel: {
      position: "absolute",
      bottom: 10,
      left: 10,
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 20,
    },
    segLabelText: { fontFamily: "Inter_600SemiBold", fontSize: 11, color: "#fff" },
    colorBadge: {
      position: "absolute",
      bottom: 10,
      right: 10,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: "rgba(0,0,0,0.65)",
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 20,
    },
    colorDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.4)" },
    colorBadgeText: { fontFamily: "Inter_500Medium", fontSize: 11, color: "#fff" },

    // Segmentation toggle
    segToggle: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      paddingHorizontal: 16,
      paddingVertical: 9,
      borderRadius: 24,
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: colors.secondary,
      alignSelf: "center",
    },
    segToggleText: {
      fontFamily: "Inter_500Medium",
      fontSize: 13,
      color: colors.primary,
    },
    segBadgeDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.healthy,
      marginLeft: 2,
    },

    // Loading
    loadingContainer: { alignItems: "center", paddingTop: 20, gap: 16 },
    pulseOuter: {
      width: 110, height: 110, borderRadius: 55,
      backgroundColor: colors.secondary,
      alignItems: "center", justifyContent: "center",
    },
    pulseInner: {
      width: 80, height: 80, borderRadius: 40,
      backgroundColor: colors.card,
      alignItems: "center", justifyContent: "center",
      borderWidth: 2, borderColor: colors.primary + "33",
    },
    loadingTitle: { fontFamily: "Inter_600SemiBold", fontSize: 20, color: colors.foreground },
    loadingSubtitle: {
      fontFamily: "Inter_400Regular", fontSize: 13,
      color: colors.mutedForeground, textAlign: "center", lineHeight: 20,
    },

    // Error
    errorContainer: { alignItems: "center", gap: 12, paddingTop: 20 },
    errorTitle: { fontFamily: "Inter_600SemiBold", fontSize: 20, color: colors.foreground },
    errorMsg: {
      fontFamily: "Inter_400Regular", fontSize: 14,
      color: colors.mutedForeground, textAlign: "center", lineHeight: 20,
    },
    retryBtn: {
      backgroundColor: colors.primary,
      borderRadius: colors.radius,
      paddingVertical: 14, paddingHorizontal: 28, marginTop: 8,
    },
    retryBtnText: { fontFamily: "Inter_600SemiBold", fontSize: 15, color: "#fff" },

    // Results
    resultsContainer: { gap: 14 },
    resultCard: {
      borderRadius: colors.radius * 1.5, borderWidth: 2,
      padding: 22, alignItems: "center", gap: 8,
    },
    resultLabel: { fontFamily: "Inter_700Bold", fontSize: 22, textAlign: "center" },
    resultSublabel: {
      fontFamily: "Inter_400Regular", fontSize: 13,
      textAlign: "center", lineHeight: 18,
    },
    detailCard: {
      backgroundColor: colors.card, borderRadius: colors.radius,
      padding: 16, borderWidth: 1, borderColor: colors.border, gap: 10,
    },
    detailTitle: {
      fontFamily: "Inter_600SemiBold", fontSize: 12,
      color: colors.mutedForeground,
      textTransform: "uppercase", letterSpacing: 0.8,
    },
    colorRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    colorSwatch: {
      width: 42, height: 42, borderRadius: 10,
      borderWidth: 1, borderColor: colors.border,
    },
    colorDescription: {
      fontFamily: "Inter_400Regular", fontSize: 15,
      color: colors.foreground, lineHeight: 20,
    },
    hexLabel: {
      fontFamily: "Inter_500Medium", fontSize: 12,
      color: colors.mutedForeground, marginTop: 2,
    },
    classChip: {
      borderRadius: 20, borderWidth: 1.5,
      paddingHorizontal: 14, paddingVertical: 6, alignSelf: "flex-start",
    },
    classChipText: { fontFamily: "Inter_600SemiBold", fontSize: 12 },

    // Confidence
    confidenceHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    confidenceValue: { fontFamily: "Inter_700Bold", fontSize: 24 },
    barTrack: { height: 10, backgroundColor: colors.muted, borderRadius: 5, overflow: "hidden" },
    barFill: { height: "100%", borderRadius: 5 },
    confidenceNote: { fontFamily: "Inter_400Regular", fontSize: 12, color: colors.mutedForeground },

    // Segmentation info
    segInfoRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
    segInfoDot: { width: 10, height: 10, borderRadius: 5, marginTop: 5 },
    segInfoText: {
      fontFamily: "Inter_400Regular", fontSize: 13,
      color: colors.foreground, flex: 1, lineHeight: 20,
    },
    bbRow: {
      flexDirection: "row", flexWrap: "wrap",
      gap: 8, marginTop: 4,
    },
    bbCell: {
      flex: 1, minWidth: "22%",
      backgroundColor: colors.muted,
      borderRadius: 8, padding: 10, alignItems: "center",
    },
    bbCellLabel: {
      fontFamily: "Inter_400Regular", fontSize: 11,
      color: colors.mutedForeground, marginBottom: 2,
    },
    bbCellVal: { fontFamily: "Inter_700Bold", fontSize: 15 },

    // Recommendation
    recommendationText: {
      fontFamily: "Inter_400Regular", fontSize: 15,
      color: colors.foreground, lineHeight: 22,
    },
    recordText: {
      fontFamily: "Inter_500Medium",
      fontSize: 13,
      color: colors.foreground,
    },

    // Disclaimer
    disclaimerCard: {
      flexDirection: "row", gap: 8,
      backgroundColor: colors.muted,
      borderRadius: colors.radius, padding: 14, alignItems: "flex-start",
    },
    disclaimerText: {
      fontFamily: "Inter_400Regular", fontSize: 12,
      color: colors.mutedForeground, flex: 1, lineHeight: 18,
    },

    // New analysis
    newBtn: {
      backgroundColor: colors.primary, borderRadius: colors.radius,
      paddingVertical: 16, flexDirection: "row",
      alignItems: "center", justifyContent: "center", gap: 10, marginTop: 4,
    },
    newBtnText: { fontFamily: "Inter_600SemiBold", fontSize: 16, color: "#fff" },
  });
}
