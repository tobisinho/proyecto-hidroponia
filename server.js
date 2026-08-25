const fs = require("fs");
const path = require("path");

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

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

let modo = "SIMULACION";

const intervaloSimulacion = 1000;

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

    // Mandar datos a la página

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

// ==========================================
// API
// ==========================================

app.use(
    "/api",
    apiRoutes
);

// ==========================================
// ESP32 - WI-FI / HTTP
// ==========================================

app.post("/api/mediciones", (req, res) => {

    const datos = req.body || {};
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
        return res.status(400).json({
            error: "La medición contiene valores inválidos."
        });
    }

    const medicion = {
        ph: datos.ph,
        voltaje: datos.voltaje,
        estado: calcularEstadoPH(datos.ph),
        ec: datos.ec / 1000,
        tempAgua: datos.tempAgua,
        tempAmbiente: datos.tempAmbiente,
        humedad: datos.humedad,
        nivel: Math.round(Math.max(0, Math.min(100, (datos.nivel / 4095) * 100)))
    };

    procesarDatos(medicion);

    res.status(201).json({
        ok: true,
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

    const nivel = Math.round(
        Math.max(0, Math.min(100, (datos.nivel / 4095) * 100))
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
            "Sistema iniciado"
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