#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>

// =========================
// WI-FI / SERVIDOR
// =========================

const char* redesWiFi[][2] = {
    {"Estudiantes", "educar_2018"},
    {"Vicentin", "45414727"}
};

const int cantidadRedesWiFi = 2;
const char* SERVER_URL = "https://proyecto-hidroponia.onrender.com/api/mediciones";

// =========================
// LCD
// =========================

LiquidCrystal_I2C lcd(0x20, 16, 2);

// =========================
// PINES
// =========================

#define PH_PIN       34
#define NIVEL_PIN    35
#define DHT_PIN       4
#define DS18B20_PIN  18
#define TDS_PIN      33

// =========================
// DHT11
// =========================

#define DHTTYPE DHT11
DHT dht(DHT_PIN, DHTTYPE);

// =========================
// DS18B20
// =========================

OneWire oneWire(DS18B20_PIN);
DallasTemperature waterSensor(&oneWire);

// =========================
// CALIBRACIÓN pH
// =========================

float m = 2.2831050228;  // Cambiá este valor por el resultado de tu fórmula de m
float b = 3.3698630137;  // Cambiá este valor por el resultado de tu fórmula de b

// =========================
// VARIABLES
// =========================

float temperaturaAgua;
float temperaturaAmbiente;
float humedad;
float ph;
float voltajePH;

float tds;
float ecEstimada;

int nivel;

// =========================
// CONTROL DE TIEMPO
// =========================

unsigned long tiempoSerial = 0;
unsigned long tiempoLCD = 0;
unsigned long tiempoDHT = 0;
unsigned long tiempoWiFi = 0;
unsigned long ultimoIntentoWiFi = 0;

const unsigned long intervaloSerial = 1000;  // 1 segundo
const unsigned long intervaloLCD = 2000;     // 2 segundos
const unsigned long intervaloDHT = 2000;     // 2 segundos
const unsigned long intervaloWiFi = 2000;    // 2 segundos

int pantallaActual = 1;

bool conectarWiFi()
{
    for (int i = 0; i < cantidadRedesWiFi; i++)
    {
        Serial.print("Intentando Wi-Fi: ");
        Serial.println(redesWiFi[i][0]);

        WiFi.mode(WIFI_STA);
        WiFi.disconnect(true);
        WiFi.begin(redesWiFi[i][0], redesWiFi[i][1]);

        unsigned long inicio = millis();

        while (WiFi.status() != WL_CONNECTED && millis() - inicio < 15000)
        {
            delay(500);
            Serial.print(".");
        }

        Serial.println();

        if (WiFi.status() == WL_CONNECTED)
        {
            Serial.print("Wi-Fi conectado a: ");
            Serial.println(WiFi.SSID());
            Serial.print("IP: ");
            Serial.println(WiFi.localIP());
            return true;
        }

        Serial.print("No se pudo conectar a: ");
        Serial.println(redesWiFi[i][0]);
    }

    Serial.println("No se pudo conectar a ninguna red Wi-Fi.");
    return false;
}

void enviarMedicionWiFi()
{
    Serial.println("--- INTENTANDO ENVIAR MEDICION ---");
    Serial.print("Estado WiFi: ");
    Serial.println(WiFi.status());

    if (WiFi.status() != WL_CONNECTED || isnan(temperaturaAgua) ||
        isnan(temperaturaAmbiente) || isnan(humedad) || isnan(ph))
    {
        Serial.println("No se envía porque WiFi no está conectado o hay valores NaN.");
        return;
    }

    Serial.print("SSID actual: ");
    Serial.println(WiFi.SSID());
    Serial.print("IP: ");
    Serial.println(WiFi.localIP());
    Serial.print("URL: ");
    Serial.println(SERVER_URL);

    HTTPClient http;
    WiFiClient cliente;
    WiFiClientSecure clienteSeguro;

    bool esHTTPS = String(SERVER_URL).startsWith("https://");

    if (esHTTPS)
    {
        Serial.println("Usando HTTPS");
        clienteSeguro.setInsecure();
        clienteSeguro.setTimeout(5000);
        http.begin(clienteSeguro, SERVER_URL);
    }
    else
    {
        Serial.println("Usando HTTP");
        cliente.setTimeout(5000);
        http.begin(cliente, SERVER_URL);
    }

    http.setTimeout(5000);
    http.addHeader("Content-Type", "application/json");

    String payload = "{";
    payload += "\"ph\":" + String(ph, 2);
    payload += ",\"voltaje\":" + String(voltajePH, 3);
    payload += ",\"tempAmbiente\":" + String(temperaturaAmbiente, 1);
    payload += ",\"humedad\":" + String(humedad, 1);
    payload += ",\"tempAgua\":" + String(temperaturaAgua, 1);
    payload += ",\"nivel\":" + String(nivel);
    payload += ",\"ec\":" + String(ecEstimada, 1);
    payload += "}";

    Serial.print("Payload: ");
    Serial.println(payload);

    int codigoHTTP = http.POST(payload);

    if (codigoHTTP > 0)
    {
        Serial.print("Servidor HTTP: ");
        Serial.println(codigoHTTP);
        Serial.print("Respuesta: ");
        Serial.println(http.getString());
    }
    else
    {
        Serial.print("Error enviando medicion: ");
        Serial.println(http.errorToString(codigoHTTP));
        WiFi.disconnect();
    }

    http.end();
    Serial.println("--- FIN ENVIO ---");
}

// =========================
// SETUP
// =========================

void setup()
{
    Serial.begin(115200);

    WiFi.setAutoReconnect(true);

    analogReadResolution(12);   // ESP32: 0-4095

    lcd.init();
    lcd.backlight();

    dht.begin();
    waterSensor.begin();

    conectarWiFi();

    lcd.setCursor(0, 0);
    lcd.print("HIDROPONIA");

    lcd.setCursor(0, 1);
    lcd.print("Iniciando...");

    delay(2000);

    lcd.clear();
}

// =========================
// LOOP
// =========================

void loop()
{
    if (WiFi.status() != WL_CONNECTED && millis() - ultimoIntentoWiFi >= 10000)
    {
        ultimoIntentoWiFi = millis();
        conectarWiFi();
    }

    // =================================
    // TEMPERATURA DEL AGUA
    // =================================

    waterSensor.requestTemperatures();

    temperaturaAgua = waterSensor.getTempCByIndex(0);


    // =================================
    // DHT11
    // =================================
    
    // El DHT11 se actualiza cada 2 segundos
    if (millis() - tiempoDHT >= intervaloDHT)
    {
        tiempoDHT = millis();

        temperaturaAmbiente = dht.readTemperature();
        humedad = dht.readHumidity();
    }


    // =================================
    // NIVEL DE AGUA
    // =================================

    nivel = analogRead(NIVEL_PIN);


    // =================================
    // pH
    // =================================

    const int muestrasPH = 10;

    long sumaPH = 0;

    for (int i = 0; i < muestrasPH; i++)
    {
        sumaPH += analogRead(PH_PIN);
        delay(2);
    }

    float lecturaPH = sumaPH / (float)muestrasPH;

    // ADC ESP32: 12 bits / 3.3 V
    voltajePH = lecturaPH * 3.3 / 4095.0;

    // Fórmula original
    ph = m * voltajePH + b;


    // =================================
    // TDS
    // =================================

    const int muestrasTDS = 10;

    long sumaTDS = 0;

    for (int i = 0; i < muestrasTDS; i++)
    {
        sumaTDS += analogRead(TDS_PIN);
        delay(2);
    }

    float lecturaTDS = sumaTDS / (float)muestrasTDS;

    float voltajeTDS = lecturaTDS * 3.3 / 4095.0;


    // =================================
    // COMPENSACIÓN POR TEMPERATURA
    // =================================

    float temperaturaReferencia = 25.0;

    float coefTemp =
        1.0 + 0.02 * (temperaturaAgua - temperaturaReferencia);

    float voltajeCompensado =
        voltajeTDS / coefTemp;


    // =================================
    // FÓRMULA TDS
    // =================================

    tds =
        (133.42 * pow(voltajeCompensado, 3)
        - 255.86 * pow(voltajeCompensado, 2)
        + 857.39 * voltajeCompensado) * 0.5;


    if (tds < 0)
    {
        tds = 0;
    }


    // =================================
    // ESTIMACIÓN EC
    // =================================

    // TDS ≈ EC * 0.5
    ecEstimada = tds / 0.5;


    // =================================
    // MONITOR SERIE
    // =================================

    if (millis() - tiempoSerial >= intervaloSerial)
    {
        tiempoSerial = millis();

        Serial.println("-------------------------");

        Serial.print("Temp. agua: ");
        Serial.print(temperaturaAgua);
        Serial.println(" C");

        Serial.print("Temp. ambiente: ");
        Serial.print(temperaturaAmbiente);
        Serial.println(" C");

        Serial.print("Humedad: ");
        Serial.print(humedad);
        Serial.println(" %");

        Serial.print("Nivel ADC: ");
        Serial.println(nivel);

        Serial.print("pH: ");
        Serial.println(ph);

        Serial.print("TDS: ");
        Serial.print(tds);
        Serial.println(" ppm");

        Serial.print("EC estimada: ");
        Serial.print(ecEstimada);
        Serial.println(" uS/cm");
    }

    if (millis() - tiempoWiFi >= intervaloWiFi)
    {
        tiempoWiFi = millis();
        enviarMedicionWiFi();
    }


    // =================================
    // CAMBIO DE PANTALLA LCD
    // =================================

    if (millis() - tiempoLCD >= intervaloLCD)
    {
        tiempoLCD = millis();

        pantallaActual++;

        if (pantallaActual > 4)
        {
            pantallaActual = 1;
        }

        lcd.clear();


        // =================================
        // PANTALLA 1
        // =================================

        if (pantallaActual == 1)
        {
            lcd.setCursor(0, 0);
            lcd.print("pH: ");
            lcd.print(ph, 2);

            lcd.setCursor(0, 1);
            lcd.print("Agua: ");
            lcd.print(temperaturaAgua, 1);
            lcd.print((char)223);
            lcd.print("C");
        }


        // =================================
        // PANTALLA 2
        // =================================

        else if (pantallaActual == 2)
        {
            lcd.setCursor(0, 0);
            lcd.print("Amb: ");
            lcd.print(temperaturaAmbiente, 1);
            lcd.print((char)223);
            lcd.print("C");

            lcd.setCursor(0, 1);
            lcd.print("Hum: ");
            lcd.print(humedad, 0);
            lcd.print("%");
        }


        // =================================
        // PANTALLA 3
        // =================================

        else if (pantallaActual == 3)
        {
            lcd.setCursor(0, 0);
            lcd.print("TDS:");
            lcd.print(tds, 0);
            lcd.print(" ppm");

            lcd.setCursor(0, 1);
            lcd.print("EC:");
            lcd.print(ecEstimada, 0);
            lcd.print("uS/cm");
        }


        // =================================
        // PANTALLA 4
        // =================================

        else if (pantallaActual == 4)
        {
            lcd.setCursor(0, 0);
            lcd.print("Nivel ADC:");
            lcd.print(nivel);

            lcd.setCursor(0, 1);
            lcd.print("Hydroponia OK");
        }
    }
}