#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <DHT.h>
#include <OneWire.h>
#include <DallasTemperature.h>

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

float calibration = 19.08;

// =========================
// VARIABLES
// =========================

float temperaturaAgua;
float temperaturaAmbiente;
float humedad;
float ph;

float tds;
float ecEstimada;

int nivel;

// =========================
// CONTROL DE TIEMPO
// =========================

unsigned long tiempoSerial = 0;
unsigned long tiempoLCD = 0;
unsigned long tiempoDHT = 0;

const unsigned long intervaloSerial = 1000;  // 1 segundo
const unsigned long intervaloLCD = 2000;     // 2 segundos
const unsigned long intervaloDHT = 2000;     // 2 segundos

int pantallaActual = 1;

// =========================
// SETUP
// =========================

void setup()
{
    Serial.begin(115200);

    analogReadResolution(12);   // ESP32: 0-4095

    lcd.init();
    lcd.backlight();

    dht.begin();
    waterSensor.begin();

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
    float voltajePH = lecturaPH * 3.3 / 4095.0;

    // Fórmula original
    ph = -5.70 * voltajePH + calibration;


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