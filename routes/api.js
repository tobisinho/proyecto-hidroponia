const express = require("express");
const fs = require("fs");
const path = require("path");

const router = express.Router();

const archivoMediciones = path.join(__dirname, "..", "data", "mediciones.csv");
const archivoEventos = path.join(__dirname, "..", "data", "eventos.csv");
const LIMITE_REGISTROS_POR_DEFECTO = 300;

function obtenerLimite(req) {
    const limiteSolicitado = Number.parseInt(req.query.limit, 10);

    if (!Number.isInteger(limiteSolicitado) || limiteSolicitado < 1) {
        return LIMITE_REGISTROS_POR_DEFECTO;
    }

    return Math.min(limiteSolicitado, 1000);
}

// ==========================
// MEDICIONES
// ==========================

router.get("/mediciones", (req, res) => {

    fs.readFile(archivoMediciones, "utf8", (err, data) => {

        if (err) {
            return res.status(500).json({
                error: "No se pudo leer mediciones.csv"
            });
        }

        const limite = obtenerLimite(req);
        const lineas = data
            .split("\n")
            .filter(l => l.trim() !== "")
            .slice(-limite);

        const registros = lineas.map(linea => {

            const partes = linea.split(";");

            return {

                fecha: partes[0],
                hora: partes[1],
                ph: partes[2],
                voltaje: partes[3],
                estado: partes[4] || "SIN CLASIFICAR",
                ec: partes[5] || "",
                tempAgua: partes[6] || "",
                tempAmbiente: partes[7] || "",
                humedad: partes[8] || "",
                nivel: partes[9] || ""

            };

        });

        res.json(registros.reverse());

    });

});

// ==========================
// EVENTOS
// ==========================

router.get("/eventos", (req, res) => {

    fs.readFile(archivoEventos, "utf8", (err, data) => {

        if (err) {
            return res.status(500).json({
                error: "No se pudo leer eventos.csv"
            });
        }

        const limite = obtenerLimite(req);
        const lineas = data
            .split("\n")
            .filter(l => l.trim() !== "")
            .slice(-limite);

        const eventos = lineas.map(linea => {

            const partes = linea.split(";");

            return {

    fecha: partes[0],
    hora: partes[1],
    evento: partes[2]

};

        });

        res.json(eventos.reverse());

    });

});

module.exports = router;