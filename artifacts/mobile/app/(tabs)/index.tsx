import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  Platform,
  ActivityIndicator,
  TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Ionicons, MaterialCommunityIcons, Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";
import { imageStore } from "@/store/imageStore";
import { patientStore, type PatientData } from "@/store/patientStore";
import { getApiUrl } from "@/lib/api";

type Posta = {
  id_posta: number;
  nombre_posta: string;
};

type Medico = {
  id_medico: number;
  nombre: string;
  especialidad?: string;
};

const STEPS = [
  {
    icon: "hand-pointing-down" as const,
    iconSet: "MaterialCommunityIcons",
    title: "Jala el párpado",
    desc: "Con un dedo limpio, baja suavemente el párpado inferior.",
  },
  {
    icon: "eye-outline" as const,
    iconSet: "Ionicons",
    title: "Apunta la cámara",
    desc: "Enfoca la parte interna (rosa/roja) del párpado inferior.",
  },
  {
    icon: "sunny-outline" as const,
    iconSet: "Ionicons",
    title: "Buena iluminación",
    desc: "Busca luz natural o una habitación bien iluminada.",
  },
];

export default function HomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [patient, setPatient] = useState<PatientData>({
    dni: "",
    fullName: "",
    age: "",
    sex: "",
    postaId: "",
    medicoId: "",
  });
  const [postas, setPostas] = useState<Posta[]>([]);
  const [medicos, setMedicos] = useState<Medico[]>([]);
  const [catalogError, setCatalogError] = useState("");

  useEffect(() => {
    loadCatalogs();
  }, []);

  async function loadCatalogs() {
    try {
      const response = await fetch(getApiUrl("/catalogs"));
      if (!response.ok) throw new Error("No se pudieron cargar postas y medicos");

      const data = (await response.json()) as { postas?: Posta[]; medicos?: Medico[] };
      const nextPostas = data.postas ?? [];
      const nextMedicos = data.medicos ?? [];

      setPostas(nextPostas);
      setMedicos(nextMedicos);
      setCatalogError("");
      setPatient((current) => ({
        ...current,
        postaId: current.postaId || String(nextPostas[0]?.id_posta ?? ""),
        medicoId: current.medicoId || String(nextMedicos[0]?.id_medico ?? ""),
      }));
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : "No se pudieron cargar catalogos");
    }
  }

  function updatePatient<K extends keyof PatientData>(key: K, value: PatientData[K]) {
    setPatient((current) => ({ ...current, [key]: value }));
  }

  function validatePatient() {
    const dni = patient.dni.trim();
    const fullName = patient.fullName.trim();
    const age = Number(patient.age);

    if (dni.length < 8) {
      Alert.alert("Dato requerido", "Ingresa un DNI valido antes de tomar la foto.");
      return false;
    }

    if (fullName.length < 3) {
      Alert.alert("Dato requerido", "Ingresa los nombres y apellidos del paciente.");
      return false;
    }

    if (!Number.isInteger(age) || age < 0 || age > 120) {
      Alert.alert("Dato requerido", "Ingresa una edad valida.");
      return false;
    }

    if (!patient.sex) {
      Alert.alert("Dato requerido", "Selecciona el sexo del paciente.");
      return false;
    }

    if (!patient.postaId) {
      Alert.alert("Dato requerido", "Selecciona la posta donde se realiza la evaluacion.");
      return false;
    }

    if (!patient.medicoId) {
      Alert.alert("Dato requerido", "Selecciona el medico evaluador.");
      return false;
    }

    return true;
  }

  function persistPatient() {
    patientStore.set({
      ...patient,
      dni: patient.dni.trim(),
      fullName: patient.fullName.trim(),
      age: patient.age.trim(),
      postaId: patient.postaId,
      medicoId: patient.medicoId,
    });
  }

  async function handleCamera() {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!validatePatient()) return;
    persistPatient();
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Permiso requerido",
        "AnemiaCheck necesita acceso a la cámara para fotografiar la conjuntiva.",
        [{ text: "Entendido" }],
      );
      return;
    }
    await pickImage("camera");
  }

  async function handleGallery() {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!validatePatient()) return;
    persistPatient();
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Permiso requerido",
        "AnemiaCheck necesita acceso a tu galería.",
        [{ text: "Entendido" }],
      );
      return;
    }
    await pickImage("gallery");
  }

  async function pickImage(source: "camera" | "gallery") {
    setLoading(true);
    try {
      let result: ImagePicker.ImagePickerResult;

      if (source === "camera") {
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ["images"],
          quality: 0.7,
          base64: true,
          allowsEditing: true,
          aspect: [4, 3],
        });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          quality: 0.7,
          base64: true,
          allowsEditing: true,
          aspect: [4, 3],
        });
      }

      if (result.canceled || !result.assets?.[0]) {
        setLoading(false);
        return;
      }

      const asset = result.assets[0];
      if (!asset.base64) {
        Alert.alert("Error", "No se pudo obtener la imagen. Intenta de nuevo.");
        setLoading(false);
        return;
      }

      imageStore.set(asset.base64, asset.uri, "image/jpeg", asset.width ?? 0, asset.height ?? 0);
      router.push("/result");
    } catch {
      Alert.alert("Error", "Ocurrió un problema al acceder a la cámara.");
    } finally {
      setLoading(false);
    }
  }

  const s = styles(colors);

  return (
    <View style={[s.container, { paddingTop: insets.top + (Platform.OS === "web" ? 67 : 0) }]}>
      <ScrollView
        contentContainerStyle={[
          s.scroll,
          { paddingBottom: insets.bottom + (Platform.OS === "web" ? 34 : 24) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={s.header}>
          <View style={s.logoCircle}>
            <Ionicons name="eye" size={36} color={colors.primary} />
          </View>
          <Text style={s.appName}>AnemiaCheck</Text>
          <Text style={s.subtitle}>Detección de anemia por conjuntiva ocular</Text>
        </View>

        {/* Info card */}
        <View style={s.infoCard}>
          <View style={s.infoRow}>
            <Ionicons name="information-circle" size={18} color={colors.primary} />
            <Text style={s.infoText}>
              Esta herramienta analiza el color de la conjuntiva para detectar posibles signos de
              anemia. No reemplaza un diagnóstico médico.
            </Text>
          </View>
        </View>

        <Text style={s.sectionTitle}>Datos del paciente</Text>
        <View style={s.formCard}>
          <View style={s.inputGroup}>
            <Text style={s.inputLabel}>DNI</Text>
            <TextInput
              style={s.input}
              value={patient.dni}
              onChangeText={(value) => updatePatient("dni", value.replace(/\D/g, "").slice(0, 12))}
              placeholder="Ej. 12345678"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="number-pad"
              maxLength={12}
            />
          </View>

          <View style={s.inputGroup}>
            <Text style={s.inputLabel}>Nombres y apellidos</Text>
            <TextInput
              style={s.input}
              value={patient.fullName}
              onChangeText={(value) => updatePatient("fullName", value)}
              placeholder="Nombre completo"
              placeholderTextColor={colors.mutedForeground}
              autoCapitalize="words"
            />
          </View>

          <View style={s.formRow}>
            <View style={[s.inputGroup, { flex: 1 }]}>
              <Text style={s.inputLabel}>Edad</Text>
              <TextInput
                style={s.input}
                value={patient.age}
                onChangeText={(value) => updatePatient("age", value.replace(/\D/g, "").slice(0, 3))}
                placeholder="Años"
                placeholderTextColor={colors.mutedForeground}
                keyboardType="number-pad"
                maxLength={3}
              />
            </View>

            <View style={[s.inputGroup, { flex: 1.45 }]}>
              <Text style={s.inputLabel}>Sexo</Text>
              <View style={s.sexRow}>
                {[
                  ["F", "F"],
                  ["M", "M"],
                  ["O", "Otro"],
                ].map(([value, label]) => {
                  const selected = patient.sex === value;
                  return (
                    <TouchableOpacity
                      key={value}
                      style={[s.sexChip, selected && s.sexChipSelected]}
                      onPress={() => updatePatient("sex", value as PatientData["sex"])}
                    >
                      <Text style={[s.sexChipText, selected && s.sexChipTextSelected]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          <View style={s.inputGroup}>
            <Text style={s.inputLabel}>Posta</Text>
            <View style={s.choiceList}>
              {postas.map((posta) => {
                const selected = patient.postaId === String(posta.id_posta);
                return (
                  <TouchableOpacity
                    key={posta.id_posta}
                    style={[s.choiceChip, selected && s.choiceChipSelected]}
                    onPress={() => updatePatient("postaId", String(posta.id_posta))}
                  >
                    <Text style={[s.choiceChipText, selected && s.choiceChipTextSelected]}>
                      {posta.nombre_posta}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={s.inputGroup}>
            <Text style={s.inputLabel}>Medico evaluador</Text>
            <View style={s.choiceList}>
              {medicos.map((medico) => {
                const selected = patient.medicoId === String(medico.id_medico);
                return (
                  <TouchableOpacity
                    key={medico.id_medico}
                    style={[s.choiceChip, selected && s.choiceChipSelected]}
                    onPress={() => updatePatient("medicoId", String(medico.id_medico))}
                  >
                    <Text style={[s.choiceChipText, selected && s.choiceChipTextSelected]}>
                      {medico.nombre}
                    </Text>
                    {medico.especialidad ? (
                      <Text style={[s.choiceSubtext, selected && s.choiceChipTextSelected]}>
                        {medico.especialidad}
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
            {catalogError ? (
              <TouchableOpacity style={s.retryCatalog} onPress={loadCatalogs}>
                <Text style={s.retryCatalogText}>{catalogError}. Toca para reintentar.</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Steps */}
        <Text style={s.sectionTitle}>¿Cómo tomar la foto?</Text>
        <View style={s.stepsContainer}>
          {STEPS.map((step, i) => (
            <View key={i} style={s.stepRow}>
              <View style={s.stepBadge}>
                <Text style={s.stepNumber}>{i + 1}</Text>
              </View>
              <View style={s.stepIconWrap}>
                {step.iconSet === "Ionicons" ? (
                  <Ionicons name={step.icon as keyof typeof Ionicons.glyphMap} size={22} color={colors.primary} />
                ) : (
                  <MaterialCommunityIcons
                    name={step.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                    size={22}
                    color={colors.primary}
                  />
                )}
              </View>
              <View style={s.stepText}>
                <Text style={s.stepTitle}>{step.title}</Text>
                <Text style={s.stepDesc}>{step.desc}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Example area */}
        <View style={s.exampleCard}>
          <Feather name="camera" size={28} color={colors.mutedForeground} />
          <Text style={s.exampleText}>
            Apunta la cámara directamente a la parte interna del párpado inferior
          </Text>
        </View>

        {/* Action buttons */}
        <View style={s.buttonsContainer}>
          {loading ? (
            <ActivityIndicator size="large" color={colors.primary} style={{ marginVertical: 20 }} />
          ) : (
            <>
              <TouchableOpacity
                style={s.primaryBtn}
                onPress={handleCamera}
                activeOpacity={0.8}
              >
                <Ionicons name="camera" size={24} color="#fff" />
                <Text style={s.primaryBtnText}>Tomar Foto</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={s.secondaryBtn}
                onPress={handleGallery}
                activeOpacity={0.7}
              >
                <Ionicons name="images-outline" size={22} color={colors.primary} />
                <Text style={s.secondaryBtnText}>Seleccionar de Galería</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Disclaimer */}
        <Text style={s.disclaimer}>
          Solo para uso orientativo. Consulta siempre a un profesional médico para un diagnóstico
          definitivo.
        </Text>
      </ScrollView>
    </View>
  );
}

function styles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scroll: {
      paddingHorizontal: 20,
      paddingTop: 8,
    },
    header: {
      alignItems: "center",
      marginBottom: 20,
      paddingTop: 12,
    },
    logoCircle: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: colors.secondary,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 12,
    },
    appName: {
      fontFamily: "Inter_700Bold",
      fontSize: 28,
      color: colors.foreground,
      letterSpacing: -0.5,
    },
    subtitle: {
      fontFamily: "Inter_400Regular",
      fontSize: 14,
      color: colors.mutedForeground,
      textAlign: "center",
      marginTop: 4,
    },
    infoCard: {
      backgroundColor: colors.secondary,
      borderRadius: colors.radius,
      padding: 14,
      marginBottom: 20,
    },
    infoRow: {
      flexDirection: "row",
      gap: 10,
      alignItems: "flex-start",
    },
    infoText: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: colors.primary,
      flex: 1,
      lineHeight: 18,
    },
    sectionTitle: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 16,
      color: colors.foreground,
      marginBottom: 12,
    },
    formCard: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 12,
      marginBottom: 20,
    },
    formRow: {
      flexDirection: "row",
      gap: 10,
      alignItems: "flex-start",
    },
    inputGroup: {
      gap: 6,
    },
    inputLabel: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 12,
      color: colors.mutedForeground,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    input: {
      minHeight: 46,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      paddingHorizontal: 12,
      fontFamily: "Inter_400Regular",
      fontSize: 15,
      color: colors.foreground,
    },
    sexRow: {
      flexDirection: "row",
      gap: 6,
      minHeight: 46,
      alignItems: "center",
    },
    sexChip: {
      flex: 1,
      minHeight: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
    sexChipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    sexChipText: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 13,
      color: colors.primary,
    },
    sexChipTextSelected: {
      color: "#fff",
    },
    choiceList: {
      gap: 8,
    },
    choiceChip: {
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      paddingHorizontal: 12,
      paddingVertical: 11,
    },
    choiceChipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    choiceChipText: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 13,
      color: colors.foreground,
    },
    choiceChipTextSelected: {
      color: "#fff",
    },
    choiceSubtext: {
      fontFamily: "Inter_400Regular",
      fontSize: 12,
      color: colors.mutedForeground,
      marginTop: 2,
    },
    retryCatalog: {
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.warning,
      backgroundColor: colors.warningLight,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginTop: 4,
    },
    retryCatalogText: {
      fontFamily: "Inter_500Medium",
      fontSize: 12,
      color: colors.warning,
    },
    stepsContainer: {
      gap: 12,
      marginBottom: 20,
    },
    stepRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    stepBadge: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 1,
    },
    stepNumber: {
      fontFamily: "Inter_700Bold",
      fontSize: 12,
      color: "#fff",
    },
    stepIconWrap: {
      width: 36,
      height: 36,
      borderRadius: 8,
      backgroundColor: colors.secondary,
      alignItems: "center",
      justifyContent: "center",
    },
    stepText: {
      flex: 1,
    },
    stepTitle: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 14,
      color: colors.foreground,
      marginBottom: 2,
    },
    stepDesc: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: colors.mutedForeground,
      lineHeight: 18,
    },
    exampleCard: {
      backgroundColor: colors.muted,
      borderRadius: colors.radius,
      borderWidth: 2,
      borderColor: colors.border,
      borderStyle: "dashed",
      padding: 24,
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      marginBottom: 24,
    },
    exampleText: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      color: colors.mutedForeground,
      textAlign: "center",
      lineHeight: 18,
    },
    buttonsContainer: {
      gap: 12,
      marginBottom: 20,
    },
    primaryBtn: {
      backgroundColor: colors.primary,
      borderRadius: colors.radius,
      paddingVertical: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
    },
    primaryBtnText: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 17,
      color: "#fff",
    },
    secondaryBtn: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      paddingVertical: 14,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    secondaryBtnText: {
      fontFamily: "Inter_500Medium",
      fontSize: 15,
      color: colors.primary,
    },
    disclaimer: {
      fontFamily: "Inter_400Regular",
      fontSize: 11,
      color: colors.mutedForeground,
      textAlign: "center",
      lineHeight: 16,
      paddingHorizontal: 10,
    },
  });
}
