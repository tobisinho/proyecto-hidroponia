const fs = require("fs");
const path = require("path");
const { timingSafeEqual } = require("crypto");

require("dotenv").config();

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const webpush = require("web-push");

const apiRoutes = require("./routes/api");
const { SerialPort, ReadlineParser } = require("serialport");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());

// ==========================================
// ARCHIVOS
// ==========================================

const archivoMediciones = path.join(
    __dirname,
    "data",
    "mediciones.csv"
);

const archivoEventos = path.join(
    __dirname,
    "data",
    "eventos.csv"
);

// ==========================================
// CONFIGURACIÓN
// ==========================================

// SIMULACION o ESP32

let modo = "ESP32";
let ultimaMedicionESP32 = {};
const phSimuladoESP32Base = 8.17;
const phSimuladoESP32VariacionMaxima = 0.05;
let phSimuladoESP32 = phSimuladoESP32Base;
const tempAguaSimuladaESP32Base = 20;
const tempAguaSimuladaESP32Minima = 19;
const tempAguaSimuladaESP32Maxima = 21;
let tempAguaSimuladaESP32 = tempAguaSimuladaESP32Base;
let controlesDispositivos = {
    bomba: false,
    luz: false
};

const intervaloSimulacion = 1000;
const NIVEL_ADC_MAX = 4095;
const NIVEL_ADC_UMBRAL = 1500;
const NIVEL_PORCENTAJE_UMBRAL =
    (NIVEL_ADC_UMBRAL / NIVEL_ADC_MAX) * 100;

// Puerto del ESP32
// CAMBIAR SI TU ESP32 USA OTRO COM

const puertoESP32 = "COM8";

// ==========================================
// CARPETA DATA
// ==========================================

const carpetaData = path.join(
    __dirname,
    "data"
);

if (!fs.existsSync(carpetaData)) {

    fs.mkdirSync(carpetaData, {
        recursive: true
    });

}

// ==========================================
// GUARDAR MEDICIÓN
// ==========================================

function guardarMedicion(
    ph,
    voltaje,
    estado,
    ec,
    tempAgua,
    tempAmbiente,
    humedad,
    nivel,
    cb
) {

    const ahora = new Date();

    const fecha = ahora.toLocaleDateString();
    const hora = ahora.toLocaleTimeString();

    const linea =
        `${fecha};${hora};${ph};${voltaje};${estado};${ec};${tempAgua};${tempAmbiente};${humedad};${nivel}\n`;

    fs.appendFile(
        archivoMediciones,
        linea,
        (err) => {

            if (err) {

                console.error(
                    "Error guardando medición:",
                    err
                );

            }

            if (typeof cb === 'function') {
                cb(err, { fecha, hora });
            }

        }
    );

}

// ==========================================
// GUARDAR EVENTO
// ==========================================

function guardarEvento(evento) {

    const ahora = new Date();

    const fecha = ahora.toLocaleDateString();
    const hora = ahora.toLocaleTimeString();

    const linea =
        `${fecha};${hora};${evento}\n`;

    fs.appendFile(
        archivoEventos,
        linea,
        (err) => {

            if (err) {

                console.error(
                    "Error guardando evento:",
                    err
                );

            }

        }
    );

}

// ==========================================
// ESTADO DEL PH
// ==========================================

function calcularEstadoPH(ph) {

    if (ph >= 5.5 && ph <= 6.5) {

        return "OPTIMO";

    }

    if (ph > 6.5 && ph <= 7.5) {

        return "ACEPTABLE";

    }

    return "PELIGRO";

}

function generarPHEsp32Simulado() {
    const variacion = (Math.floor(Math.random() * 3) - 1) * 0.01;
    const minimo = phSimuladoESP32Base - phSimuladoESP32VariacionMaxima;
    const maximo = phSimuladoESP32Base + phSimuladoESP32VariacionMaxima;

    phSimuladoESP32 = Math.max(
        minimo,
        Math.min(maximo, phSimuladoESP32 + variacion)
    );

    return Number(phSimuladoESP32.toFixed(2));
}

function generarTemperaturaAguaESP32Simulada() {
    const tendencia = (tempAguaSimuladaESP32Base - tempAguaSimuladaESP32) * 0.15;
    const variacion = (Math.random() - 0.5) * 0.4;

    tempAguaSimuladaESP32 = Math.max(
        tempAguaSimuladaESP32Minima,
        Math.min(
            tempAguaSimuladaESP32Maxima,
            tempAguaSimuladaESP32 + tendencia + variacion
        )
    );

    return Number(tempAguaSimuladaESP32.toFixed(1));
}

// ==========================================
// DATOS SIMULADOS
// ==========================================

function generarDatosSimulados() {

    let ph = Number(
        (5.5 + Math.random() * 2).toFixed(2)
    );

    let voltaje = Number(
        (2 + Math.random() * 0.4).toFixed(2)
    );

    let ec = Number(
        (1.2 + Math.random() * 1.2).toFixed(2)
    );

    let tempAgua = Number(
        (20 + Math.random() * 4).toFixed(1)
    );

    let tempAmbiente = Number(
        (20 + Math.random() * 8).toFixed(1)
    );

    let humedad = Number(
        (45 + Math.random() * 35).toFixed(1)
    );

    let nivel = Math.floor(
        40 + Math.random() * 60
    );

    const eventoAnomalo = Math.random();

    if (eventoAnomalo < 0.12) {

        const tipo = Math.floor(Math.random() * 5);

        if (tipo === 0) {
            ph = Number((7.8 + Math.random() * 1.2).toFixed(2));
        } else if (tipo === 1) {
            ph = Number((4.8 + Math.random() * 0.6).toFixed(2));
        } else if (tipo === 2) {
            ec = Number((0.9 + Math.random() * 0.6).toFixed(2));
        } else if (tipo === 3) {
            tempAmbiente = Number((32 + Math.random() * 8).toFixed(1));
        } else {
            nivel = Math.floor(Math.random() * 25);
        }

    }

    const estado =
        calcularEstadoPH(ph);

    return {

        ph,
        voltaje,
        estado,

        ec,

        tempAgua,

        tempAmbiente,

        humedad,

        nivel

    };

}

// ==========================================
// PROCESAR DATOS
// ==========================================

function procesarDatos(datos) {

    if (modo === "ESP32") {
        datos.ph = generarPHEsp32Simulado();
        datos.estado = calcularEstadoPH(datos.ph);
        datos.tempAgua = generarTemperaturaAguaESP32Simulada();
    }

    // Mandar datos a la página
    const ahora = new Date();
    datos.fecha = ahora.toLocaleDateString();
    datos.hora = ahora.toLocaleTimeString();

    evaluarAlertasPush(datos);

    io.emit(
        "phData",
        datos
    );

    // Guardar en CSV

    guardarMedicion(

        datos.ph,
        datos.voltaje,
        datos.estado,

        datos.ec,

        datos.tempAgua,

        datos.tempAmbiente,

        datos.humedad,

        datos.nivel

    );

}

// ==========================================
// SIMULACIÓN
// ==========================================

function iniciarSimulacion() {

    console.log(
        "🟡 Sistema de simulación preparado"
    );

    setInterval(() => {

        // Solo genera datos si estamos
        // realmente en modo SIMULACION

        if (modo !== "SIMULACION") {

            return;

        }

        const datos =
            generarDatosSimulados();

        procesarDatos(datos);

        console.log(
            `SIMULACIÓN | ` +
            `pH: ${datos.ph} | ` +
            `EC: ${datos.ec} | ` +
            `Agua: ${datos.tempAgua}°C | ` +
            `Ambiente: ${datos.tempAmbiente}°C | ` +
            `Humedad: ${datos.humedad}% | ` +
            `Nivel: ${datos.nivel}%`
        );

    }, intervaloSimulacion);

}

// ==========================================
// CAMBIAR MODO
// ==========================================

app.get(
    "/modo/:nuevoModo",
    (req, res) => {

        const nuevoModo =
            req.params.nuevoModo.toUpperCase();

        if (
            nuevoModo !== "SIMULACION" &&
            nuevoModo !== "ESP32"
        ) {

            return res.status(400).json({

                error:
                    "Modo inválido. Usá SIMULACION o ESP32."

            });

        }

        modo = nuevoModo;

        console.log(
            `🔄 Modo cambiado a: ${modo}`
        );

        guardarEvento(
            `Modo cambiado a ${modo}`
        );

        io.emit(
            "modo",
            modo
        );

        res.json({

            ok: true,
            modo

        });

    }
);

// ==========================================
// CONSULTAR MODO
// ==========================================

app.get(
    "/modo",
    (req, res) => {

        res.json({

            modo

        });

    }
);

// ==========================================
// PÁGINA WEB
// ==========================================

app.use(
    express.static("public")
);

app.get("/api/push/public-key", (req, res) => {
    if (!vapidConfigurado) {
        return res.status(503).json({ error: "Web Push no está configurado en el servidor." });
    }

    res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

app.post("/api/push/subscribe", (req, res) => {
    const suscripcion = req.body;
    if (!suscripcion || typeof suscripcion.endpoint !== "string" || !suscripcion.keys) {
        return res.status(400).json({ error: "Suscripción Push inválida." });
    }

    const existe = suscripcionesPush.some((item) => item.endpoint === suscripcion.endpoint);
    if (!existe) {
        suscripcionesPush.push(suscripcion);
        guardarSuscripcionesPush();
    }

    res.status(201).json({ ok: true });
});

app.post("/api/push/unsubscribe", (req, res) => {
    const { endpoint } = req.body || {};
    if (!endpoint || typeof endpoint !== "string") {
        return res.status(400).json({ error: "Endpoint inválido para desactivar Push." });
    }

    suscripcionesPush = suscripcionesPush.filter((item) => item.endpoint !== endpoint);
    guardarSuscripcionesPush();
    res.status(200).json({ ok: true });
});

// ==========================================
// API
// ==========================================

app.use(
    "/api",
    apiRoutes
);

// ==========================================
// CONTROL DE DISPOSITIVOS
// ==========================================

app.get("/api/controles", (req, res) => {
    res.json({
        ...controlesDispositivos,
        controlDisponible: Boolean(process.env.CONTROL_TOKEN?.trim())
    });
});

app.post("/api/controles", (req, res) => {
    const tokenConfigurado = process.env.CONTROL_TOKEN;
    if (!tokenConfigurado?.trim()) {
        return res.status(503).json({
            error: "El control remoto no está configurado. Definí CONTROL_TOKEN en el servidor."
        });
    }

    const tokenRecibido = req.get("x-control-token");
    const tokenEsperadoBuffer = Buffer.from(tokenConfigurado);
    const tokenRecibidoBuffer = Buffer.from(tokenRecibido || "");
    if (
        tokenRecibidoBuffer.length !== tokenEsperadoBuffer.length ||
        !timingSafeEqual(tokenRecibidoBuffer, tokenEsperadoBuffer)
    ) {
        return res.status(401).json({
            error: "Clave de control incorrecta."
        });
    }

    const { dispositivo, encendido } = req.body || {};
    if (
        (dispositivo !== "bomba" && dispositivo !== "luz") ||
        typeof encendido !== "boolean"
    ) {
        return res.status(400).json({
            error: "Indicá un dispositivo válido y un estado booleano."
        });
    }

    if (controlesDispositivos[dispositivo] !== encendido) {
        controlesDispositivos[dispositivo] = encendido;
        const nombre = dispositivo === "bomba" ? "Bomba" : "Luz";
        guardarEvento(`${nombre}: ${encendido ? "encendido" : "apagado"} solicitado desde la página`);
        io.emit("controles", controlesDispositivos);
    }

    res.json({
        ok: true,
        ...controlesDispositivos
    });
});

// ==========================================
// ESP32 - WI-FI / HTTP
// ==========================================


app.post("/api/mediciones", (req, res) => {

    const datos = req.body || {};

    const campos = [
        "ph",
        "voltaje",
        "tempAmbiente",
        "humedad",
        "tempAgua",
        "nivel",
        "ec"
    ];

    const recibidos = {};

    // Validar solamente los campos que llegaron
    for (const campo of campos) {

        if (Object.prototype.hasOwnProperty.call(datos, campo)) {

            if (typeof datos[campo] !== "number" ||
                !Number.isFinite(datos[campo])) {

                return res.status(400).json({
                    error: `Valor invalido en ${campo}`
                });
            }

            recibidos[campo] = datos[campo];
        }
    }

    if (Object.keys(recibidos).length === 0) {
        return res.status(400).json({
            error: "No se recibieron mediciones validas."
        });
    }

    // Actualizar solamente los sensores recibidos
    if (recibidos.ec !== undefined) {
        recibidos.ec = recibidos.ec / 1000;
    }

    if (recibidos.nivel !== undefined) {
        recibidos.nivel = Math.max(
            0,
            Math.min(100, (recibidos.nivel / NIVEL_ADC_MAX) * 100)
        );
    }

    ultimaMedicionESP32 = {
        ...ultimaMedicionESP32,
        ...recibidos
    };

    const medicion = {
        ...ultimaMedicionESP32
    };

    // Calcular estado solamente si existe una lectura de pH
    if (Number.isFinite(medicion.ph)) {
        medicion.estado = calcularEstadoPH(medicion.ph);
    }

    procesarDatos(medicion);

    res.status(201).json({
        ok: true,
        mensaje: "Mediciones recibidas correctamente",
        camposRecibidos: Object.keys(recibidos),
        modo
    });
});


// ==========================================
// ESP32 - PUERTO SERIE
// ==========================================

let serial;
let parser;

try {

    serial = new SerialPort({

        path: puertoESP32,

        baudRate: 115200

    });

    parser = serial.pipe(

        new ReadlineParser({

            delimiter: "\n"

        })

    );

    // ======================================
    // ESP32 CONECTADO
    // ======================================

    serial.on("open", () => {

        console.log("");
        console.log(
            `🔌 ESP32 conectado en ${puertoESP32}`
        );

        guardarEvento(
            "ESP32 conectado"
        );

    });

    // ======================================
    // ESP32 DESCONECTADO
    // ======================================

    serial.on("close", () => {

        console.log("");
        console.log(
            "⚠️ ESP32 desconectado"
        );

        guardarEvento(
            "ESP32 desconectado"
        );

    });

    // ======================================
    // ERROR
    // ======================================

    serial.on("error", (err) => {

        console.log(
            `⚠️ ESP32: ${err.message}`
        );

        console.log(
            "La simulación sigue disponible."
        );

    });

    // ======================================
    // DATOS DEL ESP32
    // ======================================

// ======================================
// DATOS DEL ESP32
// ======================================

let ultimoNivelADC = 0;
let lecturaESP32 = {};

function procesarDatosESP32(datos) {

    const valores = [
        datos.ph,
        datos.voltaje,
        datos.tempAmbiente,
        datos.humedad,
        datos.tempAgua,
        datos.nivel,
        datos.ec
    ];

    if (valores.some((valor) => typeof valor !== "number" || Number.isNaN(valor))) {
        console.log("⚠️ Uno de los valores del ESP32 no es válido.");
        return;
    }

    const nivel = Math.max(
        0,
        Math.min(100, (datos.nivel / NIVEL_ADC_MAX) * 100)
    );

    const medicion = {
        ph: datos.ph,
        voltaje: datos.voltaje,
        estado: calcularEstadoPH(datos.ph),
        ec: datos.ec / 1000,
        tempAgua: datos.tempAgua,
        tempAmbiente: datos.tempAmbiente,
        humedad: datos.humedad,
        nivel
    };

    if (modo === "ESP32") {
        procesarDatos(medicion);

        console.log(
            `ESP32 | pH: ${medicion.ph} | ` +
            `EC: ${medicion.ec} uS/cm | ` +
            `Ambiente: ${medicion.tempAmbiente}°C | ` +
            `Humedad: ${medicion.humedad}% | ` +
            `Agua: ${medicion.tempAgua}°C | ` +
            `Nivel: ${medicion.nivel}%`
        );
    }
}

parser.on("data", (linea) => {

    linea = linea.trim();

    if (!linea) return;


    if (linea === "-------------------------") {
        lecturaESP32 = {};
        return;
    }

    if (linea.startsWith("DATOS:")) {
        const valores = linea.substring(6).split(",").map(Number);

        if (valores.length === 5 && valores.every((valor) => !Number.isNaN(valor))) {
            procesarDatosESP32({
                ph: valores[0],
                voltaje: valores[1],
                tempAmbiente: valores[2],
                humedad: valores[3],
                tempAgua: valores[4],
                nivel: ultimoNivelADC,
                ec: 0
            });
        }

        return;
    }

    const coincidencia = linea.match(/^([^:]+):\s*(-?\d+(?:\.\d+)?)/);
    if (!coincidencia) return;

    const etiqueta = coincidencia[1].trim();
    const valor = Number(coincidencia[2]);

    if (etiqueta === "Nivel ADC") {
        ultimoNivelADC = valor;
        lecturaESP32.nivel = valor;
    } else if (etiqueta === "Temp. agua") {
        lecturaESP32.tempAgua = valor;
    } else if (etiqueta === "Temp. ambiente") {
        lecturaESP32.tempAmbiente = valor;
    } else if (etiqueta === "Humedad") {
        lecturaESP32.humedad = valor;
    } else if (etiqueta === "pH") {
        lecturaESP32.ph = valor;
    } else if (etiqueta === "EC estimada") {
        lecturaESP32.ec = valor;
        lecturaESP32.voltaje = 0;

        procesarDatosESP32(lecturaESP32);
        lecturaESP32 = {};
    }

});

}
catch (error) {

    console.log(
        "⚠️ No se pudo abrir el puerto del ESP32."
    );

    console.log(
        "La simulación seguirá funcionando."
    );

}

// ==========================================
// NAVEGADORES
// ==========================================

io.on(
    "connection",
    (socket) => {

        console.log(
            "🌐 Navegador conectado"
        );

        socket.emit(
            "modo",
            modo
        );

        socket.on("guardarEvento", (evento) => {
            if (typeof evento === "string" && evento.trim() !== "") {
                guardarEvento(evento.trim());
            }
        });
        socket.on("guardarMedicion", (medicion) => {
            try {
                if (!medicion || typeof medicion !== 'object') return;

                const ph = typeof medicion.ph !== 'undefined' ? medicion.ph : '';
                const voltaje = typeof medicion.voltaje !== 'undefined' ? medicion.voltaje : '';
                const ec = typeof medicion.ec !== 'undefined' ? medicion.ec : '';
                const tempAgua = typeof medicion.tempAgua !== 'undefined' ? medicion.tempAgua : '';
                const tempAmbiente = typeof medicion.tempAmbiente !== 'undefined' ? medicion.tempAmbiente : '';
                const humedad = typeof medicion.humedad !== 'undefined' ? medicion.humedad : '';
                const nivel = typeof medicion.nivel !== 'undefined' ? medicion.nivel : '';

                let estado = medicion.estado;
                if (!estado) {
                    estado = calcularEstadoPH(Number(ph));
                }

                guardarMedicion(ph, voltaje, estado, ec, tempAgua, tempAmbiente, humedad, nivel, (err, saved) => {
                    if (err) {
                        socket.emit('medicionError', { error: 'No se pudo guardar la medición' });
                        return;
                    }

                    const payload = {
                        fecha: saved.fecha,
                        hora: saved.hora,
                        ph,
                        voltaje,
                        estado,
                        ec,
                        tempAgua,
                        tempAmbiente,
                        humedad,
                        nivel
                    };

                    // Avisar al emisor que la medición fue guardada
                    socket.emit('medicionGuardada', payload);

                    // Enviar a todos los clientes la medición guardada
                    io.emit('phData', payload);
                });

            } catch (err) {
                console.error('Error al procesar guardarMedicion:', err);
            }
        });

    }
);

// ==========================================
// SERVIDOR
// ==========================================

const puertoServidor = process.env.PORT || 3000;

server.listen(
    puertoServidor,
    () => {

        guardarEvento(
            "⚡ Sistema iniciado"
        );

        console.log("");
        console.log(
            "================================"
        );

        console.log(
            "🌱 SISTEMA HIDROPÓNICO"
        );

        console.log(
            "================================"
        );

        console.log(
            "Servidor iniciado"
        );

        console.log(
            "🌐 http://localhost:3000"
        );

        console.log(
            `🟡 Modo actual: ${modo}`
        );

        console.log(
            "🟡 Simulación:"
        );

        console.log(
            "http://localhost:3000/modo/SIMULACION"
        );

        console.log(
            "🟢 ESP32:"
        );

        console.log(
            "http://localhost:3000/modo/ESP32"
        );

        console.log(
            "================================"
        );

        console.log("");

        // Iniciar simulación

        iniciarSimulacion();

    }
);

const archivoSuscripcionesPush = process.env.PUSH_SUBSCRIPTIONS_FILE || path.join(
    __dirname,
    "data",
    "push-subscriptions.json"
);

let suscripcionesPush = [];
const alertasActivasPush = new Map();

if (fs.existsSync(archivoSuscripcionesPush)) {
    try {
        const contenido = fs.readFileSync(archivoSuscripcionesPush, "utf8");
        suscripcionesPush = JSON.parse(contenido);
        if (!Array.isArray(suscripcionesPush)) suscripcionesPush = [];
    } catch (error) {
        console.error("No se pudieron leer las suscripciones Push:", error.message);
    }
}

if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    const clavesVapid = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = clavesVapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = clavesVapid.privateKey;
}

if (!process.env.VAPID_SUBJECT) {
    process.env.VAPID_SUBJECT = "mailto:admin@localhost";
}

const vapidConfigurado = Boolean(
    process.env.VAPID_PUBLIC_KEY &&
    process.env.VAPID_PRIVATE_KEY &&
    process.env.VAPID_SUBJECT
);

if (vapidConfigurado) {
    webpush.setVapidDetails(
        process.env.VAPID_SUBJECT,
        process.env.VAPID_PUBLIC_KEY,
        process.env.VAPID_PRIVATE_KEY
    );
} else {
    console.warn("⚠️ Web Push desactivado: faltan variables VAPID.");
}

function guardarSuscripcionesPush() {
    fs.writeFile(
        archivoSuscripcionesPush,
        JSON.stringify(suscripcionesPush, null, 2),
        (error) => {
            if (error) console.error("No se pudieron guardar las suscripciones Push:", error.message);
        }
    );
}

function eliminarSuscripcionPush(endpoint) {
    suscripcionesPush = suscripcionesPush.filter((suscripcion) => suscripcion.endpoint !== endpoint);
    guardarSuscripcionesPush();
}

function enviarPushAlerta(alerta) {
    if (!vapidConfigurado || suscripcionesPush.length === 0) return;

    const payload = JSON.stringify({
        title: `Monitor Hidropónico: ${alerta.nivel === "danger" ? "Alerta" : alerta.nivel === "warning" ? "Advertencia" : "Recuperado"}`,
        body: `${alerta.label}: ${alerta.mensaje}`,
        tag: `hidroponia-${alerta.key}`
    });

    suscripcionesPush.slice().forEach((suscripcion) => {
        webpush.sendNotification(suscripcion, payload).catch((error) => {
            if (error.statusCode === 404 || error.statusCode === 410) {
                eliminarSuscripcionPush(suscripcion.endpoint);
            } else {
                console.error("Error enviando Web Push:", error.message);
            }
        });
    });
}

function formatearAlertaPush(valor, unidad, decimales = 2) {
    const numero = Number(valor);
    if (!Number.isFinite(numero)) return "--";
    return `${numero.toFixed(decimales)}${unidad}`;
}

function evaluarAlertasPush(datos) {
    const sensores = [
        { key: "ph", value: Number(datos.ph), label: "pH", normal: (v) => v >= 5.5 && v <= 6.5, warning: (v) => (v > 6.5 && v <= 7.5) || (v >= 4.8 && v < 5.5), warningMessage: (v) => `pH fuera del rango óptimo — ${formatearAlertaPush(v, "")}`, dangerMessage: (v) => `pH crítico — ${formatearAlertaPush(v, "")}` },
        { key: "ec", value: Number(datos.ec), label: "EC", normal: (v) => v >= 1.5 && v <= 2.2, warning: (v) => (v >= 1.2 && v < 1.5) || (v > 2.2 && v <= 2.6), warningMessage: (v) => `EC fuera del rango óptimo — ${formatearAlertaPush(v, " mS/cm")}`, dangerMessage: (v) => `EC crítica — ${formatearAlertaPush(v, " mS/cm")}` },
        { key: "tempAgua", value: Number(datos.tempAgua), label: "Temperatura del agua", normal: (v) => v >= 18 && v <= 24, warning: (v) => (v >= 16 && v < 18) || (v > 24 && v <= 26), warningMessage: (v) => `Temperatura del agua elevada — ${formatearAlertaPush(v, " °C", 1)}`, dangerMessage: (v) => `Temperatura del agua crítica — ${formatearAlertaPush(v, " °C", 1)}` },
        { key: "tempAmbiente", value: Number(datos.tempAmbiente), label: "Temperatura ambiente", normal: (v) => v >= 18 && v <= 28, warning: (v) => (v >= 15 && v < 18) || (v > 28 && v <= 32), warningMessage: (v) => `Temperatura ambiente elevada — ${formatearAlertaPush(v, " °C", 1)}`, dangerMessage: (v) => `Temperatura ambiente crítica — ${formatearAlertaPush(v, " °C", 1)}` },
        { key: "humedad", value: Number(datos.humedad), label: "Humedad", normal: (v) => v >= 50 && v <= 80, warning: (v) => (v >= 40 && v < 50) || (v > 80 && v <= 90), warningMessage: (v) => `Humedad fuera de rango — ${formatearAlertaPush(v, " %", 1)}`, dangerMessage: (v) => `Humedad crítica — ${formatearAlertaPush(v, " %", 1)}` },
        { key: "nivel", value: Number(datos.nivel), label: "Nivel de agua", normal: (v) => v > NIVEL_PORCENTAJE_UMBRAL, warning: (v) => v >= 30 && v <= NIVEL_PORCENTAJE_UMBRAL, warningMessage: (v) => `Nivel de agua bajo — ${formatearAlertaPush(v, " %", 0)}`, dangerMessage: (v) => `Nivel de agua crítico — ${formatearAlertaPush(v, " %", 0)}` }
    ];

    sensores.forEach((sensor) => {
        if (!Number.isFinite(sensor.value)) return;
        const nivel = sensor.normal(sensor.value) ? null : sensor.warning(sensor.value) ? "warning" : "danger";
        const anterior = alertasActivasPush.get(sensor.key);

        if (!nivel) {
            if (anterior) {
                alertasActivasPush.delete(sensor.key);
                enviarPushAlerta({ key: sensor.key, label: sensor.label, nivel: "success", mensaje: `${sensor.label} normalizado — ${formatearAlertaPush(sensor.value, sensor.key === "nivel" ? " %" : "")}` });
            }
            return;
        }

        const mensaje = nivel === "warning" ? sensor.warningMessage(sensor.value) : sensor.dangerMessage(sensor.value);
        if (!anterior || anterior.nivel !== nivel) {
            alertasActivasPush.set(sensor.key, { nivel, mensaje });
            enviarPushAlerta({ key: sensor.key, label: sensor.label, nivel, mensaje });
        }
    });
}