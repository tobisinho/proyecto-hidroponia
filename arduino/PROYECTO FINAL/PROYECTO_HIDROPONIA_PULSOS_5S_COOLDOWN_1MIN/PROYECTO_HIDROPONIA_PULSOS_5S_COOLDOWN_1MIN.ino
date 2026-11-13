
/*
  HIDROPONIA NFT - VERSION INTEGRADA
  ESP32 | 5 sensores | 7 reles | Wi-Fi | Render

  Dosificacion temporizada:
  - Pulso de activacion: 5 segundos.
  - Cooldown despues de apagarse: 60 segundos.
  - Temporizadores independientes por rele.
*/

// =====================================================
// BIBLIOTECAS
// =====================================================

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Preferences.h>
#include <math.h>

// =====================================================
// CONFIGURACION WIFI Y SERVIDOR
// =====================================================

// Reemplaza estos datos por los de tus redes Wi-Fi.
const char* redes[][3] = {
  {"IPhone Ger", "gerrr123"},
  {"Estudiantes", "educar_2018"},
  {"Vicentin", "45414727"}
};

const char* URL_MEDICIONES =
  "https://proyecto-hidroponia.onrender.com/api/mediciones";

const char* URL_CONTROLES =
  "https://proyecto-hidroponia.onrender.com/api/controles";

// =====================================================
// PINES DE SENSORES
// =====================================================

#define PH_PIN 34
#define NIVEL_PIN 35
#define DHT_PIN 25
#define DS18B20_PIN 32
#define TDS_PIN 33

#define DHTTYPE DHT11

DHT dht(DHT_PIN, DHTTYPE);

OneWire oneWire(DS18B20_PIN);
DallasTemperature sensorAgua(&oneWire);

Preferences memoria;

// =====================================================
// PINES DE RELES
// =====================================================

const uint8_t R_PH_UP = 16;
const uint8_t R_PH_DOWN = 17;
const uint8_t R_EC_A = 19;
const uint8_t R_EC_B = 21;
const uint8_t R_BOMBA = 23;
const uint8_t R_LUZ = 22;
const uint8_t R_COOLER = 18;

// Reles generales activos en LOW
const uint8_t RELE_ON = LOW;
const uint8_t RELE_OFF = HIGH;

// =====================================================
// CALIBRACIONES DE SENSORES
// =====================================================

const float PH_M = 2.36593;
const float PH_B = 3.65221;

// Factor calibrado con solucion patron EC (1413 uS/cm).
// No aplicar otro factor de EC adicional.
const float EC_CALIBRATION_FACTOR = 1.041039;

const float OFFSET_TEMP_AMBIENTE = -7.0;
const int NIVEL_ADC_UMBRAL = 1500;

// =====================================================
// PARAMETROS PARA LECHUGA
// =====================================================

// pH
const float PH_MIN = 5.5;
const float PH_OBJETIVO = 6.0;
const float PH_MAX = 6.5;

// EC en uS/cm
const float EC_MIN = 1000.0;
const float EC_OBJETIVO = 1400.0;
const float EC_MAX = 1800.0;

// Temperatura ambiente
const float COOLER_ON_C = 30.0;
const float COOLER_OFF_C = 28.0;

// =====================================================
// TIEMPOS
// =====================================================

const unsigned long CADA_SENSORES = 2500;
const unsigned long CADA_MEDICIONES_WEB = 5000;
const unsigned long CADA_CONTROLES_WEB = 2000;
const unsigned long CADA_REINTENTO_WIFI = 10000;

// Dosificacion temporizada
const unsigned long DURACION_PULSO_RELE = 5000;  // 5 segundos
const unsigned long COOLDOWN_RELE = 60000;       // 60 segundos

// =====================================================
// VARIABLES DE SENSORES
// =====================================================

float tempAgua = NAN;
float tempAmbiente = NAN;
float humedad = NAN;

float voltajePH = NAN;
float ph = NAN;

float tds = NAN;
float ec = NAN;

int nivel = 0;

bool aguaOK = false;
bool ambienteOK = false;
bool phOK = false;
bool ecOK = false;

// =====================================================
// VARIABLES DE CONTROL
// =====================================================

bool bomba = false;
bool luz = false;
bool cooler = false;

// Solicitudes de correccion
bool solicitaPHUp = false;
bool solicitaPHDown = false;

bool solicitaNutrienteA = false;
bool solicitaNutrienteB = false;

// =====================================================
// ESTADOS DE LOS RELES TEMPORIZADOS
// =====================================================

struct EstadoReleTemporizado {
  uint8_t pin;
  bool activo;
  bool yaSeActivo;
  unsigned long inicioPulso;
  unsigned long finUltimoPulso;
};

// Un estado independiente para cada rele
EstadoReleTemporizado relePHUp = {
  R_PH_UP, false, false, 0, 0
};

EstadoReleTemporizado relePHDown = {
  R_PH_DOWN, false, false, 0, 0
};

EstadoReleTemporizado releECA = {
  R_EC_A, false, false, 0, 0
};

EstadoReleTemporizado releECB = {
  R_EC_B, false, false, 0, 0
};

// =====================================================
// VARIABLES DE TIEMPO Y WIFI
// =====================================================

unsigned long tSensores = 0;
unsigned long tMediciones = 0;
unsigned long tControles = 0;
unsigned long tWiFi = 0;

uint8_t redActual = 0;

// =====================================================
// FUNCIONES DE RELES
// =====================================================

// Reles activos en LOW
void ponerRele(uint8_t pin, bool encendido) {
  digitalWrite(pin, encendido ? RELE_ON : RELE_OFF);
}

void configurarRele(uint8_t pin, bool encendido = false) {
  pinMode(pin, OUTPUT);
  ponerRele(pin, encendido);
}

// Cooler: control invertido original
void ponerReleCooler(bool encendido) {
  digitalWrite(R_COOLER, encendido ? HIGH : LOW);
}

void configurarReleCooler(bool encendido = false) {
  pinMode(R_COOLER, OUTPUT);
  ponerReleCooler(encendido);
}

// Luz: control invertido original
void ponerReleLuz(bool encendido) {
  digitalWrite(R_LUZ, encendido ? HIGH : LOW);
}

void configurarReleLuz(bool encendido = false) {
  pinMode(R_LUZ, OUTPUT);
  ponerReleLuz(encendido);
}

// Bomba: control invertido original
void ponerReleBomba(bool encendido) {
  digitalWrite(R_BOMBA, encendido ? HIGH : LOW);
}

void configurarReleBomba(bool encendido = false) {
  pinMode(R_BOMBA, OUTPUT);
  ponerReleBomba(encendido);
}

// =====================================================
// CONTROL TEMPORIZADO DE CADA RELE
// =====================================================

void actualizarReleTemporizado(
  EstadoReleTemporizado &rele,
  bool solicitud
) {

  unsigned long ahora = millis();

  // ---------------------------------------------------
  // SI EL RELE ESTA ENCENDIDO, COMPROBAR EL PULSO
  // ---------------------------------------------------

  if (rele.activo) {

    if (ahora - rele.inicioPulso >= DURACION_PULSO_RELE) {

      ponerRele(rele.pin, false);

      rele.activo = false;
      rele.yaSeActivo = true;
      rele.finUltimoPulso = ahora;

      Serial.printf(
        "RELE GPIO %d: PULSO FINALIZADO. INICIA COOLDOWN DE 60 SEGUNDOS.\n",
        rele.pin
      );
    }

    return;
  }

  // ---------------------------------------------------
  // SI NO HAY SOLICITUD, NO ACTIVAR
  // ---------------------------------------------------

  if (!solicitud) {
    return;
  }

  // ---------------------------------------------------
  // COMPROBAR COOLDOWN
  // ---------------------------------------------------

  if (rele.yaSeActivo) {

    if (ahora - rele.finUltimoPulso < COOLDOWN_RELE) {
      return;
    }
  }

  // ---------------------------------------------------
  // ACTIVAR NUEVO PULSO
  // ---------------------------------------------------

  ponerRele(rele.pin, true);

  rele.activo = true;
  rele.inicioPulso = ahora;

  Serial.printf(
    "RELE GPIO %d: ACTIVADO POR 5 SEGUNDOS.\n",
    rele.pin
  );
}

// =====================================================
// ACTUALIZAR TODOS LOS RELES DE DOSIFICACION
// =====================================================

void actualizarDosificacion() {

  actualizarReleTemporizado(
    relePHUp,
    solicitaPHUp
  );

  actualizarReleTemporizado(
    relePHDown,
    solicitaPHDown
  );

  actualizarReleTemporizado(
    releECA,
    solicitaNutrienteA
  );

  actualizarReleTemporizado(
    releECB,
    solicitaNutrienteB
  );
}

// =====================================================
// APLICAR Y GUARDAR CONTROLES
// =====================================================

void aplicarControles() {
  ponerReleBomba(bomba);
  ponerReleLuz(luz);
}

void guardarEstados() {
  memoria.putBool("bomba", bomba);
  memoria.putBool("luz", luz);
}

// =====================================================
// LECTURA ANALOGICA PROMEDIADA
// =====================================================

float promedioADC(uint8_t pin) {

  uint32_t suma = 0;

  for (int i = 0; i < 10; i++) {
    suma += analogRead(pin);
    delay(2);
  }

  return suma / 10.0;
}

// =====================================================
// CONTROL DE PH Y EC
// =====================================================

void controlarNutrientes() {

  solicitaPHUp = false;
  solicitaPHDown = false;

  solicitaNutrienteA = false;
  solicitaNutrienteB = false;

  // ---------------------------------------------------
  // CONTROL DE PH
  // ---------------------------------------------------

  if (phOK) {

    if (ph < PH_MIN) {
      solicitaPHUp = true;
    }

    else if (ph > PH_MAX) {
      solicitaPHDown = true;
    }
  }

  // ---------------------------------------------------
  // CONTROL DE EC
  // ---------------------------------------------------

  if (ecOK) {

    if (ec < EC_MIN) {

      solicitaNutrienteA = true;
      solicitaNutrienteB = true;

    }

    else if (ec > EC_MAX) {

      solicitaNutrienteA = false;
      solicitaNutrienteB = false;
    }
  }

  // ---------------------------------------------------
  // INFORMACION POR MONITOR SERIE
  // ---------------------------------------------------

  Serial.println();
  Serial.println("========== CONTROL HIDROPONICO ==========");

  if (!phOK) {
    Serial.println("PH: ERROR DE SENSOR");
  }

  else if (solicitaPHUp) {
    Serial.println("PH BAJO: SOLICITUD DE PH UP");
  }

  else if (solicitaPHDown) {
    Serial.println("PH ALTO: SOLICITUD DE PH DOWN");
  }

  else {
    Serial.println("PH: DENTRO DEL RANGO");
  }

  if (!ecOK) {
    Serial.println("EC: ERROR DE SENSOR");
  }

  else if (solicitaNutrienteA) {
    Serial.println("EC BAJA: SOLICITUD DE NUTRIENTES A Y B");
  }

  else if (ec > EC_MAX) {
    Serial.println("EC ALTA: REVISAR SOLUCION");
  }

  else {
    Serial.println("EC: DENTRO DEL RANGO");
  }

  Serial.println("-----------------------------------------");
  Serial.println("PULSO DE RELES: 5 SEGUNDOS");
  Serial.println("COOLDOWN DESPUES DEL PULSO: 60 SEGUNDOS");
  Serial.println("=========================================");
}

// =====================================================
// LECTURA DE TODOS LOS SENSORES
// =====================================================

void leerSensores() {

  // ---------------------------------------------------
  // TEMPERATURA DEL AGUA - DS18B20
  // ---------------------------------------------------

  sensorAgua.requestTemperatures();

  float ta = sensorAgua.getTempCByIndex(0);

  aguaOK =
    ta != DEVICE_DISCONNECTED_C &&
    isfinite(ta) &&
    ta > -40 &&
    ta < 85;

  tempAgua = aguaOK ? ta : NAN;

  // ---------------------------------------------------
  // TEMPERATURA Y HUMEDAD - DHT11
  // ---------------------------------------------------

  float tSinCorregir = dht.readTemperature();
  float h = dht.readHumidity();

  float tCorregida =
    tSinCorregir + OFFSET_TEMP_AMBIENTE;

  ambienteOK =
    isfinite(tSinCorregir) &&
    isfinite(h) &&
    tCorregida > -10 &&
    tCorregida < 60 &&
    h >= 0 &&
    h <= 100;

  tempAmbiente = ambienteOK ? tCorregida : NAN;
  humedad = ambienteOK ? h : NAN;

  // ---------------------------------------------------
  // NIVEL DE AGUA
  // ---------------------------------------------------

  nivel = analogRead(NIVEL_PIN);

  // ---------------------------------------------------
  // SENSOR DE PH
  // ---------------------------------------------------

  voltajePH =
    promedioADC(PH_PIN) * 3.3 / 4095.0;

  ph = PH_M * voltajePH + PH_B;

  phOK =
    isfinite(ph) &&
    isfinite(voltajePH) &&
    voltajePH > 0.05 &&
    voltajePH < 3.25 &&
    ph >= 0 &&
    ph <= 14;

  // ---------------------------------------------------
  // SENSOR TDS / EC
  // ---------------------------------------------------

  float vTDS =
    promedioADC(TDS_PIN) * 3.3 / 4095.0;

  // Misma ecuacion y voltaje que en el calibrador de EC.
  // Primero aplicar la calibracion al valor sin compensacion.
  float ecBase =
    133.42 * pow(vTDS, 3)
    - 255.86 * pow(vTDS, 2)
    + 857.39 * vTDS;

  float ecCalibrada25 = ecBase * EC_CALIBRATION_FACTOR;

  // Compensacion aproximada a 25 C si el DS18B20 funciona.
  // Si no hay temperatura valida, se muestra EC sin compensar.
  float factorTemp = aguaOK ? 1.0 + 0.02 * (tempAgua - 25.0) : 1.0;
  if (factorTemp < 0.1) factorTemp = 0.1;

  ec = ecCalibrada25 / factorTemp;
  tds = ec * 0.5;

  ecOK =
    isfinite(ec) &&
    isfinite(tds) &&
    isfinite(vTDS) &&
    vTDS > 0.05 &&
    vTDS < 3.25 &&
    tds >= 0 &&
    ec >= 0;

  if (!ecOK) {
    tds = NAN;
    ec = NAN;
  }

  // ---------------------------------------------------
  // CONTROL AUTOMATICO DEL COOLER
  // ---------------------------------------------------

  if (ambienteOK) {

    if (!cooler && tempAmbiente >= COOLER_ON_C) {
      cooler = true;
    }

    if (cooler && tempAmbiente <= COOLER_OFF_C) {
      cooler = false;
    }

    ponerReleCooler(cooler);
  }

  // ---------------------------------------------------
  // EVALUACION DE PH Y EC
  // ---------------------------------------------------

// =============================================
// CONTROL CON MEDICIONES REALES DE PH Y EC
// =============================================
// No sobrescribir ph, phOK, ec ni ecOK con valores simulados.
controlarNutrientes();
  // ---------------------------------------------------
  // MONITOR SERIE
  // ---------------------------------------------------

  Serial.println();
  Serial.println("========== LECTURAS DE SENSORES ==========");

  Serial.printf(
    "Agua: %s C\n",
    aguaOK ? String(tempAgua, 1).c_str() : "ERROR"
  );

  Serial.printf(
    "Ambiente: %s C\n",
    ambienteOK ? String(tempAmbiente, 1).c_str() : "ERROR"
  );

  Serial.printf(
    "Humedad: %s %%\n",
    ambienteOK ? String(humedad, 1).c_str() : "ERROR"
  );

  Serial.printf(
    "Nivel ADC: %d\n",
    nivel
  );

  Serial.printf(
    "Estado del agua: %s\n",
    nivel > NIVEL_ADC_UMBRAL ? "ALTO" : "BAJO"
  );

  Serial.printf(
    "Voltaje PH: %.3f V\n",
    voltajePH
  );

  Serial.printf(
    "PH: %s\n",
    phOK ? String(ph, 2).c_str() : "ERROR"
  );

  Serial.printf(
    "TDS: %.0f ppm\n",
    tds
  );

  Serial.printf(
    "EC calibrada: %.0f uS/cm\n",
    ec
  );

  Serial.println("------------------------------------------");

  Serial.printf(
    "Bomba: %s | Luz: %s | Cooler: %s\n",
    bomba ? "ON" : "OFF",
    luz ? "ON" : "OFF",
    cooler ? "ON" : "OFF"
  );

  Serial.println("==========================================");
}

// =====================================================
// GESTION WIFI
// =====================================================

void gestionarWiFi() {

  static bool conectadoAnterior = false;

  bool conectadoAhora =
    (WiFi.status() == WL_CONNECTED);

  if (conectadoAhora && !conectadoAnterior) {

    Serial.println("==============================");
    Serial.println(" WIFI CONECTADO CORRECTAMENTE");

    Serial.print("Red: ");
    Serial.println(WiFi.SSID());

    Serial.print("Direccion IP: ");
    Serial.println(WiFi.localIP());

    Serial.println("==============================");
  }

  if (!conectadoAhora && conectadoAnterior) {
    Serial.println("ERROR: SE PERDIO LA CONEXION WIFI");
  }

  conectadoAnterior = conectadoAhora;

  if (conectadoAhora) return;

  if (millis() - tWiFi < CADA_REINTENTO_WIFI) return;

  tWiFi = millis();

  Serial.print("Intentando conectar a: ");
  Serial.println(redes[redActual][0]);

  WiFi.disconnect();

  WiFi.begin(
    redes[redActual][0],
    redes[redActual][1]
  );

  redActual =
    (redActual + 1) %
    (sizeof(redes) / sizeof(redes[0]));
}

// =====================================================
// ENVIO DE MEDICIONES A RENDER
// =====================================================

void enviarMediciones() {

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("ERROR: ESP32 sin Wi-Fi");
    return;
  }

  WiFiClientSecure cliente;
  cliente.setInsecure();

  HTTPClient http;
  http.setTimeout(4000);

  Serial.println("Conectando con servidor Render...");

  if (!http.begin(cliente, URL_MEDICIONES)) {
    Serial.println("ERROR: No se pudo iniciar HTTP");
    return;
  }

  http.addHeader("Content-Type", "application/json");

  String json = "{";
  bool primero = true;

  if (phOK && isfinite(ph) && isfinite(voltajePH)) {

    json += "\"ph\":" + String(ph, 2);
    json += ",\"voltaje\":" + String(voltajePH, 3);

    primero = false;
  }

  if (ambienteOK &&
      isfinite(tempAmbiente) &&
      isfinite(humedad)) {

    if (!primero) json += ",";

    json += "\"tempAmbiente\":" + String(tempAmbiente, 1);
    json += ",\"humedad\":" + String(humedad, 1);

    primero = false;
  }

  if (aguaOK && isfinite(tempAgua)) {

    if (!primero) json += ",";

    json += "\"tempAgua\":" + String(tempAgua, 1);

    primero = false;
  }

  if (ecOK && isfinite(ec)) {

    if (!primero) json += ",";

    json += "\"ec\":" + String(ec, 1);

    primero = false;
  }

  if (!primero) json += ",";

  json += "\"nivel\":" + String(nivel);
  json += "}";

  Serial.println("Enviando datos...");
  Serial.println(json);

  int codigo = http.POST(json);

  if (codigo > 0) {

    Serial.printf("RESPUESTA HTTP: %d\n", codigo);

    Serial.println("Respuesta del servidor:");
    Serial.println(http.getString());

  } else {

    Serial.println("ERROR DE CONEXION:");
    Serial.println(http.errorToString(codigo));
  }

  http.end();
}

// =====================================================
// LECTURA DE BOOLEANOS JSON
// =====================================================

bool leerBooleano(
  const String& json,
  const char* clave,
  bool& valor
) {

  String buscado = String("\"") + clave + "\"";

  int posicion = json.indexOf(buscado);

  if (posicion < 0) return false;

  int dosPuntos =
    json.indexOf(':', posicion + buscado.length());

  if (dosPuntos < 0) return false;

  int inicio = dosPuntos + 1;

  while (
    inicio < json.length() &&
    (
      json[inicio] == ' ' ||
      json[inicio] == '\n' ||
      json[inicio] == '\r' ||
      json[inicio] == '\t'
    )
  ) {
    inicio++;
  }

  String dato = json.substring(inicio);
  dato.trim();

  if (dato.startsWith("true") || dato.startsWith("1")) {
    valor = true;
    return true;
  }

  if (dato.startsWith("false") || dato.startsWith("0")) {
    valor = false;
    return true;
  }

  return false;
}

// =====================================================
// CONSULTAR CONTROLES DESDE RENDER
// =====================================================

void consultarControles() {

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("No se consultan controles: sin Wi-Fi.");
    return;
  }

  WiFiClientSecure cliente;
  cliente.setInsecure();

  HTTPClient http;
  http.setTimeout(4000);

  if (!http.begin(cliente, URL_CONTROLES)) {
    Serial.println("ERROR: No se pudo iniciar la consulta.");
    return;
  }

  int codigo = http.GET();

  if (codigo == HTTP_CODE_OK) {

    String respuesta = http.getString();

    Serial.println("Respuesta de controles:");
    Serial.println(respuesta);

    bool nuevoEstado;
    bool huboCambios = false;

    if (leerBooleano(respuesta, "bomba", nuevoEstado)) {

      if (bomba != nuevoEstado) {
        bomba = nuevoEstado;
        huboCambios = true;
      }

    } else {
      Serial.println("ADVERTENCIA: No se encontro bomba.");
    }

    if (leerBooleano(respuesta, "luz", nuevoEstado)) {

      if (luz != nuevoEstado) {
        luz = nuevoEstado;
        huboCambios = true;
      }

    } else {
      Serial.println("ADVERTENCIA: No se encontro luz.");
    }

    if (huboCambios) {
      aplicarControles();
      guardarEstados();
    }

    Serial.printf(
      "Controles aplicados: bomba=%d luz=%d\n",
      bomba,
      luz
    );

  } else if (codigo > 0) {

    Serial.printf("ERROR HTTP: %d\n", codigo);
    Serial.println(http.getString());

  } else {

    Serial.print("ERROR de conexion: ");
    Serial.println(http.errorToString(codigo));
  }

  http.end();
}

// =====================================================
// CONFIGURACION INICIAL
// =====================================================

void setup() {

  Serial.begin(115200);

  // ---------------------------------------------------
  // MEMORIA
  // ---------------------------------------------------

  memoria.begin("hidroponia", false);

  bomba = memoria.getBool("bomba", false);
  luz = memoria.getBool("luz", false);

  // ---------------------------------------------------
  // CONFIGURAR RELES
  // ---------------------------------------------------

  configurarRele(R_PH_UP, false);
  configurarRele(R_PH_DOWN, false);

  configurarRele(R_EC_A, false);
  configurarRele(R_EC_B, false);

  configurarReleBomba(bomba);
  configurarReleLuz(luz);
  configurarReleCooler(false);

  cooler = false;

  // ---------------------------------------------------
  // CONFIGURAR ADC
  // ---------------------------------------------------

  analogReadResolution(12);

  analogSetPinAttenuation(PH_PIN, ADC_11db);
  analogSetPinAttenuation(NIVEL_PIN, ADC_11db);
  analogSetPinAttenuation(TDS_PIN, ADC_11db);

  // ---------------------------------------------------
  // INICIAR SENSORES
  // ---------------------------------------------------

  dht.begin();

  sensorAgua.begin();
  sensorAgua.setResolution(10);
  sensorAgua.setWaitForConversion(true);

  // ---------------------------------------------------
  // WIFI
  // ---------------------------------------------------

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);

  tWiFi = millis() - CADA_REINTENTO_WIFI;

  Serial.println();
  Serial.println("================================");
  Serial.println(" SISTEMA HIDROPONICO INICIADO");
  Serial.println(" CULTIVO: LECHUGA NFT");
  Serial.println("================================");

  Serial.printf(
    "Estados restaurados: bomba=%d luz=%d\n",
    bomba,
    luz
  );

  Serial.println("Control de pH: ACTIVO");
  Serial.println("Control de EC: ACTIVO");
  Serial.printf("Factor calibracion EC: %.6f\n", EC_CALIBRATION_FACTOR);
  Serial.println("Pulso de dosificacion: 1 segundo");
  Serial.println("Cooldown: 60 segundos");
  Serial.println("================================");
}

// =====================================================
// BUCLE PRINCIPAL
// =====================================================

void loop() {

  // Gestionar Wi-Fi
  gestionarWiFi();

  // ---------------------------------------------------
  // LEER SENSORES
  // ---------------------------------------------------

  if (millis() - tSensores >= CADA_SENSORES) {

    tSensores = millis();

    leerSensores();
  }

  // ---------------------------------------------------
  // ACTUALIZAR RELES TEMPORIZADOS
  // Se ejecuta continuamente, sin delay.
  // ---------------------------------------------------

  actualizarDosificacion();

  // ---------------------------------------------------
  // COMUNICACION CON RENDER
  // ---------------------------------------------------

  if (WiFi.status() == WL_CONNECTED) {

    if (millis() - tControles >= CADA_CONTROLES_WEB) {

      tControles = millis();

      consultarControles();
    }

    if (millis() - tMediciones >= CADA_MEDICIONES_WEB) {

      tMediciones = millis();

      enviarMediciones();
    }
  }
}
