/*
  HIDROPONIA - VERSION PRELIMINAR SIMPLIFICADA
  ESP32 | 5 sensores | 7 reles | Wi-Fi | servidor web

  Bibliotecas externas necesarias:
  - DHT sensor library (Adafruit)
  - OneWire
  - DallasTemperature

  No necesita ArduinoJson.
  Las soluciones de pH y EC permanecen apagadas hasta calibrar dosis y caudales.
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Preferences.h>
#include <math.h>

// ---------- CONFIGURACION ----------
const char* redes[][2] = {
  {"TU_RED_WIFI_1", "TU_CLAVE_WIFI_1"},
  {"TU_RED_WIFI_2", "TU_CLAVE_WIFI_2"}
};
const char* URL_MEDICIONES = "https://proyecto-hidroponia.onrender.com/api/mediciones";
const char* URL_CONTROLES  = "https://proyecto-hidroponia.onrender.com/api/controles";

// Sensores (pines conservados de tu programa)
#define PH_PIN 34
#define NIVEL_PIN 35
#define DHT_PIN 4
#define DS18B20_PIN 18
#define TDS_PIN 33
#define DHTTYPE DHT11

DHT dht(DHT_PIN, DHTTYPE);
OneWire oneWire(DS18B20_PIN);
DallasTemperature sensorAgua(&oneWire);
Preferences memoria;

// Reles: asignacion provisional. Verificar que estos GPIO esten libres en tu placa.
const uint8_t R_PH_UP = 16;
const uint8_t R_PH_DOWN = 17;
const uint8_t R_EC_A = 19;
const uint8_t R_EC_B = 21;
const uint8_t R_BOMBA = 23;
const uint8_t R_LUZ = 22;
const uint8_t R_COOLER = 25;

// La mayoria de modulos de rele son activos en LOW.
// Si tu modulo es activo en HIGH, intercambiar LOW y HIGH.
const uint8_t RELE_ON = LOW;
const uint8_t RELE_OFF = HIGH;

// Calibracion pH de tu ultima version
const float PH_M = 2.2831050228;
const float PH_B = 3.3698630137;

// Calibracion del DHT11
const float OFFSET_TEMP_AMBIENTE = -7.0;

// Cooler: enciende a 30 C y apaga a 28 C (valores provisionales)
const float COOLER_ON_C = 30.0;
const float COOLER_OFF_C = 28.0;

const unsigned long CADA_SENSORES = 2500;
const unsigned long CADA_MEDICIONES_WEB = 5000;
const unsigned long CADA_CONTROLES_WEB = 2000;
const unsigned long CADA_REINTENTO_WIFI = 10000;

// ---------- VARIABLES ----------
float tempAgua = NAN, tempAmbiente = NAN, humedad = NAN;
float voltajePH = NAN, ph = NAN, tds = NAN, ec = NAN;
int nivel = 0;
bool aguaOK = false, ambienteOK = false, phOK = false;
bool bomba = false, luz = false, cooler = false;

unsigned long tSensores = 0, tMediciones = 0, tControles = 0, tWiFi = 0;
uint8_t redActual = 0;

// ---------- RELES ----------
void ponerRele(uint8_t pin, bool encendido) {
  digitalWrite(pin, encendido ? RELE_ON : RELE_OFF);
}

void configurarRele(uint8_t pin, bool encendido = false) {
  digitalWrite(pin, encendido ? RELE_ON : RELE_OFF);
  pinMode(pin, OUTPUT);
  ponerRele(pin, encendido);
}

// Control invertido exclusivo del cooler
void ponerReleCooler(bool encendido) {
  digitalWrite(R_COOLER, encendido ? HIGH : LOW);
}

void configurarReleCooler(bool encendido = false) {
  digitalWrite(R_COOLER, encendido ? HIGH : LOW);
  pinMode(R_COOLER, OUTPUT);
}

void aplicarControles() {
  ponerRele(R_BOMBA, bomba);
  ponerRele(R_LUZ, luz);
}

void guardarEstados() {
  memoria.putBool("bomba", bomba);
  memoria.putBool("luz", luz);
}

// ---------- SENSORES ----------
float promedioADC(uint8_t pin) {
  uint32_t suma = 0;
  for (int i = 0; i < 10; i++) {
    suma += analogRead(pin);
    delay(2);
  }
  return suma / 10.0;
}

void leerSensores() {
  sensorAgua.requestTemperatures();
  float ta = sensorAgua.getTempCByIndex(0);
  aguaOK = ta != DEVICE_DISCONNECTED_C && isfinite(ta) && ta > -40 && ta < 85;
  tempAgua = aguaOK ? ta : NAN;

float tSinCorregir = dht.readTemperature();
float h = dht.readHumidity();

float tCorregida = tSinCorregir + OFFSET_TEMP_AMBIENTE;

ambienteOK = isfinite(tSinCorregir) && isfinite(h) &&
             tCorregida > -10 && tCorregida < 60 &&
             h >= 0 && h <= 100;

tempAmbiente = ambienteOK ? tCorregida : NAN;
humedad = ambienteOK ? h : NAN;

  nivel = analogRead(NIVEL_PIN);

  voltajePH = promedioADC(PH_PIN) * 3.3 / 4095.0;
  ph = PH_M * voltajePH + PH_B;
  phOK = isfinite(ph) && voltajePH > 0.05 && voltajePH < 3.25 && ph >= 0 && ph <= 14;

  float vTDS = promedioADC(TDS_PIN) * 3.3 / 4095.0;
  float tempComp = aguaOK ? tempAgua : 25.0;
  float factorTemp = 1.0 + 0.02 * (tempComp - 25.0);
  if (factorTemp < 0.1) factorTemp = 0.1;
  float vComp = vTDS / factorTemp;

  tds = (133.42 * pow(vComp, 3) - 255.86 * pow(vComp, 2) + 857.39 * vComp) * 0.5;
  if (!isfinite(tds) || tds < 0) tds = 0;
  ec = tds / 0.5; // EC estimada, no medicion directa.

  // Control automatico del cooler por temperatura ambiente.
  // Si el DHT falla, conserva el ultimo estado en vez de apagarlo.
  if (ambienteOK) {
    if (!cooler && tempAmbiente >= COOLER_ON_C) cooler = true;
    if (cooler && tempAmbiente <= COOLER_OFF_C) cooler = false;
   ponerReleCooler(cooler);
  }

  Serial.println("-------------------------");
  Serial.printf("Agua: %s | Ambiente: %s | Humedad: %s\n",
    aguaOK ? String(tempAgua, 1).c_str() : "ERROR",
    ambienteOK ? String(tempAmbiente, 1).c_str() : "ERROR",
    ambienteOK ? String(humedad, 1).c_str() : "ERROR");
  Serial.printf("Nivel ADC: %d | pH: %s | TDS: %.0f ppm | EC estimada: %.0f uS/cm\n",
    nivel, phOK ? String(ph, 2).c_str() : "ERROR", tds, ec);
  Serial.printf("Bomba: %s | Luz: %s | Cooler: %s\n",
    bomba ? "ON" : "OFF", luz ? "ON" : "OFF", cooler ? "ON" : "OFF");
}

// ---------- WIFI ----------
void gestionarWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - tWiFi < CADA_REINTENTO_WIFI) return;

  tWiFi = millis();
  Serial.printf("Intentando Wi-Fi: %s\n", redes[redActual][0]);
  WiFi.disconnect();
  WiFi.begin(redes[redActual][0], redes[redActual][1]);
  redActual = (redActual + 1) % (sizeof(redes) / sizeof(redes[0]));
}

// ---------- SERVIDOR WEB ----------
void enviarMediciones() {
  if (WiFi.status() != WL_CONNECTED || !aguaOK || !ambienteOK || !phOK) return;

  WiFiClientSecure cliente;
  cliente.setInsecure(); // Prototipo; en version final conviene validar certificado.
  HTTPClient http;
  http.setTimeout(4000);
  if (!http.begin(cliente, URL_MEDICIONES)) return;
  http.addHeader("Content-Type", "application/json");

  String json = "{";
  json += "\"ph\":" + String(ph, 2);
  json += ",\"voltaje\":" + String(voltajePH, 3);
  json += ",\"tempAmbiente\":" + String(tempAmbiente, 1);
  json += ",\"humedad\":" + String(humedad, 1);
  json += ",\"tempAgua\":" + String(tempAgua, 1);
  json += ",\"nivel\":" + String(nivel);
  json += ",\"ec\":" + String(ec, 1) + "}";

  int codigo = http.POST(json);
  Serial.printf("POST mediciones: %d\n", codigo);
  http.end();
}

// Lee true/false de un campo JSON sencillo, sin usar ArduinoJson.
bool leerBooleano(const String& json, const char* campo, bool& valor) {
  String clave = String("\"") + campo + "\"";
  int p = json.indexOf(clave);
  if (p < 0) return false;
  p = json.indexOf(':', p + clave.length());
  if (p < 0) return false;
  p++;
  while (p < json.length() && (json[p] == ' ' || json[p] == '\n' || json[p] == '\r' || json[p] == '\t')) p++;
  if (json.startsWith("true", p)) { valor = true; return true; }
  if (json.startsWith("false", p)) { valor = false; return true; }
  return false;
}

void consultarControles() {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure cliente;
  cliente.setInsecure();
  HTTPClient http;
  http.setTimeout(4000);
  if (!http.begin(cliente, URL_CONTROLES)) return;

  int codigo = http.GET();
  if (codigo == HTTP_CODE_OK) {
    String respuesta = http.getString();
    bool nuevaBomba, nuevaLuz;
    if (leerBooleano(respuesta, "bomba", nuevaBomba) &&
        leerBooleano(respuesta, "luz", nuevaLuz)) {
      bool cambio = (nuevaBomba != bomba) || (nuevaLuz != luz);
      bomba = nuevaBomba;
      luz = nuevaLuz;
      aplicarControles();
      if (cambio) guardarEstados();
      Serial.printf("Controles recibidos: bomba=%d luz=%d\n", bomba, luz);
    } else {
      Serial.println("JSON de controles invalido: se esperaba bomba y luz.");
    }
  } else {
    Serial.printf("GET controles: %d (se mantienen los estados actuales)\n", codigo);
  }
  http.end();
}

// ---------- INICIO Y BUCLE ----------
void setup() {
  Serial.begin(115200);

  memoria.begin("hidroponia", false);
  bomba = memoria.getBool("bomba", false);
  luz = memoria.getBool("luz", false);

  configurarRele(R_PH_UP);
  configurarRele(R_PH_DOWN);
  configurarRele(R_EC_A);
  configurarRele(R_EC_B);
  configurarRele(R_BOMBA, bomba);
  configurarRele(R_LUZ, luz);
  configurarReleCooler(false);
  analogReadResolution(12);
  analogSetPinAttenuation(PH_PIN, ADC_11db);
  analogSetPinAttenuation(NIVEL_PIN, ADC_11db);
  analogSetPinAttenuation(TDS_PIN, ADC_11db);

  dht.begin();
  sensorAgua.begin();
  sensorAgua.setResolution(10);

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  Serial.println("Sistema hidroponico iniciado.");
  Serial.printf("Estados restaurados: bomba=%d luz=%d\n", bomba, luz);
}

void loop() {
  gestionarWiFi();

  if (millis() - tSensores >= CADA_SENSORES) {
    tSensores = millis();
    leerSensores();
  }

  // Si se corta Wi-Fi o el servidor, bomba y luz conservan su ultimo estado.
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

  // Los cuatro reles de dosificacion permanecen apagados en esta version.
  // No activar hasta definir productos, objetivos, caudales y dosis seguras.
}
